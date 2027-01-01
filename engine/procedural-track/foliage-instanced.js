"use strict";
/**
 * engine/procedural-track/foliage-instanced.js - Renderizador GPU Instanced para bosques procedurales.
 * Responsabilidad Única (SRP):
 * - Registrar el shader instanciado WGSL["mat_proc_tree_inst"] compatible con PASS_GBUF y PASS_SHADOW.
 * - Subir 1 sola malla completa + 1 malla LOD por especie y acumular instancias [pos, scale, yaw, lum, tint]
 *   por bloque espacial (chunk) con culling zero-allocation por frustum y distancia.
 */

if (typeof WGSL !== "undefined") {
  WGSL["mat_proc_tree_inst"] = `
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec4f,
  @location(2) uv: vec2f,
  @location(3) mat: vec4u,
  @location(4) col: vec4f,
  @location(5) i0: vec4f,
  @location(6) i1: vec4f,
  @location(7) i2: vec4f,
}
fn vert(in: VIn) -> VSOut {
  var o: VSOut;
  let c = in.i1.x; let s = in.i1.y; let sc = in.i0.w;
  // Culling por instancia en GPU: colapsar árboles muy lejanos fuera del radio útil (objetivo 120 FPS)
  let camD = distance(in.i0.xyz, F.camPos.xyz);
  let cullFade = 1.0 - smoothstep(460.0, 560.0, camD);
  let p = in.pos * (sc * select(0.0, 1.0, cullFade > 0.01));
  // Inclinación orgánica sutil (±3°) + balanceo real por viento F.wind ponderado por altura
  let tiltX = sin(in.i0.x * 0.37 + in.i0.z * 0.23) * 0.052;
  let tiltZ = cos(in.i0.x * 0.29 - in.i0.z * 0.41) * 0.052;
  let hFrac = clamp(p.y / max(6.0, 10.0 * sc), 0.0, 1.5);
  let swayW = hFrac * hFrac * 0.22 * F.wind.z;
  let phBase = in.i0.x * 0.065 + in.i0.z * 0.052;
  let gNow = sin(F.wind.w * 1.45 + phBase) + 0.35 * sin(F.wind.w * 2.9 + phBase * 1.7 + p.y * 0.2);
  let tPrev = F.wind.w - F.misc.x;
  let gPrev = sin(tPrev * 1.45 + phBase) + 0.35 * sin(tPrev * 2.9 + phBase * 1.7 + p.y * 0.2);
  let wDir = vec3f(F.wind.x, 0.0, F.wind.y);
  let rel = vec3f(p.x * c - p.z * s + p.y * tiltX, p.y, p.x * s + p.z * c + p.y * tiltZ);
  o.wpos = in.i0.xyz + rel + wDir * (gNow * swayW);
  o.pwpos = in.i0.xyz + rel + wDir * (gPrev * swayW);
  let ln = in.nrm.xyz;
  o.nrm = normalize(vec3f(ln.x * c - ln.z * s, ln.y, ln.x * s + ln.z * c));
  o.uv = in.uv;
  o.mat = in.mat.x | (in.mat.y << 8u) | (in.mat.z << 16u) | (in.mat.w << 24u);
  let isLeaf = in.mat.x == 1u;
  let leafVar = (0.70 + 0.30 * in.col.r) * in.i1.z;
  let colRgb = select(in.col.rgb, min(vec3f(1.0), in.i2.rgb * leafVar), isLeaf);
  o.col = vec4f(colRgb, in.col.a);
  o.ext = vec4f(0.0);
  return o;
}
fn surf(in: V2F, ff: bool) -> Surface {
  var s = surfDefault(normalize(select(-in.nrm, in.nrm, ff)));
  s.albedo = in.col.rgb;
  s.rough = 0.88;
  s.ao = in.col.a;
  s.sss = 0.08;
  return s;
}
`;
}

/**
 * Crea un acumulador y renderizador GPU Instanced para todos los árboles del circuito.
 * @param {Array<{ model: any, mesh: any, lodMesh: any }>} treeMeshes Catálogo de especies cargadas.
 * @param {number} chunkCount Número de bloques espaciales para frustum culling.
 * @returns {any | null} Objeto { add, upload } o null si WebGPU no está activo.
 */
