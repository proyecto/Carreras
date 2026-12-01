#!/usr/bin/env node
/**
 * compress_glbs_meshopt.mjs
 * Comprime bufferViews de geometría (vértices e índices) en archivos GLB usando
 * EXT_meshopt_compression (meshoptimizer WASM), 100% sin pérdidas (bit-exact) y verificado
 * con round-trip decode antes de escribir.
 *
 * Uso:
 *   node scripts/compress_glbs_meshopt.mjs --dry-run cars/models/ferrari_296_gt3_part01.glb
 *   node scripts/compress_glbs_meshopt.mjs cars/models/ferrari_296_gt3_part01.glb
 *   node scripts/compress_glbs_meshopt.mjs --all
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { MeshoptEncoder, MeshoptDecoder } = require("meshoptimizer");

const COMP_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

/** @param {Buffer} buf */
function parseGlb(buf) {
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) throw new Error("No es un archivo GLB válido");
  let off = 12;
  let gltf = null;
  let bin = Buffer.alloc(0);
  while (off + 8 <= buf.length) {
    const chunkLen = buf.readUInt32LE(off);
    const chunkType = buf.readUInt32LE(off + 4);
    const start = off + 8;
    if (chunkType === 0x4e4f534a) {
      gltf = JSON.parse(buf.subarray(start, start + chunkLen).toString("utf8"));
    } else if (chunkType === 0x004e4942) {
      bin = buf.subarray(start, start + chunkLen);
    }
    off = start + chunkLen;
  }
  if (!gltf) throw new Error("Chunk JSON ausente en GLB");
  return { gltf, bin };
}

/** @param {any} gltf @param {Buffer} bin */
function buildGlb(gltf, bin) {
  const jsonRaw = Buffer.from(JSON.stringify(gltf), "utf8");
  const jsonPad = (4 - (jsonRaw.length & 3)) & 3;
  const jsonChunk = jsonPad ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw;

  const binPad = (4 - (bin.length & 3)) & 3;
  const binChunk = binPad ? Buffer.concat([bin, Buffer.alloc(binPad, 0x00)]) : bin;

  const totalLen = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const out = Buffer.allocUnsafe(totalLen);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);

  let p = 12;
  out.writeUInt32LE(jsonChunk.length, p);
  out.writeUInt32LE(0x4e4f534a, p + 4);
  jsonChunk.copy(out, p + 8);
  p += 8 + jsonChunk.length;

  out.writeUInt32LE(binChunk.length, p);
  out.writeUInt32LE(0x004e4942, p + 4);
  binChunk.copy(out, p + 8);
  return out;
}

/**
 * Clasifica cada bufferView según sus accessors para determinar si puede comprimirse con meshopt.
 * @param {any} gltf
 */
