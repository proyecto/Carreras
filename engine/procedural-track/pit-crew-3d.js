"use strict";
/**
 * engine/procedural-track/pit-crew-3d.js - Pit crew 3D fotorrealista esculpido desde pit_crew_atlas.jpg.
 *
 * Responsabilidad Única (SRP):
 * - Registrar el shader PBR con recorte alfa WGSL["mat_pit_crew_3d"] sobre _photoCrewTex.
 * - Cargar las mallas 3D volumétricas cerradas (models/crowd/pit_crew_3d.json) generadas a
 *   partir de los 4 modelos fotográficos 2D (mecánico burdeos, ingeniero, mecánico pistola plata, comisario).
 * - Instanciar en un único lote MeshBuilder (con sombras 3D reales y soporte wrap-around) el
 *   equipo completo del box del jugador, los mecánicos por garaje y los ingenieros del muro.
 */

if (typeof WGSL !== "undefined") {
  WGSL["mat_pit_crew_3d"] = `
struct Obj { model: mat4x4f, prevModel: mat4x4f, p0: vec4f, p1: vec4f, p2: vec4f, p3: vec4f }
@group(2) @binding(0) var<uniform> O: Obj; // @dyn
struct VIn { @location(0) pos: vec3f, @location(1) nrm: vec4f, @location(2) uv: vec2f, @location(3) mat: vec4u, @location(4) col: vec4f }
@group(3) @binding(0) var tCrew: texture_2d<f32>;

fn vert(in: VIn) -> VSOut {
  var o: VSOut;
  let wp0 = (O.model * vec4f(in.pos, 1.0)).xyz;
  let seed = fract(sin(dot(floor(wp0.xz * 0.5), vec2f(12.9898, 78.233))) * 43758.5453);
  let hRel = sat((wp0.y - wmHeight(wp0.xz)) / 1.75);
  let toCar = F.carMat[3].xyz - wp0;
  let dCar = length(toCar.xz);
  // Cuando el coche para en su cajón (d < 7.5 m y velocidad < 2 m/s), los mecánicos se agachan y operan activamente
  let pitActive = (1.0 - smoothstep(4.5, 8.0, dCar)) * (1.0 - smoothstep(0.5, 2.5, F.car.y));
  let idleSway = sin(F.wind.w * (1.9 + seed) + seed * 6.283) * 0.024 * hRel;
  let workPulse = sin(F.wind.w * (7.5 + seed * 2.0) + seed * 9.0);
  let leanDir = toCar.xz / max(dCar, 0.25);
  let crouchY = -0.22 * pitActive * hRel * (0.65 + 0.35 * workPulse);
  let leanXZ = leanDir * (0.18 * pitActive * hRel * (0.7 + 0.3 * workPulse));
  o.wpos = wp0 + vec3f(idleSway + leanXZ.x, crouchY, leanXZ.y);
  o.pwpos = o.wpos;
  o.nrm = normalize((O.model * vec4f(in.nrm.xyz, 0.0)).xyz);
  o.uv = in.uv;
  o.mat = in.mat.x | (in.mat.y << 8u) | (in.mat.z << 16u) | (in.mat.w << 24u);
  o.col = in.col;
  o.ext = vec4f(0.0);
  return o;
}

fn surfAlpha(in: V2F) -> f32 {
  return textureSample(tCrew, sLin, in.uv).a;
}

fn surf(in: V2F, ff: bool) -> Surface {
  let tex = textureSample(tCrew, sLin, in.uv);
  if (tex.a < 0.35) { discard; }
  var n = normalize(in.nrm);
  if (!ff) { n = -n; }
  var s = surfDefault(n);
  let isBackHead = in.col.r < 0.50;
  s.albedo = select(tex.rgb * in.col.rgb, mix(in.col.rgb, tex.rgb * in.col.rgb, 0.22), isBackHead);
  s.rough = select(0.76, 0.34, isBackHead);
  s.metal = select(0.04, 0.12, isBackHead);
  s.ao = in.col.a;
  return s;
}
`;
}

let _pitCrew3DData = null;
let _pitCrew3DPromise = null;

/**
 * Descarga y cachea el JSON de mallas 3D esculpidas del pit crew.
 * @returns {Promise<any | null>}
 */
function _loadPitCrew3DData() {
  if (_pitCrew3DData) return Promise.resolve(_pitCrew3DData);
  if (_pitCrew3DPromise) return _pitCrew3DPromise;
  if (typeof fetch !== "function") return Promise.resolve(null);
  const ver =
    typeof window !== "undefined" && window.CACHE_VERSION
      ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
      : "";
  _pitCrew3DPromise = fetch("models/crowd/pit_crew_3d.json" + ver)
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data && Array.isArray(data.slots)) _pitCrew3DData = data;
      return _pitCrew3DData;
    })
    .catch((e) => {
      globalThis.Logger?.warn("[pit-crew-3d] Error cargando pit_crew_3d.json:", e);
      return null;
    });
  return _pitCrew3DPromise;
}

