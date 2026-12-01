'use strict';
/**
 * asset-worker.js - Web Worker para descarga y parseo paralelo de JSON y GLB (mods/coches/circuitos).
 * Transfiere buffers binarios con zero-copy (Transferable ArrayBuffer) al hilo principal.
 */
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
      self.postMessage({ id, ok: true, gltf, buf, binOffset, binLength }, [buf]);
      return;
    }

    const buf = await res.arrayBuffer();
    self.postMessage({ id, ok: true, buf }, [buf]);
  } catch (err) {
    self.postMessage({ id, ok: false, error: err && err.message ? err.message : String(err) });
  }
};
