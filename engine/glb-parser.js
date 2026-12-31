"use strict";
// Parser binario GLB 2.0 de cero asignaciones dinámicas (TypedArrays directos + soporte multiparte y PBR)
const GLBParser = {
  _classifyPrim(nodeName, mat) {
    const nn = nodeName || "";
    const mn = (mat && mat.name) || "";
    const pbr = (mat && mat.pbrMetallicRoughness) || {};
    const bcf = pbr.baseColorFactor || [0.8, 0.8, 0.8, 1.0];
    const extras = (mat && mat.extras) || {};

    const isBodyPrefix = /^body_/i.test(nn);
    const isGlassPrefix = /^glass_/i.test(nn);
    const isSteerNode = /steer|volante/i.test(nn);
    const isWheelNode =
      !isSteerNode &&
      (/^wheel_/i.test(nn) ||
        (!isBodyPrefix && !isGlassPrefix && /wheel|llanta|rueda/i.test(nn)));
    const isGlassNode =
      isGlassPrefix ||
      (!isBodyPrefix && !isWheelNode && !isSteerNode && /glass|cristal|window/i.test(nn)) ||
      (mat && mat.alphaMode === "BLEND" && !isWheelNode && !isSteerNode && !isBodyPrefix);

    let matId = extras.matId !== undefined ? extras.matId : -1;
    if (matId < 0) {
      matId = 8;
      if (/mirror|retrovisor|espejo/i.test(nn) || /mirror|retrovisor|espejo/i.test(mn)) {
        matId = 10;
      } else if (isGlassNode || /glass|cristal|window|windshield/i.test(mn)) {
        matId = /head|light|lens|faro/i.test(mn) ? 18 : 0;
      } else if (isWheelNode || /wheel|rim|tire|tyre|llanta|neumatico/i.test(mn)) {
        matId = /tire|tyre|neumatico/i.test(mn) ? 4 : 2;
      } else if (/carbon/i.test(mn)) {
        matId = 9;
      } else if (/taillight|rearlight|red_noalpha|stoplight/i.test(mn)) {
        matId = 48;
      } else if (/light|headlight|faro/i.test(mn)) {
        matId = 47;
      } else if (/caliper/i.test(mn)) {
        matId = 1;
      } else if (/brake|disc/i.test(mn)) {
        matId = 0;
      }
    }

    const isGlassMat =
      /glass|cristal|windscreen|windshield|window/i.test(mn) &&
      !/net|frame|trim|seal|rubber|mould|wiper/i.test(mn);

    const role = isSteerNode
      ? "steer"
      : isWheelNode
        ? "wheel"
        : isGlassNode || isGlassMat
          ? "glass"
          : "body";

    const rough = pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.35;
    const metal = pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.15;
    const coat = extras.coat !== undefined ? extras.coat : matId === 8 ? 0.92 : 0.0;

    return {
      role,
      matId,
      col: [
        bcf[0] !== undefined ? bcf[0] : 0.8,
        bcf[1] !== undefined ? bcf[1] : 0.8,
        bcf[2] !== undefined ? bcf[2] : 0.8,
        bcf[3] !== undefined ? bcf[3] : 1.0,
      ],
      roughB: Math.max(0, Math.min(255, Math.round(rough * 255))),
      metalB: Math.max(0, Math.min(255, Math.round(metal * 255))),
      coatB: Math.max(0, Math.min(255, Math.round(coat * 255))),
    };
  },

  _getMeshoptDecoder() {
    if (typeof MeshoptDecoder !== "undefined" && MeshoptDecoder) {
      return MeshoptDecoder;
    }
    if (typeof globalThis !== "undefined" && globalThis.MeshoptDecoder) {
      return globalThis.MeshoptDecoder;
    }
    if (typeof window !== "undefined" && window.MeshoptDecoder) {
      return window.MeshoptDecoder;
    }
    if (typeof require === "function") {
      try {
        const dec = require("./vendor/meshopt_decoder.js");
        if (typeof globalThis !== "undefined") globalThis.MeshoptDecoder = dec;
        return dec;
      } catch {
        return null;
      }
    }
    return null;
  },

  _hasMeshopt(gltf) {
    const bvs = gltf && gltf.bufferViews;
    if (!Array.isArray(bvs)) return false;
    for (let i = 0; i < bvs.length; i++) {
      if (bvs[i] && bvs[i].extensions && bvs[i].extensions.EXT_meshopt_compression) {
        return true;
      }
    }
    return false;
  },

  decodeMeshoptGlbSync(gltf, srcBuf, binOffset) {
    if (!this._hasMeshopt(gltf)) {
      return { buf: srcBuf, binOffset, binLength: srcBuf.byteLength - binOffset };
    }
    const dec = this._getMeshoptDecoder();
    if (!dec || !dec.decodeGltfBuffer) {
      throw new Error("[GLBParser] EXT_meshopt_compression requiere MeshoptDecoder.");
    }
    const bvs = gltf.bufferViews;
    const srcBytes = new Uint8Array(srcBuf);
    let totalBytes = 0;
    const plan = new Array(bvs.length);
    for (let i = 0; i < bvs.length; i++) {
      const bv = bvs[i];
      const ext = bv && bv.extensions && bv.extensions.EXT_meshopt_compression;
      const outLen = ext ? ext.count * ext.byteStride : bv.byteLength || 0;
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
        dec.decodeGltfBuffer(
          outBytes.subarray(p.outOff, p.outOff + p.outLen),
          ext.count,
          ext.byteStride,
          srcBytes.subarray(srcOff, srcOff + ext.byteLength),
          ext.mode,
          ext.filter || "NONE",
        );
        bv.byteOffset = p.outOff;
        bv.byteLength = p.outLen;
        if (ext.byteStride && !bv.byteStride && ext.mode === "ATTRIBUTES") {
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
    return { buf: outBuf, binOffset: 0, binLength: totalBytes };
  },

  async decodeMeshoptGlbAsync(gltf, srcBuf, binOffset) {
    if (!this._hasMeshopt(gltf)) {
      return { buf: srcBuf, binOffset, binLength: srcBuf.byteLength - binOffset };
    }
    const dec = this._getMeshoptDecoder();
    if (!dec) {
      throw new Error("[GLBParser] EXT_meshopt_compression requiere MeshoptDecoder.");
    }
    if (dec.ready) await dec.ready;
    return this.decodeMeshoptGlbSync(gltf, srcBuf, binOffset);
  },

  parseGLB(buf) {
    const dv = new DataView(buf);
    const magic = dv.getUint32(0, true);
    if (magic !== 0x46546c67) {
      throw new Error("[CarFactory.parseGLB] Archivo no es un binario GLB válido.");
    }
    let off = 12,
      gltf = null,
      binOffset = 0;
    const decoder =
      typeof TextDecoder !== "undefined"
        ? new TextDecoder()
        : { decode: (b) => Buffer.from(b).toString("utf8") };
    while (off + 8 <= buf.byteLength) {
      const chunkLen = dv.getUint32(off, true);
      const chunkType = dv.getUint32(off + 4, true);
      const dataStart = off + 8;
      if (chunkType === 0x4e4f534a) {
        gltf = JSON.parse(decoder.decode(new Uint8Array(buf, dataStart, chunkLen)));
      } else if (chunkType === 0x004e4942) {
        binOffset = dataStart;
      }
      off = dataStart + chunkLen;
    }
    if (!gltf) {
      throw new Error("[CarFactory.parseGLB] Chunk JSON ausente en GLB.");
    }
    if (this._hasMeshopt(gltf)) {
      const decoded = this.decodeMeshoptGlbSync(gltf, buf, binOffset);
      buf = decoded.buf;
      binOffset = decoded.binOffset;
    }

    let embeddedImageBlob = null;
    if (gltf.images && gltf.images.length > 0 && typeof Blob !== "undefined") {
      const img = gltf.images[0];
      if (img.bufferView !== undefined) {
        const bv = gltf.bufferViews[img.bufferView];
        const byteOff = binOffset + (bv.byteOffset || 0);
        const imgData = new Uint8Array(buf, byteOff, bv.byteLength);
        embeddedImageBlob = new Blob([imgData], {
          type: img.mimeType || "image/png",
        });
      }
    }

    // Pase 1: contar vértices e índices exactos por rol (cero push en arrays JS)
    const counts = {
      body: { nv: 0, ni: 0 },
      glass: { nv: 0, ni: 0 },
      wheel: { nv: 0, ni: 0 },
      steer: { nv: 0, ni: 0 },
    };
    const jobs = [];

    if (gltf.nodes && gltf.meshes) {
      for (const node of gltf.nodes) {
        if (node.mesh === undefined) continue;
        const mesh = gltf.meshes[node.mesh];
        if (!mesh || !mesh.primitives) continue;
        for (const p of mesh.primitives) {
          if (!p.attributes || p.attributes.POSITION === undefined) continue;
          const posAcc = gltf.accessors[p.attributes.POSITION];
          if (!posAcc || !posAcc.count) continue;
          const idxAcc = p.indices !== undefined ? gltf.accessors[p.indices] : null;
          const ni = idxAcc ? idxAcc.count : posAcc.count;
          if (!ni) continue;
          const mat =
            gltf.materials && p.material !== undefined
              ? gltf.materials[p.material]
              : null;
          const info = GLBParser._classifyPrim(node.name || mesh.name || "", mat);
          counts[info.role].nv += posAcc.count;
          counts[info.role].ni += ni;
          jobs.push({ p, posAcc, idxAcc, info });
        }
      }
    }

    const mkBucket = (nv, ni) => ({
      v: new Float32Array(nv * 9),
      c: new Float32Array(nv * 4),
      m: new Uint8Array(nv * 3),
      i: new Uint32Array(ni),
      ov: 0,
      oi: 0,
    });

    const buckets = {
      body: mkBucket(counts.body.nv, counts.body.ni),
      glass: mkBucket(counts.glass.nv, counts.glass.ni),
      wheel: mkBucket(counts.wheel.nv, counts.wheel.ni),
      steer: mkBucket(counts.steer.nv, counts.steer.ni),
    };

    // Pase 2: copia directa en TypedArrays preasignados
    for (let j = 0; j < jobs.length; j++) {
      const { p, posAcc, idxAcc, info } = jobs[j];
      const dst = buckets[info.role];
      const count = posAcc.count;
      const baseV = dst.ov;

      const bvP = gltf.bufferViews[posAcc.bufferView];
      const f32P = new Float32Array(
        buf,
        binOffset + (bvP.byteOffset || 0) + (posAcc.byteOffset || 0),
        count * 3,
      );

      let f32N = null;
      if (p.attributes.NORMAL !== undefined) {
        const nrmAcc = gltf.accessors[p.attributes.NORMAL];
        const bvN = gltf.bufferViews[nrmAcc.bufferView];
        f32N = new Float32Array(
          buf,
          binOffset + (bvN.byteOffset || 0) + (nrmAcc.byteOffset || 0),
          nrmAcc.count * 3,
        );
      }

      let f32UV = null;
      if (p.attributes.TEXCOORD_0 !== undefined) {
        const uvAcc = gltf.accessors[p.attributes.TEXCOORD_0];
        const bvU = gltf.bufferViews[uvAcc.bufferView];
        f32UV = new Float32Array(
          buf,
          binOffset + (bvU.byteOffset || 0) + (uvAcc.byteOffset || 0),
          uvAcc.count * 2,
        );
      }

      const outV = dst.v,
        outC = dst.c,
        outM = dst.m;
      const cr = info.col[0],
        cg = info.col[1],
        cb = info.col[2],
        ca = info.col[3];
      const rb = info.roughB,
        mb = info.metalB,
        cbCoat = info.coatB,
        mId = info.matId;

      for (let k = 0; k < count; k++) {
        const vk = (baseV + k) * 9;
        const ck = (baseV + k) * 4;
        const mk = (baseV + k) * 3;
        const k3 = k * 3;
        outV[vk] = f32P[k3];
        outV[vk + 1] = f32P[k3 + 1];
        outV[vk + 2] = f32P[k3 + 2];
        outV[vk + 3] = f32N ? f32N[k3] : 0;
        outV[vk + 4] = f32N ? f32N[k3 + 1] : 1;
        outV[vk + 5] = f32N ? f32N[k3 + 2] : 0;
        outV[vk + 6] = f32UV ? f32UV[k * 2] : 0;
        outV[vk + 7] = f32UV ? f32UV[k * 2 + 1] : 0;
        outV[vk + 8] = mId;
        outC[ck] = cr;
        outC[ck + 1] = cg;
        outC[ck + 2] = cb;
        outC[ck + 3] = ca;
        outM[mk] = rb;
        outM[mk + 1] = mb;
        outM[mk + 2] = cbCoat;
      }
      dst.ov += count;

      const outI = dst.i;
      let io = dst.oi;
      if (idxAcc) {
        const bvI = gltf.bufferViews[idxAcc.bufferView];
        const iOffset = binOffset + (bvI.byteOffset || 0) + (idxAcc.byteOffset || 0);
        const srcI =
          idxAcc.componentType === 5125
            ? new Uint32Array(buf, iOffset, idxAcc.count)
            : new Uint16Array(buf, iOffset, idxAcc.count);
        for (let k = 0; k < srcI.length; k++) {
          outI[io++] = baseV + srcI[k];
        }
      } else {
        for (let k = 0; k < count; k++) {
          outI[io++] = baseV + k;
        }
      }
      dst.oi = io;
    }

    // Centrado de rueda si procede de un modelo sin centrar previamente en el eje
    const wV = buckets.wheel.v;
    if (wV.length > 0) {
      let wMinX = Infinity,
        wMaxX = -Infinity,
        wMinY = Infinity,
        wMaxY = -Infinity,
        wMinZ = Infinity,
        wMaxZ = -Infinity;
      for (let k = 0; k < wV.length; k += 9) {
        const x = wV[k],
          y = wV[k + 1],
          z = wV[k + 2];
        if (x < wMinX) wMinX = x;
        if (x > wMaxX) wMaxX = x;
        if (y < wMinY) wMinY = y;
        if (y > wMaxY) wMaxY = y;
        if (z < wMinZ) wMinZ = z;
        if (z > wMaxZ) wMaxZ = z;
      }
      const cx = (wMinX + wMaxX) * 0.5;
      const cy = (wMinY + wMaxY) * 0.5;
      const cz = (wMinZ + wMaxZ) * 0.5;
      if (Math.hypot(cx, cy) > 0.05) {
        for (let k = 0; k < wV.length; k += 9) {
          wV[k] -= cx;
          wV[k + 1] -= cy;
          wV[k + 2] -= cz;
        }
      }
    }

    return {
      bodyV: buckets.body.v,
      bodyC: buckets.body.c,
      bodyM: buckets.body.m,
      bodyI: buckets.body.i,
      glassV: buckets.glass.v.length ? buckets.glass.v : null,
      glassC: buckets.glass.c.length ? buckets.glass.c : null,
      glassI: buckets.glass.i.length ? buckets.glass.i : null,
      wheelV: buckets.wheel.v.length ? buckets.wheel.v : null,
      wheelC: buckets.wheel.c.length ? buckets.wheel.c : null,
      wheelM: buckets.wheel.m.length ? buckets.wheel.m : null,
      wheelI: buckets.wheel.i.length ? buckets.wheel.i : null,
      steerV: buckets.steer.v.length ? buckets.steer.v : null,
      steerC: buckets.steer.c.length ? buckets.steer.c : null,
      steerM: buckets.steer.m.length ? buckets.steer.m : null,
      steerI: buckets.steer.i.length ? buckets.steer.i : null,
      embeddedImageBlob,
    };
  },

  mergeParts(parts) {
    if (!parts || parts.length === 0) return null;
    if (parts.length === 1) return parts[0];

    const mergeRole = (vKey, cKey, mKey, iKey) => {
      let nv = 0,
        ni = 0;
      for (const p of parts) {
        if (p && p[vKey] && p[iKey]) {
          nv += p[vKey].length / 9;
          ni += p[iKey].length;
        }
      }
      if (!nv || !ni) return { v: null, c: null, m: null, i: null };
      const v = new Float32Array(nv * 9);
      const c = cKey ? new Float32Array(nv * 4) : null;
      const m = mKey ? new Uint8Array(nv * 3) : null;
      const idx = new Uint32Array(ni);
      let ov = 0,
        oi = 0;
      for (const p of parts) {
        if (!p || !p[vKey] || !p[iKey]) continue;
        const pnv = p[vKey].length / 9;
        v.set(p[vKey], ov * 9);
        if (c && p[cKey]) c.set(p[cKey], ov * 4);
        if (m && p[mKey]) m.set(p[mKey], ov * 3);
        const pi = p[iKey];
        for (let k = 0; k < pi.length; k++) idx[oi++] = ov + pi[k];
        ov += pnv;
      }
      return { v, c, m, i: idx };
    };

    const body = mergeRole("bodyV", "bodyC", "bodyM", "bodyI");
    const glass = mergeRole("glassV", "glassC", null, "glassI");
    const wheel = mergeRole("wheelV", "wheelC", "wheelM", "wheelI");
    const steer = mergeRole("steerV", "steerC", "steerM", "steerI");
    return {
      bodyV: body.v || new Float32Array(0),
      bodyC: body.c || new Float32Array(0),
      bodyM: body.m || new Uint8Array(0),
      bodyI: body.i || new Uint32Array(0),
      glassV: glass.v,
      glassC: glass.c,
      glassI: glass.i,
      wheelV: wheel.v,
      wheelC: wheel.c,
      wheelM: wheel.m,
      wheelI: wheel.i,
      steerV: steer.v,
      steerC: steer.c,
      steerM: steer.m,
      steerI: steer.i,
      embeddedImageBlob: parts[0] ? parts[0].embeddedImageBlob : null,
    };
  },
};

if (typeof window !== "undefined") window.GLBParser = GLBParser;
if (typeof globalThis !== "undefined") globalThis.GLBParser = GLBParser;
if (typeof module !== "undefined" && module.exports) module.exports = GLBParser;