/**
 * Estampa una malla 3D esculpida (slot 0..3) en el MeshBuilder orientada hacia (fx, fz).
 * @param {any} mb Instancia de MeshBuilder.
 * @param {any} slotMesh Geometría del slot en pit_crew_3d.json.
 * @param {number} x Coordenada X del suelo.
 * @param {number} y Coordenada Y del suelo.
 * @param {number} z Coordenada Z del suelo.
 * @param {number} fx Componente X del vector frontal (+Z local).
 * @param {number} fz Componente Z del vector frontal (+Z local).
 * @param {number} [scale=1.0] Factor de escala de altura.
 * @returns {void}
 */
function _stampCrewMesh3D(mb, slotMesh, x, y, z, fx, fz, scale = 1.0) {
  if (!slotMesh || !slotMesh.pos || !slotMesh.idx) return;
  const len = Math.hypot(fx, fz) || 1;
  fx /= len;
  fz /= len;
  // Base ortonormal dextrógira: +X local = derecha (-fz, fx), +Y = arriba, +Z local = frente (fx, fz)
  const rx = -fz;
  const rz = fx;
  const pos = slotMesh.pos;
  const nrm = slotMesh.nrm;
  const uv = slotMesh.uv;
  const col = slotMesh.col;
  const idx = slotMesh.idx;
  const nv = slotMesh.nVerts | 0;
  const baseV = mb.nv;

  mb.mat(0, 0, 0, 0);
  for (let i = 0; i < nv; i++) {
    const p3 = i * 3;
    const u2 = i * 2;
    const lx = pos[p3] * scale;
    const ly = pos[p3 + 1] * scale;
    const lz = pos[p3 + 2] * scale;
    const wx = x + rx * lx + fx * lz;
    const wy = y + ly;
    const wz = z + rz * lx + fz * lz;

    const lnx = nrm[p3];
    const lny = nrm[p3 + 1];
    const lnz = nrm[p3 + 2];
    const wnx = rx * lnx + fx * lnz;
    const wnz = rz * lnx + fz * lnz;

    mb.color(col[p3], col[p3 + 1], col[p3 + 2], 0.96);
    mb.v(wx, wy, wz, wnx, lny, wnz, uv[u2], uv[u2 + 1]);
  }
  for (let i = 0; i < idx.length; i += 3) {
    mb.tri(baseV + idx[i], baseV + idx[i + 1], baseV + idx[i + 2]);
  }
}

/**
 * Calcula la lista de colocaciones 3D del pit crew para un circuito (con soporte wrap-around).
 * @param {any} trk Definición del circuito activo.
 * @returns {Array<{ x: number, y: number, z: number, fx: number, fz: number, slot: number, scale: number }>}
 */