function classifyBufferViews(gltf) {
  const bvs = gltf.bufferViews || [];
  const accs = gltf.accessors || [];
  const indexBvs = new Set();
  const attrBvs = new Set();

  for (const mesh of gltf.meshes || []) {
    for (const prim of mesh.primitives || []) {
      const mode = prim.mode === undefined ? 4 : prim.mode;
      if (mode === 4 && prim.indices !== undefined) {
        const a = accs[prim.indices];
        if (a && a.bufferView !== undefined) indexBvs.add(a.bufferView);
      }
      for (const accIdx of Object.values(prim.attributes || {})) {
        const a = accs[/** @type {number} */ (accIdx)];
        if (a && a.bufferView !== undefined) attrBvs.add(a.bufferView);
      }
    }
  }

  // Agrupar accessors por bufferView
  /** @type {Map<number, any[]>} */
  const bvAccs = new Map();
  for (const a of accs) {
    if (a.bufferView === undefined) continue;
    if (!bvAccs.has(a.bufferView)) bvAccs.set(a.bufferView, []);
    bvAccs.get(a.bufferView).push(a);
  }

  return bvs.map((bv, idx) => {
    if (bv.extensions && bv.extensions.EXT_meshopt_compression) return null;
    const list = bvAccs.get(idx);
    if (!list || list.length === 0) return null;
    if (indexBvs.has(idx) && !attrBvs.has(idx) && list.length === 1) {
      const a = list[0];
      const elemSize = COMP_BYTES[a.componentType] || 0;
      if ((elemSize === 2 || elemSize === 4) && !a.byteOffset && a.count > 0 && a.count % 3 === 0) {
        if (a.count * elemSize === bv.byteLength) {
          return { mode: "TRIANGLES", count: a.count, byteStride: elemSize };
        }
      }
    }
    if (attrBvs.has(idx) && !indexBvs.has(idx)) {
      // Caso 1: un solo accessor contiguo
      if (list.length === 1) {
        const a = list[0];
        const compBytes = COMP_BYTES[a.componentType] || 0;
        const comps = TYPE_COMPS[a.type] || 0;
        const stride = bv.byteStride || compBytes * comps;
        if (
          !a.byteOffset &&
          stride >= 4 &&
          stride <= 256 &&
          stride % 4 === 0 &&
          a.count > 0 &&
          a.count * stride === bv.byteLength
        ) {
          return { mode: "ATTRIBUTES", count: a.count, byteStride: stride };
        }
      } else if (bv.byteStride && bv.byteStride >= 4 && bv.byteStride <= 256 && bv.byteStride % 4 === 0) {
        // Caso 2: vértices entrelazados con mismo count
        const c0 = list[0].count;
        if (list.every((a) => a.count === c0) && c0 * bv.byteStride === bv.byteLength) {
          return { mode: "ATTRIBUTES", count: c0, byteStride: bv.byteStride };
        }
      }
    }
    return null;
  });
}

/**
 * @param {string} filePath
 * @param {{ dryRun?: boolean }} opts
 */
