"use strict";
/*
 * engine/procedural-track/paddock-tex-utils.js
 * Utilidades compartidas de carga de texturas/canvas en WebGPU, geometría UV con
 * verificación de normal exterior y subida en 1 solo draw call con mat_ac_track.
 */

const _paddockTexCache = {};

function _uploadPaddockCanvas(key, cvs) {
  if (!cvs || typeof G === "undefined" || !G || !G.dev) return null;
  try {
    const w = cvs.width;
    const h = cvs.height;
    const mips = typeof mipCount === "function" ? mipCount(w, h) : 1;
    const tex =
      typeof mkTex === "function"
        ? mkTex(w, h, "rgba8unorm-srgb", TU.RT | TU.TB | TU.CD, {
            mipLevelCount: mips,
          })
        : G.dev.createTexture({
            size: [w, h, 1],
            format: "rgba8unorm-srgb",
            usage:
              GPUTextureUsage.TEXTURE_BINDING |
              GPUTextureUsage.COPY_DST |
              GPUTextureUsage.RENDER_ATTACHMENT,
          });
    G.dev.queue.copyExternalImageToTexture({ source: cvs }, { texture: tex }, [w, h]);
    if (mips > 1 && typeof genMips === "function") genMips(tex, "rgba8unorm-srgb");
    _paddockTexCache[key] = tex;
    return tex;
  } catch (e) {
    globalThis.Logger?.warn(`[paddock-tex] Error creando textura ${key}:`, e);
    return null;
  }
}

function _addPaddockUvQuad(mb, p0, p1, p2, p3, uv0, uv1, uv2, uv3) {
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
  const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  const i0 = mb.v(p0[0], p0[1], p0[2], nx, ny, nz, uv0[0], uv0[1]);
  const i1 = mb.v(p1[0], p1[1], p1[2], nx, ny, nz, uv1[0], uv1[1]);
  const i2 = mb.v(p2[0], p2[1], p2[2], nx, ny, nz, uv2[0], uv2[1]);
  const i3 = mb.v(p3[0], p3[1], p3[2], nx, ny, nz, uv3[0], uv3[1]);
  mb.tri(i0, i1, i2);
  mb.tri(i0, i2, i3);
}

// Quad UV con verificación explícita de orientación de normal hacia (expNx, expNy, expNz)
function _addPaddockQuadChecked(targetMb, p0, p1, p2, p3, uv0, uv1, uv2, uv3, expNx, expNy, expNz) {
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
  const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  if (nx * expNx + ny * expNy + nz * expNz >= 0) {
    const i0 = targetMb.v(p0[0], p0[1], p0[2], nx, ny, nz, uv0[0], uv0[1]);
    const i1 = targetMb.v(p1[0], p1[1], p1[2], nx, ny, nz, uv1[0], uv1[1]);
    const i2 = targetMb.v(p2[0], p2[1], p2[2], nx, ny, nz, uv2[0], uv2[1]);
    const i3 = targetMb.v(p3[0], p3[1], p3[2], nx, ny, nz, uv3[0], uv3[1]);
    targetMb.tri(i0, i1, i2);
    targetMb.tri(i0, i2, i3);
  } else {
    const i0 = targetMb.v(p0[0], p0[1], p0[2], -nx, -ny, -nz, uv0[0], uv0[1]);
    const i1 = targetMb.v(p1[0], p1[1], p1[2], -nx, -ny, -nz, uv1[0], uv1[1]);
    const i2 = targetMb.v(p2[0], p2[1], p2[2], -nx, -ny, -nz, uv2[0], uv2[1]);
    const i3 = targetMb.v(p3[0], p3[1], p3[2], -nx, -ny, -nz, uv3[0], uv3[1]);
    targetMb.tri(i0, i2, i1);
    targetMb.tri(i0, i3, i2);
  }
}

function _addUvBox(mb, cx, cy, cz, tx, tz, halfL, halfW, y0, y1, uvSide, uvEnd, uvTop) {
  const nx = -tz, nz = tx;
  const pt = (l, y, w) => [cx + tx * l + nx * w, cy + y, cz + tz * l + nz * w];
  const b0 = pt(-halfL, y0, -halfW), b1 = pt(halfL, y0, -halfW), b2 = pt(halfL, y0, halfW), b3 = pt(-halfL, y0, halfW);
  const t0 = pt(-halfL, y1, -halfW), t1 = pt(halfL, y1, -halfW), t2 = pt(halfL, y1, halfW), t3 = pt(-halfL, y1, halfW);
  _addPaddockUvQuad(mb, b0, t0, t1, b1, uvSide[0], uvSide[1], uvSide[2], uvSide[3]);
  _addPaddockUvQuad(mb, b2, t2, t3, b3, uvSide[0], uvSide[1], uvSide[2], uvSide[3]);
  _addPaddockUvQuad(mb, b1, t1, t2, b2, uvEnd[0], uvEnd[1], uvEnd[2], uvEnd[3]);
  _addPaddockUvQuad(mb, b3, t3, t0, b0, uvEnd[0], uvEnd[1], uvEnd[2], uvEnd[3]);
  _addPaddockUvQuad(mb, t0, t3, t2, t1, uvTop[0], uvTop[1], uvTop[2], uvTop[3]);
}

function _uploadTexturedDrawable(mb, tex, fallbackSet, maxDist = 950, flags = 7) {
  if (!mb || mb.ni <= 0) return false;
  if (
    tex &&
    typeof R !== "undefined" &&
    R &&
    typeof mkFamily === "function" &&
    typeof MeshSet !== "undefined" &&
    typeof WGSL !== "undefined" &&
    WGSL["mat_ac_track"]
  ) {
    const fam =
      R.families.ac_track_opaque ||
      mkFamily("ac_track_opaque", { src: "mat_ac_track", cull: "none" });
    const meshSet = new MeshSet(fam);
    meshSet.add(mb.upload(), 0, flags, maxDist);
    let bg3 = null;
    R.drawables.push({
      draw(pass, ctx) {
        if (!fam.bgl3) return;
        if (!bg3) {
          bg3 = G.dev.createBindGroup({
            layout: fam.bgl3,
            entries: [{ binding: 0, resource: tex.createView() }],
          });
        }
        pass.setBindGroup(3, bg3);
        meshSet.draw(pass, ctx);
      },
    });
    return true;
  }
  if (fallbackSet) {
    fallbackSet.add(mb.upload(), 0, 5, maxDist);
    return true;
  }
  return false;
}