function _collectPitCrewPlacements(trk) {
  const pit = trk && trk.pit;
  if (!pit || !Number.isFinite(pit.laneS0) || !Number.isFinite(pit.laneS1)) return [];
  const pitTrk = typeof TRK !== "undefined" && TRK && TRK.L > 0 ? TRK : trk;
  const L =
    (pitTrk && pitTrk.L > 0 ? pitTrk.L : 0) ||
    (trk.N && trk.ds ? trk.N * trk.ds : 0) ||
    (Array.isArray(trk.points) && trk.ds ? trk.points.length * trk.ds : 0);
  if (L <= 0) return [];

  const span = (a, b) => (((b - a) % L) + L) % L;
  const laneSpan = span(pit.laneS0, pit.laneS1);
  if (laneSpan < 20) return [];

  const side = pit.side < 0 ? -1 : 1;
  const wallD = Math.abs(pit.wallD || 10);
  const outerD = Math.abs(pit.outerD || wallD + 14);
  const hasFlatY = Number.isFinite(pit.flatGroundY);
  const p = new Float64Array(5);
  const placements = [];

  const pushAt = (s, d, yawMode, slot, scale = 1.0) => {
    trackPos(s, side * d, p);
    const py = hasFlatY ? pit.flatGroundY + 0.01 : p[1] + 0.01;
    const tx = p[3];
    const tz = p[4];
    const nx = -tz * side;
    const nz = tx * side;
    let fx = tx;
    let fz = tz;
    if (yawMode === "back") {
      fx = -tx;
      fz = -tz;
    } else if (yawMode === "inward") {
      fx = -nx;
      fz = -nz;
    } else if (yawMode === "outward") {
      fx = nx;
      fz = nz;
    }
    placements.push({ x: p[0], y: py, z: p[2], fx, fz, slot, scale });
  };

  // 1. Equipo completo en el box del jugador (mecánicos con pistola + jefe delante)
  if (Number.isFinite(pit.boxS)) {
    const bS = pit.boxS;
    const bD = Number.isFinite(pit.boxD) ? Math.abs(pit.boxD) : (wallD + outerD) * 0.5 + 2.2;
    pushAt(bS + 3.4, bD + 0.25, "back", 0, 1.02);
    pushAt(bS - 3.2, bD + 0.20, "fwd", 0, 0.99);
    pushAt(bS + 1.4, bD + 2.15, "inward", 2, 1.0);
    pushAt(bS - 1.4, bD + 2.15, "inward", 2, 0.98);
    pushAt(bS + 1.4, bD - 2.35, "outward", 2, 1.0);
    pushAt(bS - 1.4, bD - 2.35, "outward", 0, 0.99);
    pushAt(bS + 0.4, wallD + 0.95, "outward", 1, 1.0);
  }

  // 2. Mecánicos por garaje e ingenieros en el muro a lo largo de todo el pit lane
  const boxStart = Number.isFinite(pit.boxStartS) ? pit.boxStartS : pit.laneS0 + 24;
  const boxSpacing = Math.max(10, pit.boxSpacing || 18);
  const boxCount = Math.min(20, pit.boxCount || 14);
  for (let bi = 0; bi < boxCount; bi++) {
    const sBox = (boxStart + bi * boxSpacing) % L;
    if (span(pit.laneS0, sBox) > laneSpan - 8) continue;
    const distPlayer = Number.isFinite(pit.boxS)
      ? Math.min(span(sBox, pit.boxS), span(pit.boxS, sBox))
      : 999;
    if (distPlayer > 7.5) {
      pushAt(sBox - 2.0, outerD - 1.35, "inward", bi % 2 === 0 ? 0 : 2, 0.98 + (bi % 3) * 0.02);
      pushAt(sBox + 1.6, outerD - 1.55, "inward", bi % 2 === 0 ? 2 : 0, 1.0);
    }
    if (bi % 2 === 0 && distPlayer > 5.0) {
      pushAt(sBox + 0.6, wallD + 0.9, "outward", 1, 0.99);
    }
  }
  return placements;
}

/**
 * Construye y registra el pit crew 3D fotorrealista del circuito en 1 draw call (con sombras 3D).
 * @param {any} trk Definición del circuito activo.
 * @returns {void}
 */
function buildProceduralPitCrew3D(trk) {
  if (
    !trk ||
    !trk.pit ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined" ||
    typeof MeshSet === "undefined" ||
    typeof mkFamily !== "function" ||
    typeof R === "undefined" ||
    !R ||
    typeof WGSL === "undefined" ||
    !WGSL["mat_pit_crew_3d"]
  ) {
    return;
  }

  if (typeof _photoCrewTex !== "undefined" && !_photoCrewTex && !_photoCrewLoading && typeof _loadChromaAtlas === "function") {
    _photoCrewLoading = true;
    _loadChromaAtlas("models/crowd/pit_crew_atlas.jpg", 4, 1, 256, 512, (t) => {
      _photoCrewTex = t;
    });
  }

  const placements = _collectPitCrewPlacements(trk);
  if (placements.length === 0) return;

  const fam =
    R.families.proc_pit_crew_3d ||
    mkFamily("proc_pit_crew_3d", { src: "mat_pit_crew_3d", alpha: true, cull: "none" });
  const drawList = R.drawables;

  _loadPitCrew3DData().then((data) => {
    if (!data || !Array.isArray(data.slots) || R.drawables !== drawList) return;
    const crewSet = new MeshSet(fam);
    let mb = new MeshBuilder(1 << 15);
    const flush = () => {
      if (mb.ni > 0) {
        crewSet.add(mb.upload(), 0, 3, 420);
        mb = new MeshBuilder(1 << 15);
      }
    };
    for (let i = 0; i < placements.length; i++) {
      const pl = placements[i];
      const slotMesh = data.slots[pl.slot % data.slots.length];
      if (!slotMesh) continue;
      if (mb.nv + (slotMesh.nVerts || 0) > 58000) flush();
      _stampCrewMesh3D(mb, slotMesh, pl.x, pl.y, pl.z, pl.fx, pl.fz, pl.scale);
    }
    flush();

    let bg3 = null;
    drawList.push({
      draw(pass, ctxPass) {
        if (!fam.bgl3 || typeof _photoCrewTex === "undefined" || !_photoCrewTex) return;
        if (!bg3) {
          bg3 = G.dev.createBindGroup({
            layout: fam.bgl3,
            entries: [{ binding: 0, resource: _photoCrewTex.createView() }],
          });
        }
        pass.setBindGroup(3, bg3);
        crewSet.draw(pass, ctxPass);
      },
    });
  });
}
