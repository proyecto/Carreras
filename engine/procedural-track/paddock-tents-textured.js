"use strict";
/*
 * engine/procedural-track/paddock-tents-textured.js
 * Pabellones / Carpas VIP Hospitality de Paddock con zócalo empotrado, 4 fachadas
 * acristaladas y cubierta tensada PVC a 4 aguas usando models/paddock/paddock_tent_atlas.jpg.
 */

let _paddockTentTex = null;
let _paddockTentPhotoLoaded = false;

function _getPaddockTentTexture() {
  if (_paddockTentTex) return _paddockTentTex;
  if (typeof document === "undefined" || typeof G === "undefined" || !G || !G.dev) return null;

  const W = 512, H = 512;
  const cvs = document.createElement("canvas");
  cvs.width = W;
  cvs.height = H;
  const g = cvs.getContext("2d");
  if (!g) return null;

  g.fillStyle = "#eef1f5";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#232730";
  g.fillRect(0, 0, W, 32);
  g.fillStyle = "#c81e24";
  g.fillRect(340, 0, W - 340, 32);
  g.fillStyle = "#2b3b4c";
  g.fillRect(18, 118, W - 36, 124);
  g.fillStyle = "#333840";
  g.fillRect(0, 242, W, 14);

  const mips = typeof mipCount === "function" ? mipCount(W, H) : 1;
  const tex = _uploadPaddockCanvas("paddock_tent", cvs);
  _paddockTentTex = tex;

  if (tex && !_paddockTentPhotoLoaded && typeof fetch === "function" && typeof createImageBitmap === "function") {
    _paddockTentPhotoLoaded = true;
    const ver =
      typeof window !== "undefined" && window.CACHE_VERSION
        ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
        : "";
    fetch("models/paddock/paddock_tent_atlas.jpg" + ver)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => (blob ? createImageBitmap(blob) : null))
      .then((bmp) => {
        if (!bmp || !_paddockTentTex) return;
        g.drawImage(bmp, 0, 0, W, H);
        if (bmp.close) bmp.close();
        G.dev.queue.copyExternalImageToTexture({ source: cvs }, { texture: _paddockTentTex }, [W, H]);
        if (mips > 1 && typeof genMips === "function") genMips(_paddockTentTex, "rgba8unorm-srgb");
      })
      .catch((e) => {
        globalThis.Logger?.warn("[paddock-tents] No se pudo cargar paddock_tent_atlas.jpg:", e);
      });
  }
  return _paddockTentTex;
}

