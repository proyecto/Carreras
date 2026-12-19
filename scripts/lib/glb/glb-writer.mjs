"use strict";
/*
 * scripts/lib/glb/glb-writer.mjs
 * Empaquetador binario glTF 2.0 (.glb) compartido por todos los generadores de coches y circuitos.
 */

import fs from "fs";
import path from "path";

export function packGlb({
  parts,
  materials,
  images,
  textures,
  generator = "Carreras GLB Builder",
}) {
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];
  const chunks = [];
  let byteOffset = 0;

  function pushBuffer(typedArray, target) {
    const pad = (4 - (byteOffset % 4)) % 4;
    if (pad > 0) {
      chunks.push(Buffer.alloc(pad));
      byteOffset += pad;
    }
    const buf = Buffer.from(
      typedArray.buffer,
      typedArray.byteOffset,
      typedArray.byteLength,
    );
    const bvIndex = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: buf.length, target });
    chunks.push(buf);
    byteOffset += buf.length;
    return bvIndex;
  }

  for (const part of parts) {
    const geom = part.prim || part.pb || part;
    const { pos, nrm, uv, idx } = geom;
    if (!pos || pos.length === 0 || !idx || idx.length === 0) continue;

    const fPos = new Float32Array(pos);
    const fNrm = new Float32Array(nrm);
    const hasUv = Array.isArray(uv) ? uv.length > 0 : uv && uv.length > 0;
    const fUv = hasUv ? new Float32Array(uv) : null;
    const useU32 = fPos.length / 3 > 65535;
    const uIdx = useU32 ? new Uint32Array(idx) : new Uint16Array(idx);

    const minP = [Infinity, Infinity, Infinity];
    const maxP = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < fPos.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        if (fPos[i + k] < minP[k]) minP[k] = fPos[i + k];
        if (fPos[i + k] > maxP[k]) maxP[k] = fPos[i + k];
      }
    }

    const bvPos = pushBuffer(fPos, 34962);
    const bvNrm = pushBuffer(fNrm, 34962);
    const bvUv = fUv ? pushBuffer(fUv, 34962) : -1;
    const bvIdx = pushBuffer(uIdx, 34963);

    const accPos = accessors.length;
    accessors.push({
      bufferView: bvPos,
      componentType: 5126,
      count: fPos.length / 3,
      type: "VEC3",
      min: minP,
      max: maxP,
    });
    const accNrm = accessors.length;
    accessors.push({
      bufferView: bvNrm,
      componentType: 5126,
      count: fNrm.length / 3,
      type: "VEC3",
    });
    const attributes = { POSITION: accPos, NORMAL: accNrm };
    if (fUv) {
      const accUv = accessors.length;
      accessors.push({
        bufferView: bvUv,
        componentType: 5126,
        count: fUv.length / 2,
        type: "VEC2",
      });
      attributes.TEXCOORD_0 = accUv;
    }
    const accIdx = accessors.length;
    accessors.push({
      bufferView: bvIdx,
      componentType: useU32 ? 5125 : 5123,
      count: uIdx.length,
      type: "SCALAR",
    });

    const meshIdx = meshes.length;
    meshes.push({
      name: part.name,
      primitives: [
        {
          attributes,
          indices: accIdx,
          material: part.matIdx,
        },
      ],
    });
    nodes.push({ name: part.name, mesh: meshIdx });
  }

  const binPad = (4 - (byteOffset % 4)) % 4;
  if (binPad > 0) {
    chunks.push(Buffer.alloc(binPad));
    byteOffset += binPad;
  }
  const binBuf = Buffer.concat(chunks);

  const gltf = {
    asset: { version: "2.0", generator },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    ...(Array.isArray(textures) && textures.length > 0 ? { textures } : {}),
    ...(Array.isArray(images) && images.length > 0 ? { images } : {}),
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuf.length }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltf), "utf8");
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jsonPad > 0) {
    jsonBuf = Buffer.concat([jsonBuf, Buffer.from(" ".repeat(jsonPad), "utf8")]);
  }

  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonHdr = Buffer.alloc(8);
  jsonHdr.writeUInt32LE(jsonBuf.length, 0);
  jsonHdr.writeUInt32LE(0x4e4f534a, 4);

  const binHdr = Buffer.alloc(8);
  binHdr.writeUInt32LE(binBuf.length, 0);
  binHdr.writeUInt32LE(0x004e4942, 4);

  return {
    glb: Buffer.concat([header, jsonHdr, jsonBuf, binHdr, binBuf]),
    meshCount: meshes.length,
  };
}

export function writeGlb({ parts, materials, images, textures, outPath, generator }) {
  const { glb, meshCount } = packGlb({ parts, materials, images, textures, generator });
  const resolved = path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, glb);
  console.log(
    `GLB generado: ${resolved} (${(glb.length / 1024).toFixed(1)} KB, ${meshCount} mallas)`,
  );
  return { outPath: resolved, bytes: glb.length, meshCount };
}
