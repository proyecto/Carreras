'use strict';
/**
 * asset-worker.js - Web Worker para descarga y parseo paralelo de JSON y GLB (mods/coches/circuitos).
 * Soporta descompresión transparente de EXT_meshopt_compression (meshoptimizer WASM)
 * y transfiere buffers binarios con zero-copy (Transferable ArrayBuffer) al hilo principal.
 */

let _meshoptReady = null;

function ensureMeshoptDecoder() {
  if (_meshoptReady) return _meshoptReady;
  const g = /** @type {any} */ (self);
  if (!g.MeshoptDecoder) {
    const decoderUrl = new URL('vendor/meshopt_decoder.js', self.location.href).href;
    importScripts(decoderUrl);
  }
  _meshoptReady = g.MeshoptDecoder.ready.then(() => g.MeshoptDecoder);
  return _meshoptReady;
}

/**
 * Descomprime bufferViews con EXT_meshopt_compression en un nuevo ArrayBuffer contiguo (alineado a 4 bytes).
 * @param {any} gltf
 * @param {ArrayBuffer} srcBuf
 * @param {number} binOffset
 * @returns {Promise<{ buf: ArrayBuffer, binOffset: number, binLength: number }>}
 */
async function decodeMeshoptGlb(gltf, srcBuf, binOffset) {
  const bvs = gltf && gltf.bufferViews;
  if (!Array.isArray(bvs) || !bvs.length) {
    return { buf: srcBuf, binOffset, binLength: srcBuf.byteLength - binOffset };
  }
  let hasMeshopt = false;
  for (let i = 0; i < bvs.length; i++) {
    if (bvs[i] && bvs[i].extensions && bvs[i].extensions.EXT_meshopt_compression) {
      hasMeshopt = true;
      break;
    }
  }
  if (!hasMeshopt) {
    return { buf: srcBuf, binOffset, binLength: srcBuf.byteLength - binOffset };
  }

  const decoder = await ensureMeshoptDecoder();
  const srcBytes = new Uint8Array(srcBuf);

  // Calcular tamaño total del nuevo buffer binario (alineado a 4 bytes por bufferView)
  let totalBytes = 0;
  const plan = new Array(bvs.length);
  for (let i = 0; i < bvs.length; i++) {
    const bv = bvs[i];
    const ext = bv && bv.extensions && bv.extensions.EXT_meshopt_compression;
    const outLen = ext ? ext.count * ext.byteStride : (bv.byteLength || 0);
    const alignedOff = (totalBytes + 3) & ~3;
    plan[i] = { outOff: alignedOff, outLen, ext };
    totalBytes = alignedOff + outLen;
  }
  totalBytes = (totalBytes + 3) & ~3;

  const outBuf = new ArrayBuffer(totalBytes);
  const outBytes = new Uint8Array(outBuf);

  for (let i = 0; i < bvs.length; i++) {
    const bv = bvs[i];
    const p = plan[i];
    if (p.ext) {
      const ext = p.ext;
      const srcOff = binOffset + (ext.byteOffset || 0);
      const srcSlice = srcBytes.subarray(srcOff, srcOff + ext.byteLength);
      const dstSlice = outBytes.subarray(p.outOff, p.outOff + p.outLen);
      decoder.decodeGltfBuffer(
        dstSlice,
        ext.count,
        ext.byteStride,
        srcSlice,
        ext.mode,
        ext.filter || 'NONE',
      );
      bv.byteOffset = p.outOff;
      bv.byteLength = p.outLen;
      if (ext.byteStride && !bv.byteStride && ext.mode === 'ATTRIBUTES') {
        bv.byteStride = ext.byteStride;
      }
      delete bv.extensions.EXT_meshopt_compression;
      if (Object.keys(bv.extensions).length === 0) delete bv.extensions;
    } else if (p.outLen > 0) {
      const srcOff = binOffset + (bv.byteOffset || 0);
      outBytes.set(srcBytes.subarray(srcOff, srcOff + p.outLen), p.outOff);
      bv.byteOffset = p.outOff;
    }
  }

  if (Array.isArray(gltf.buffers) && gltf.buffers[0]) {
    gltf.buffers[0].byteLength = totalBytes;
  }
  if (Array.isArray(gltf.extensionsUsed)) {
    gltf.extensionsUsed = gltf.extensionsUsed.filter((e) => e !== 'EXT_meshopt_compression');
  }
  if (Array.isArray(gltf.extensionsRequired)) {
    gltf.extensionsRequired = gltf.extensionsRequired.filter((e) => e !== 'EXT_meshopt_compression');
  }

  return { buf: outBuf, binOffset: 0, binLength: totalBytes };
}

self.onmessage = async (e) => {
  const { id, type, url } = e.data;
  try {
    const appBase = new URL('../', self.location.href).href;
    const absUrl = new URL(url, appBase).href;
    const res = await fetch(absUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status} al cargar ${url}`);

    if (type === 'json') {
      const data = await res.json();
      self.postMessage({ id, ok: true, data });
      return;
    }

    if (type === 'glb') {
      const buf = await res.arrayBuffer();
      const dv = new DataView(buf);
      const magic = dv.getUint32(0, true);
      if (magic !== 0x46546C67) throw new Error(`GLB inválido: ${url}`);
      let offset = 12;
      let gltf = null;
      let binOffset = 0;
      let binLength = 0;
      while (offset < buf.byteLength) {
        const chunkLen = dv.getUint32(offset, true);
        const chunkType = dv.getUint32(offset + 4, true);
        const dataStart = offset + 8;
        if (chunkType === 0x4E4F534A) {
          const txt = new TextDecoder().decode(new Uint8Array(buf, dataStart, chunkLen));
          gltf = JSON.parse(txt);
        } else if (chunkType === 0x004E4942) {
          binOffset = dataStart;
          binLength = chunkLen;
        }
        offset = dataStart + chunkLen;
      }
      const decoded = await decodeMeshoptGlb(gltf, buf, binOffset);
      self.postMessage(
        { id, ok: true, gltf, buf: decoded.buf, binOffset: decoded.binOffset, binLength: decoded.binLength },
        [decoded.buf],
      );
      return;
    }

    const buf = await res.arrayBuffer();
    self.postMessage({ id, ok: true, buf }, [buf]);
  } catch (err) {
    self.postMessage({ id, ok: false, error: err && err.message ? err.message : String(err) });
  }
};