function buildProceduralTexturedTents(tents, fallbackSet) {
  if (!Array.isArray(tents) || tents.length === 0 || typeof MeshBuilder === "undefined") return;
  const mb = new MeshBuilder(2048);
  mb.mat(0, 195, 8, 0).color(1, 1, 1, 1);

  const addTriUp = (p0, p1, p2, uv0, uv1, uv2, expNx, expNy, expNz) => {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    if (nx * expNx + ny * expNy + nz * expNz >= 0) {
      const i0 = mb.v(p0[0], p0[1], p0[2], nx, ny, nz, uv0[0], uv0[1]);
      const i1 = mb.v(p1[0], p1[1], p1[2], nx, ny, nz, uv1[0], uv1[1]);
      const i2 = mb.v(p2[0], p2[1], p2[2], nx, ny, nz, uv2[0], uv2[1]);
      mb.tri(i0, i1, i2);
    } else {
      const i0 = mb.v(p0[0], p0[1], p0[2], -nx, -ny, -nz, uv0[0], uv0[1]);
      const i1 = mb.v(p1[0], p1[1], p1[2], -nx, -ny, -nz, uv1[0], uv1[1]);
      const i2 = mb.v(p2[0], p2[1], p2[2], -nx, -ny, -nz, uv2[0], uv2[1]);
      mb.tri(i0, i2, i1);
    }
  };

  const uvWall = [[0.004, 0.494], [0.996, 0.494], [0.996, 0.004], [0.004, 0.004]];
  const uvPlinth = [[0.02, 0.495], [0.98, 0.495], [0.98, 0.472], [0.02, 0.472]];
  const uvRoofQ = [[0.01, 0.992], [0.99, 0.992], [0.78, 0.515], [0.22, 0.515]];

  for (const t of tents) {
    const nx = -t.tz, nz = t.tx;
    const pt = (l, y, w) => [t.cx + t.tx * l + nx * w, t.cy + y, t.cz + t.tz * l + nz * w];
    const hL = t.halfL, hW = t.halfW, wH = t.wallH, rH = t.roofH;

    // 1. Zócalo empotrado
    const pB0 = pt(-hL - 0.15, -0.9, -hW - 0.15), pB1 = pt(hL + 0.15, -0.9, -hW - 0.15);
    const pB2 = pt(hL + 0.15, -0.9, hW + 0.15), pB3 = pt(-hL - 0.15, -0.9, hW + 0.15);
    const pT0 = pt(-hL - 0.15, 0.05, -hW - 0.15), pT1 = pt(hL + 0.15, 0.05, -hW - 0.15);
    const pT2 = pt(hL + 0.15, 0.05, hW + 0.15), pT3 = pt(-hL - 0.15, 0.05, hW + 0.15);
    _addPaddockQuadChecked(mb, pB0, pB1, pT1, pT0, uvPlinth[0], uvPlinth[1], uvPlinth[2], uvPlinth[3], -nx, 0, -nz);
    _addPaddockQuadChecked(mb, pB2, pB3, pT3, pT2, uvPlinth[0], uvPlinth[1], uvPlinth[2], uvPlinth[3], nx, 0, nz);
    _addPaddockQuadChecked(mb, pB1, pB2, pT2, pT1, uvPlinth[0], uvPlinth[1], uvPlinth[2], uvPlinth[3], t.tx, 0, t.tz);
    _addPaddockQuadChecked(mb, pB3, pB0, pT0, pT3, uvPlinth[0], uvPlinth[1], uvPlinth[2], uvPlinth[3], -t.tx, 0, -t.tz);

    // 2. 4 fachadas acristaladas VIP Hospitality
    const b0 = pt(-hL, 0.0, -hW), b1 = pt(hL, 0.0, -hW), b2 = pt(hL, 0.0, hW), b3 = pt(-hL, 0.0, hW);
    const e0 = pt(-hL, wH, -hW), e1 = pt(hL, wH, -hW), e2 = pt(hL, wH, hW), e3 = pt(-hL, wH, hW);
    _addPaddockQuadChecked(mb, b1, b0, e0, e1, uvWall[0], uvWall[1], uvWall[2], uvWall[3], -nx, 0, -nz);
    _addPaddockQuadChecked(mb, b3, b2, e2, e3, uvWall[0], uvWall[1], uvWall[2], uvWall[3], nx, 0, nz);
    _addPaddockQuadChecked(mb, b2, b1, e1, e2, uvWall[0], uvWall[1], uvWall[2], uvWall[3], t.tx, 0, t.tz);
    _addPaddockQuadChecked(mb, b0, b3, e3, e0, uvWall[0], uvWall[1], uvWall[2], uvWall[3], -t.tx, 0, -t.tz);

    // 3. Cubierta tensada PVC a 4 aguas
    const ov = 0.28;
    const r0 = pt(-hL - ov, wH - 0.06, -hW - ov);
    const r1 = pt(hL + ov, wH - 0.06, -hW - ov);
    const r2 = pt(hL + ov, wH - 0.06, hW + ov);
    const r3 = pt(-hL - ov, wH - 0.06, hW + ov);
    const ridgeL = Math.max(0.8, hL - hW * 0.72);
    const pk0 = pt(-ridgeL, wH + rH, 0);
    const pk1 = pt(ridgeL, wH + rH, 0);

    _addPaddockQuadChecked(mb, r1, r0, pk0, pk1, uvRoofQ[0], uvRoofQ[1], uvRoofQ[2], uvRoofQ[3], -nx * 0.5, 0.85, -nz * 0.5);
    _addPaddockQuadChecked(mb, r3, r2, pk1, pk0, uvRoofQ[0], uvRoofQ[1], uvRoofQ[2], uvRoofQ[3], nx * 0.5, 0.85, nz * 0.5);
    addTriUp(r2, r1, pk1, [0.02, 0.99], [0.98, 0.99], [0.50, 0.52], t.tx * 0.5, 0.85, t.tz * 0.5);
    addTriUp(r0, r3, pk0, [0.02, 0.99], [0.98, 0.99], [0.50, 0.52], -t.tx * 0.5, 0.85, -t.tz * 0.5);
  }

  _uploadTexturedDrawable(mb, _getPaddockTentTexture(), fallbackSet, 1000);
}