async function compressFile(filePath, opts = {}) {
  const origBuf = fs.readFileSync(filePath);
  const { gltf, bin } = parseGlb(origBuf);

  if (
    Array.isArray(gltf.extensionsUsed) &&
    gltf.extensionsUsed.includes("EXT_meshopt_compression")
  ) {
    return { skipped: true, origSize: origBuf.length, newSize: origBuf.length };
  }

  const plans = classifyBufferViews(gltf);
  const bvs = gltf.bufferViews || [];
  const chunks = [];
  let cursor = 0;
  let compressedCount = 0;

  for (let i = 0; i < bvs.length; i++) {
    const bv = bvs[i];
    const srcOff = bv.byteOffset || 0;
    const srcLen = bv.byteLength || 0;
    const raw = bin.subarray(srcOff, srcOff + srcLen);
    const plan = plans[i];

    // Alinear cursor a 4 bytes
    const pad = (4 - (cursor & 3)) & 3;
    if (pad) {
      chunks.push(Buffer.alloc(pad, 0));
      cursor += pad;
    }

    let usedMeshopt = false;
    if (plan && srcLen >= 64) {
      const encoded = MeshoptEncoder.encodeGltfBuffer(
        new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength),
        plan.count,
        plan.byteStride,
        plan.mode,
      );
      if (encoded.byteLength < srcLen * 0.96) {
        // Verificación round-trip sin pérdidas antes de aceptar
        const verify = new Uint8Array(srcLen);
        MeshoptDecoder.decodeGltfBuffer(
          verify,
          plan.count,
          plan.byteStride,
          encoded,
          plan.mode,
          "NONE",
        );
        if (plan.mode === "TRIANGLES") {
          // En modo TRIANGLES, meshopt puede rotar cíclicamente (a,b,c)->(b,c,a) preservando winding
          const viewA =
            plan.byteStride === 2
              ? new Uint16Array(raw.buffer, raw.byteOffset, plan.count)
              : new Uint32Array(raw.buffer, raw.byteOffset, plan.count);
          const viewB =
            plan.byteStride === 2
              ? new Uint16Array(verify.buffer, verify.byteOffset, plan.count)
              : new Uint32Array(verify.buffer, verify.byteOffset, plan.count);
          for (let k = 0; k < plan.count; k += 3) {
            const a0 = viewA[k], a1 = viewA[k + 1], a2 = viewA[k + 2];
            const b0 = viewB[k], b1 = viewB[k + 1], b2 = viewB[k + 2];
            const ok =
              (a0 === b0 && a1 === b1 && a2 === b2) ||
              (a0 === b1 && a1 === b2 && a2 === b0) ||
              (a0 === b2 && a1 === b0 && a2 === b1);
            if (!ok) {
              throw new Error(`Fallo de verificación de triángulos en ${filePath} bufferView[${i}]`);
            }
          }
        } else if (
          Buffer.compare(raw, Buffer.from(verify.buffer, verify.byteOffset, verify.byteLength)) !== 0
        ) {
          throw new Error(`Fallo de verificación bit-exact en ${filePath} bufferView[${i}]`);
        }

        const encBuf = Buffer.from(encoded.buffer, encoded.byteOffset, encoded.byteLength);
        bv.byteOffset = cursor;
        bv.byteLength = srcLen;
        bv.extensions = bv.extensions || {};
        bv.extensions.EXT_meshopt_compression = {
          buffer: 0,
          byteOffset: cursor,
          byteLength: encBuf.length,
          byteStride: plan.byteStride,
          count: plan.count,
          mode: plan.mode,
        };
        chunks.push(encBuf);
        cursor += encBuf.length;
        compressedCount++;
        usedMeshopt = true;
      }
    }

    if (!usedMeshopt) {
      bv.byteOffset = cursor;
      chunks.push(raw);
      cursor += raw.length;
    }
  }

  if (compressedCount === 0) {
    return { skipped: true, origSize: origBuf.length, newSize: origBuf.length };
  }

  const newBin = Buffer.concat(chunks);
  if (Array.isArray(gltf.buffers) && gltf.buffers[0]) {
    gltf.buffers[0].byteLength = newBin.length;
  }
  gltf.extensionsUsed = Array.from(
    new Set([...(gltf.extensionsUsed || []), "EXT_meshopt_compression"]),
  );
  gltf.extensionsRequired = Array.from(
    new Set([...(gltf.extensionsRequired || []), "EXT_meshopt_compression"]),
  );

  const outBuf = buildGlb(gltf, newBin);
  if (!opts.dryRun) {
    fs.writeFileSync(filePath, outBuf);
  }
  return { skipped: false, origSize: origBuf.length, newSize: outBuf.length, compressedCount };
}

async function main() {
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;

  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const all = args.includes("--all");
  const files = args.filter((a) => !a.startsWith("--"));

  if (all) {
    for (const dir of ["cars/models", "tracks/models"]) {
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir).sort()) {
        if (f.endsWith(".glb")) files.push(path.join(dir, f));
      }
    }
  }

  if (files.length === 0) {
    console.log("Uso: node scripts/compress_glbs_meshopt.mjs [--dry-run] [--all | archivo.glb ...]");
    process.exit(0);
  }

  let totOrig = 0;
  let totNew = 0;
  let count = 0;
  for (const f of files) {
    const res = await compressFile(f, { dryRun });
    totOrig += res.origSize;
    totNew += res.newSize;
    if (!res.skipped) count++;
    const pct = res.origSize ? (((res.origSize - res.newSize) / res.origSize) * 100).toFixed(1) : "0.0";
    const tag = res.skipped ? "SKIP" : dryRun ? "DRY " : "OK  ";
    console.log(
      `[${tag}] ${f}: ${(res.origSize / 1e6).toFixed(2)} MB -> ${(res.newSize / 1e6).toFixed(2)} MB (-${pct}%)`,
    );
  }
  const totPct = totOrig ? (((totOrig - totNew) / totOrig) * 100).toFixed(1) : "0.0";
  console.log(
    `\nTotal (${count}/${files.length} comprimidos${dryRun ? ", dry-run" : ""}): ${(totOrig / 1e6).toFixed(2)} MB -> ${(totNew / 1e6).toFixed(2)} MB (-${totPct}%)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
