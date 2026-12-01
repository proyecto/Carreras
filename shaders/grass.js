"use strict";
WGSL["veg_grass"] =
  `// Vegetación — césped: briznas generadas en la GPU en anillos centrados en la cámara (sin buffers de vértice).
// Cada instancia = una brizna en una celda de la cuadrícula (posición por hash de celda, estable en el mundo).
#include veg_common
struct VIn { @builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32 }
struct GrassU { p: vec4f, q: vec4f, r: vec4f, s: vec4f, t: vec4f, u: vec4f }   // s = (puerta teleobjetivo, semilado anillo, centro xz) | t = (zoom, semilado anillo anterior, centro xz anterior) | p = (celda m, celdas/bloque, bloques/lado, segmentos) | q = fades (entra0, entra1, sale0, sale1) | r = (anchura, anillo, origenX, origenZ en bloques)
@group(3) @binding(0) var tForest: texture_2d<f32>;
@group(3) @binding(1) var<uniform> GR: GrassU; // @dyn
@group(3) @binding(2) var tLeaf: texture_2d<f32>;
fn grassWind(xz: vec2f, time: f32) -> vec2f {
  let W = F.wind.xy; let ph = dot(xz, W) * 0.22 - time * 1.6;
  let g = 0.5 + 0.5 * sin(ph) * sin(ph * 0.37 + xz.x * 0.05 + 1.7) + 0.25 * sin(time * 3.1 + xz.x * 1.3 + xz.y * 0.9);
  return W * (0.12 + 0.3 * g) * F.wind.z + vec2f(-W.y, W.x) * 0.06 * sin(time * 2.3 + xz.y * 0.8) * F.wind.z;
}
fn vert(in: VIn) -> VSOut {
  var o: VSOut;
  let cell = GR.p.x; let bs = u32(GR.p.y); let B = u32(GR.p.z); let K = u32(GR.p.w); let ring = GR.r.y;
  let b = in.ii / (bs * bs); let l = in.ii % (bs * bs);
  let cxz = vec2f(f32((b % B) * bs + l % bs), f32((b / B) * bs + l / bs)) + GR.r.zw * f32(bs);
  let h = hash22(cxz + ring * 37.0); let h2 = hash22(cxz * 1.37 + 11.3 + ring * 5.0);
  // matas (K = 0): jitter de hasta una celda entera a cada lado (la cuadrícula desaparece); briznas: jitter dentro de la celda
  let xz = (cxz + select(select(h, h * 1.9 - 0.45, ring > 0.5), h * 2.4 - 0.7, K == 0u)) * cell;
  let dW = distance(xz, F.camPos.xz);
  // distancia efectiva: con teleobjetivo (cámara de TV) el césped lejano se ve ampliado — vale distancia × zoom
  let d = dW * GR.t.x;
  // cobertura de este anillo (se atenúa antes del borde) y del anillo anterior (aparece donde el anterior no cubre)
  let eS = max(abs(xz.x - GR.s.z), abs(xz.y - GR.s.w)) / GR.s.y; let extS = 1.0 - smoothstep(0.8, 0.97, eS);
  var extP = 0.0; if (GR.t.y > 0.0) { let eP = max(abs(xz.x - GR.t.z), abs(xz.y - GR.t.w)) / GR.t.y; extP = 1.0 - smoothstep(0.8, 0.97, eP); }
  let z = wmZone(xz);
  // el límite segado/rústico no es una recta: el ruido (solo en la franja de transición) recorta el borde en lenguas y matas sueltas
  let bn = (textureSampleLevel(tNoise, sLin, xz * 0.071, 0.0).r - 0.5) * 0.9 + (h2.x - 0.5) * 0.35;
  let dEdge = z.r * 32.0 - 8.0; let tall = smoothstep(0.12, 0.6, z.b + bn * 4.0 * z.b * (1.0 - z.b));
  let forest = textureSampleLevel(tForest, sClamp, (xz - F.wm.xy + 1.0) / (vec2f(textureDimensions(tForest)) * 2.0), 0.0).r;
  let patchN = textureSampleLevel(tNoise, sLin, xz * 0.013, 0.0).rg;
  var ok = wmIn(xz) && dEdge > 1.5 && z.g < 0.485 && z.a < 0.48 && h2.y > forest * 0.75;
  // altura: segada junto a la cinta asfáltica; crecida y en matas en terreno rústico y sotobosque
  let clump = smoothstep(0.25, 0.7, patchN.x) * 0.8 + 0.35;
  // (la segada crece ligeramente con la distancia: a 40–70 m la brizna aún tiene 3–5 píxeles de altura y da relieve al césped)
  var ht = mix((0.07 + 0.075 * h2.x) * (1.0 + 0.35 * sat(d / 22.0) + 0.9 * sat((d - 24.0) / 40.0)), (0.34 + 0.5 * h2.x * h2.x + 0.25 * h.y) * clump, tall);
  ht *= mix(1.0, 0.5, forest) * smoothstep(1.5, 2.7, dEdge);
  var fade = max(smoothstep(GR.q.x, GR.q.y, d), 1.0 - extP) * (1.0 - smoothstep(GR.q.z, GR.q.w, d)) * extS;
  if (K == 0u) {
    // matas en grupos irregulares: claros sin mata (ruido de baja frecuencia) + huecos aleatorios
    let cl = textureSampleLevel(tNoise, sLin, xz * 0.023 + ring * 0.21, 0.0).g;
    // en los anillos lejanos (laderas vistas de lejos o con teleobjetivo) la cobertura es casi continua; de cerca quedan las matas con huecos
    let farR = step(2.5, ring);
    fade *= tall * GR.s.x * smoothstep(mix(0.3, 0.12, farR), mix(0.5, 0.3, farR), cl + (h2.x - 0.5) * 0.3);
    if (hash21(cxz * 2.71 + ring * 3.3) < mix(0.3, 0.08, farR)) { ok = false; }
  }
  if (ring > 4.5) { fade *= 1.0 - smoothstep(0.25, 0.6, tall); }   // anillo distante de briznas: solo hierba segada (la alta corresponde a las matas)
  ht *= fade;
  if (ht < 0.012) { ok = false; }
  // junto a la pista el mapa de alturas queda hasta 0,3 m por debajo del arcén (ver terrainH): la superficie visible es el máximo entre
  // el arcén (plano de pista, cayendo tras 1,62 m) y el terreno
  let tDy = -0.3 * (1.0 - smoothstep(0.2, 2.2, dEdge)); let aDy = -0.07 * sat((dEdge - 1.62) / 0.48) - 0.48 * sat((dEdge - 2.1) / 0.5);
  let y0 = wmHeight(xz) - tDy + max(aDy, tDy);
  let base = vec3f(xz.x, y0 - 0.01, xz.y);
  if (!ok) { o.wpos = base; o.pwpos = base; o.nrm = vec3f(0.0, 1.0, 0.0); o.uv = vec2f(0.0); o.mat = 0u; o.col = vec4f(0.0); o.ext = vec4f(0.0); return o; }
  let w1 = grassWind(xz, F.wind.w); let w0 = grassWind(xz, F.wind.w - F.misc.x);
  let patchD = sat(patchN.y * 1.6 - 0.45 + h2.x * 0.3) * tall;
  if (K == 0u) {
    // mata: tarjeta vertical con la mata del atlas (muchas briznas finas y curvas de alturas variadas)
    let cx = f32(in.vi & 1u) * 2.0 - 1.0; let cy = f32(in.vi >> 1u);
    let yawc = h.x * 6.2831853; var fw = vec2f(cos(yawc), sin(yawc));
    // gira parcialmente hacia la cámara (sin convertirse en billboard puro)
    let tc = normalize(F.camPos.xz - xz); let sdc = normalize(mix(vec2f(-fw.y, fw.x), vec2f(-tc.y, tc.x) * sign(dot(vec2f(-fw.y, fw.x), vec2f(-tc.y, tc.x)) + 1e-4), 0.55));
    // variantes: mata entera o solo la mitad izquierda/derecha de la tesela (tres formas, espejables), tamaños variados
    let v1 = hash21(cxz * 0.731 + 4.1 + ring); let v2 = hash21(cxz * 1.913 + 9.7);
    let cu = select(0.5, select(0.31, 0.69, v2 > 0.5), v1 < 0.6); let hu = select(0.47, 0.29, v1 < 0.6);
    let hc = ht * 1.25 * (0.45 + 1.05 * h2.y * h2.y) * select(1.0, 1.5, ring > 2.5) * select(1.0, 1.2, ring > 3.5); let wc = GR.r.x * (0.5 + 1.1 * h.y) * (0.6 + 0.5 * sat(hc)) * (hu / 0.47 * 0.8 + 0.2);
    let sway = (fw * (0.1 + 0.25 * h.y)) * hc * cy;
    o.wpos = base + vec3f(sdc.x, 0.0, sdc.y) * (cx * wc) + vec3f(0.0, hc * cy, 0.0) + vec3f(sway.x + w1.x * hc * cy, 0.0, sway.y + w1.y * hc * cy);
    o.pwpos = base + vec3f(sdc.x, 0.0, sdc.y) * (cx * wc) + vec3f(0.0, hc * cy, 0.0) + vec3f(sway.x + w0.x * hc * cy, 0.0, sway.y + w0.y * hc * cy);
    o.nrm = normalize(vec3f(fw.x * 0.25, 1.0, fw.y * 0.25));
    // puntas verdes (algo más claras que el césped segado), solo las manchas secas tiran a paja — sin amarillo saturado
    let tipT = mix(mix(COL_GRASS * 1.25, vec3f(0.088, 0.142, 0.036), tall), vec3f(0.15, 0.15, 0.058), patchD * 0.4);
    var cc = mix(COL_GRASS_ROOT * 1.3, tipT, smoothstep(0.0, 0.9, cy)) * (0.66 + 0.6 * h.y) * mix(vec3f(0.74, 0.84, 0.86), vec3f(1.26, 1.1, 0.66), v2);   // cada mata con su tono (del verde oscuro al oliva)
    o.col = vec4f(cc, mix(0.22, 1.0, sqrt(cy)) * mix(1.0, 0.6, forest));
    // tesela 5 del atlas (mata): columnas 4x2 → (1, 1)
    o.uv = vec2f((1.0 + (cu + hu * cx * select(1.0, -1.0, h2.x > 0.5))) / 4.0, (1.0 + (1.0 - cy) * 0.985 + 0.006) / 2.0);
    o.mat = 1u; o.ext = vec4f(tall, cy, 0.0, d);
    return o;
  }
  let lvl = min(in.vi >> 1u, K); let side = f32(in.vi & 1u) * 2.0 - 1.0; let tip = (in.vi >> 1u) >= K;
  let t = f32(lvl) / f32(K);
  let yaw = h.x * 6.2831853 + h2.y * 3.0; let fwd = vec2f(cos(yaw), sin(yaw)); let sd = vec2f(-fwd.y, fwd.x);
  // anchura: nunca menor que ~0,9 píxel en la base (ensancha con distancia × zoom; una brizna subpíxel parpadearía y desaparecería)
  let pxw = dW * 2.0 * F.post.y / F.screen.y;
  let wid = max(GR.r.x * (0.65 + 0.7 * h2.y) * mix(1.35, 1.3, tall), pxw * 0.9) * (1.0 - 0.92 * pow(t, 1.6));   // briznas finas (la segada era un triángulo ancho)
  let lean = (0.12 + 0.5 * h.y * h.y) * mix(1.6, 1.0, tall);
  let bend = fwd * lean; let t2 = t * t;
  var off = vec3f(sd.x, 0.0, sd.y) * (wid * select(side, 0.0, tip));
  let up = vec3f(0.0, ht * t * (1.0 - 0.18 * t2 * (lean + length(w1))), 0.0);
  let stiff = mix(0.45, 1.0, tall);
  o.wpos = base + up + off + vec3f(bend.x + w1.x * stiff, 0.0, bend.y + w1.y * stiff) * (ht * t2);
  o.pwpos = base + up + off + vec3f(bend.x + w0.x * stiff, 0.0, bend.y + w0.y * stiff) * (ht * t2);
  // normal: casi vertical, inclinada por la cara de la brizna y la curvatura
  o.nrm = normalize(vec3f(fwd.x * 0.35 * side + bend.x * t, 1.0, fwd.y * 0.35 * side + bend.y * t));
  // color: raíz oscura → verde → punta (seca en la hierba alta), con manchas
  let dry = patchD;
  let tipC = mix(mix(COL_GRASS * 1.25, vec3f(0.088, 0.142, 0.036), tall), vec3f(0.15, 0.15, 0.058), dry * 0.4);
  let midC = mix(COL_GRASS, COL_GRASS * vec3f(1.0, 0.95, 0.8), tall * 0.5);
  let tk = 0.35;
  // hierba segada: raíz casi del color del césped (la alfombra de briznas enlaza con la textura del terreno sin oscurecerse)
  let rootC = mix(mix(COL_GRASS_ROOT, COL_GRASS, 0.7), COL_GRASS_ROOT, tall);
  var c = mix(rootC, midC, smoothstep(0.0, 0.45, t)); c = mix(c, tipC, smoothstep(tk, 1.0, t));
  c *= 0.78 + 0.44 * h.y;
  c *= mix(vec3f(0.8, 0.9, 0.86), vec3f(1.22, 1.1, 0.72), sat(patchN.x * 1.5 - 0.3 + (h2.y - 0.5) * 0.5));   // manchas de tono (verde oscuro ↔ verde amarillento) y variación mata a mata
  c *= mix(0.88, 1.0, tall);   // la segada ligeramente más oscura: enlaza con la textura del césped cuando acaban las briznas
  o.col = vec4f(c, mix(mix(0.62, 0.35, tall), mix(0.86, 1.0, tall), sat(t * 1.5)) * mix(1.0, 0.6, forest));
  o.uv = vec2f(side, t); o.mat = 0u; o.ext = vec4f(tall, t, 0.0, 0.0);
  return o;
}
fn surf(in: V2F, ff: bool) -> Surface {
  var s = surfDefault(normalize(in.nrm));
  s.albedo = in.col.rgb; s.ao = in.col.a; s.rough = 0.88; s.sss = 0.2 * in.ext.y;
  if (in.mat == 1u) {
    let t = textureSample(tLeaf, sLin, in.uv);
    if (vegCover(t.a, 0.45) <= vegNoise(in.pos.xy)) { discard; }   // borde de ~1 píxel resuelto por el TAA (sin dentado de tarjeta)
    // la textura modula el tono brizna a brizna y marca las briznas secas (paja) — el verde viene de la paleta para enlazar con el terreno
    let dryT = sat((t.r / max(t.g, 1e-3) - 0.82) * 3.5);
    s.albedo = mix(in.col.rgb, vec3f(0.19, 0.165, 0.075) * (0.55 + 0.6 * in.ext.y), dryT * 0.85) * clamp(0.5 + lum(t.rgb) * 8.0, 0.5, 1.1); s.sss = 0.11 * in.ext.y;   // la mata al sol no satura a paja
  }
  return s;
}
`;