function createInstancedForestRenderer(treeMeshes, chunkCount) {
  if (
    typeof G === "undefined" ||
    !G ||
    !G.dev ||
    typeof R === "undefined" ||
    !R ||
    typeof mkFamily !== "function" ||
    typeof VLAYOUT === "undefined" ||
    !Array.isArray(treeMeshes) ||
    treeMeshes.length === 0
  ) {
    return null;
  }

  const instLayout = {
    arrayStride: 48,
    stepMode: "instance",
    attributes: [
      { shaderLocation: 5, offset: 0, format: "float32x4" },
      { shaderLocation: 6, offset: 16, format: "float32x4" },
      { shaderLocation: 7, offset: 32, format: "float32x4" },
    ],
  };

  const fam =
    R.families.proc_tree_inst ||
    mkFamily("proc_tree_inst", {
      src: "mat_proc_tree_inst",
      buffers: [VLAYOUT, instLayout],
      cull: "none",
    });

  // Subir 1 sola vez la malla completa y la malla LOD por cada especie
  const gpuSpecies = treeMeshes.map((entry) => ({
    full: entry.mesh.upload(),
    lod: entry.lodMesh.upload(),
    leafColor: entry.model.foliageColor || [0.12, 0.3, 0.1],
  }));

  // Cubetas: key = `${chunkIdx}_${speciesIdx}_${tier}` (tier: 0=shadow front, 1=mid front, 2=LOD back)
  const buckets = new Map();

  /**
   * Registra una instancia de árbol en su cubeta espacial sin clonar vértices.
   * @param {number} chunkIdx Índice de chunk espacial.
   * @param {number} speciesIdx Índice de especie en treeMeshes.
   * @param {number} tier 0=primera fila con sombra, 1=primera fila sin sombra, 2=filas traseras LOD.
   * @param {number} x Coordenada X.
   * @param {number} y Coordenada Y base.
   * @param {number} z Coordenada Z.
   * @param {number} scale Escala uniforme.
   * @param {number} rot Rotación Y en radianes.
   * @param {number[]} tint Multiplicador RGB de follaje.
   * @param {number} lumMult Variación de luminosidad.
   * @returns {void}
   */
  function add(chunkIdx, speciesIdx, tier, x, y, z, scale, rot, tint, lumMult) {
    const key = (chunkIdx << 8) | (speciesIdx << 2) | tier;
    let b = buckets.get(key);
    if (!b) {
      b = {
        speciesIdx,
        tier,
        data: [],
        minX: Infinity,
        maxX: -Infinity,
        minY: Infinity,
        maxY: -Infinity,
        minZ: Infinity,
        maxZ: -Infinity,
      };
      buckets.set(key, b);
    }
    const lc = gpuSpecies[speciesIdx].leafColor;
    b.data.push(
      x, y, z, scale,
      Math.cos(rot), Math.sin(rot), lumMult, 0,
      lc[0] * tint[0], lc[1] * tint[1], lc[2] * tint[2], 1,
    );
    if (x < b.minX) b.minX = x;
    if (x > b.maxX) b.maxX = x;
    if (y < b.minY) b.minY = y;
    if (y + 24 * scale > b.maxY) b.maxY = y + 24 * scale;
    if (z < b.minZ) b.minZ = z;
    if (z > b.maxZ) b.maxZ = z;
  }

  /**
   * Sube todos los buffers de instancias a GPU y registra un único drawable zero-allocation.
   * @returns {void}
   */
  function upload() {
    const gfxQ =
      (typeof window !== "undefined" && (window.GFX_QUALITY || (window.localStorage && window.localStorage.getItem("carreras_gfx_quality")))) ||
      "high";
    const distScale = gfxQ === "low" ? 0.65 : gfxQ === "medium" ? 0.85 : 1.0;
    const allowTreeShadows = gfxQ !== "low";
    const batches = [];
    for (const b of buckets.values()) {
      const instCount = (b.data.length / 12) | 0;
      if (instCount <= 0) continue;
      const arr = new Float32Array(b.data);
      const ibuf = G.dev.createBuffer({
        size: arr.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
      });
      G.dev.queue.writeBuffer(ibuf, 0, arr);
      const sp = gpuSpecies[b.speciesIdx];
      const mesh = b.tier === 2 ? sp.lod : sp.full;
      const cx = (b.minX + b.maxX) * 0.5;
      const cy = (b.minY + b.maxY) * 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5;
      const r = Math.hypot(b.maxX - cx, b.maxY - cy, b.maxZ - cz) + 12.0;
      batches.push({
        vb: mesh.vb,
        ib: mesh.ib,
        idxCount: mesh.count,
        instBuf: ibuf,
        instCount,
        flags: b.tier === 0 && allowTreeShadows ? 3 : 1,
        maxDist: (b.tier === 0 ? 420 : b.tier === 1 ? 680 : 520) * distScale,
        cx,
        cy,
        cz,
        r,
      });
    }
    if (batches.length === 0) return;

    R.drawables.push({
      draw(pass, ctx) {
        const pipe = fam.pipe[ctx.kind];
        if (!pipe) return;
        const bit = 1 << ctx.kind;
        let bound = false;
        const pl = ctx.planes;
        const np = ctx.nPlanes;
        for (let i = 0; i < batches.length; i++) {
          const it = batches[i];
          if (ctx.isMirror) {
            if (!(it.flags & 1)) continue;
          } else if (!(it.flags & bit)) {
            continue;
          }
          const rr = it.r;
          let vis = true;
          for (let k = 0; k < np; k++) {
            if (pl[k * 4] * it.cx + pl[k * 4 + 1] * it.cy + pl[k * 4 + 2] * it.cz + pl[k * 4 + 3] < -rr) {
              vis = false;
              break;
            }
          }
          if (!vis) continue;
          const dx = it.cx - ctx.cx;
          const dy = it.cy - ctx.cy;
          const dz = it.cz - ctx.cz;
          const effMax = ctx.isMirror ? Math.min(it.maxDist, 180) : it.maxDist;
          const md = effMax + rr;
          if (dx * dx + dy * dy + dz * dz > md * md) continue;
          if (!bound) {
            pass.setPipeline(pipe);
            R.dyn2[0] = 0;
            pass.setBindGroup(2, R.objBG, R.dyn2, 0, 1);
            bound = true;
          }
          pass.setVertexBuffer(0, it.vb);
          pass.setVertexBuffer(1, it.instBuf);
          pass.setIndexBuffer(it.ib, "uint32");
          pass.drawIndexed(it.idxCount, it.instCount);
        }
      },
    });
  }

  return { add, upload };
}
