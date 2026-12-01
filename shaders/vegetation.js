"use strict";
WGSL["veg_common"] = `// Vegetación — animación de viento y utilidades comunes.
#include palette
const VEG_D0 = 65.0;   // Inicio/fin de transición malla → impostor (m)
const VEG_D1 = 85.0;
const VEG_U0 = 42.0;   // Sotobosque se atenúa entre U0 y U1
const VEG_U1 = 58.0;
const VEG_NT = 6.0;
const VEG_L0 = 18.0;   // Hojas individuales se atenúan entre L0 y L1
const VEG_L1 = 28.0;
// LOD por tamaño en pantalla: compensado por factor de zoom de la cámara.
// Distancias de transición escaladas por zoom.
fn vegZoom() -> f32 { return clamp(F.post.y * 2.0, 0.3, 1.25); }
// cambio malla → impostor: cada árbol tiene su umbral dentro del rango [D0, D1] y una ventana corta (5 m),
// en cada instante solo pocos árboles transicionan (evitando un tramado simultáneo en toda la masa boscosa)
// (conmutación neta sin bandas tramadas: evita que una copa híbrida malla/impostor degrade la estética visual
// contra el cielo donde las dos siluetas no coinciden; un árbol cambiando a ~100 m no se percibe)
fn vegFade(dEff: f32, seed: f32, d0: f32, d1: f32) -> f32 { let a = mix(d0, d1, fract(seed * 7.31 + 0.13)); return step(a, dEff); }
// Oscilación de viento en árbol: base, vector relativo al suelo,
// peso de rama (0 tronco .. 1 punta), oscilación de hojas y fase.
fn vegWind(base: vec3f, rel: vec3f, w: f32, fl: f32, ph: f32, time: f32) -> vec3f {
  let W = vec3f(F.wind.x, 0.0, F.wind.y); let S = F.wind.z; let X = vec3f(-F.wind.y, 0.0, F.wind.x);
  let p0 = base.x * 0.031 + base.z * 0.047;
  let gust = 0.55 + 0.45 * sin(time * 0.43 + p0) * sin(time * 0.71 + p0 * 1.7 + 1.3);
  let hb = rel.y * 0.05;
  var d = W * (hb * hb) * (0.16 + 0.34 * gust + 0.07 * sin(time * 1.31 + p0 * 3.0));
  let p1 = p0 * 5.0 + dot(rel, vec3f(0.37, 0.29, 0.41));
  d += (W * (0.35 * gust + 0.65 * sin(time * 1.7 + p1)) + X * 0.6 * sin(time * 2.3 + p1 * 1.3) + vec3f(0.0, 0.45, 0.0) * sin(time * 2.9 + p1 * 0.7)) * (w * w * 0.16);
  let p2 = ph * 40.0 + dot(rel, vec3f(2.1, 1.7, 2.6));
  d += (X * sin(time * 6.3 + p2) + vec3f(0.0, 0.7, 0.0) * sin(time * 7.9 + p2 * 1.4) + W * 0.5 * sin(time * 5.1 + p2 * 0.6)) * (fl * 0.035 * (0.5 + 0.8 * gust));
  return d * S;
}
// Dither estocástico temporal por píxel para bordes alfa y transiciones de LOD (integrado por TAA).

fn vegNoise(px: vec2f) -> f32 { return hash21(px + vec2f(F.misc.y * 17.13, F.misc.y * 31.71)); }
// Cobertura alfa suave de 1 píxel sin escalones de texel
fn vegCover(a: f32, thr: f32) -> f32 { return sat((a - thr) / clamp(fwidth(a), 0.02, 0.7) + 0.5); }
// Variación tonal por árbol: del verde esmeralda al oliva y tonos ocres/secos.

fn vegTint(seed: f32) -> vec3f {
  let a = fract(seed * 13.37 + 0.21); let b = fract(seed * 5.71 + 0.63); let l = fract(seed * 29.3 + 0.4);
  var c = mix(vec3f(0.72, 0.76, 0.62), vec3f(1.18, 1.0, 0.54), a * a * (3.0 - 2.0 * a));   // verde botella ↔ oliva amarillento
  c = mix(c, vec3f(0.64, 0.68, 0.56), smoothstep(0.74, 0.92, b));                           // copas muy umbrías (~20%)
  c = mix(c, vec3f(1.3, 1.06, 0.56), smoothstep(0.11, 0.03, b) * 0.7);                    // amarillentas (~8%)
  c = mix(c, vec3f(1.55, 0.74, 0.42), smoothstep(0.972, 0.995, a) * 0.8);                  // secas/rojizas (poco frecuentes)
  return c * (0.8 + 0.42 * l);
}
// Tonalidad por arquetipo botánico
const VEG_SP = array<vec3f, 9>(vec3f(0.92, 0.94, 0.86), vec3f(1.06, 1.0, 0.78), vec3f(0.88, 0.9, 0.88), vec3f(1.12, 1.06, 0.66), vec3f(1.0, 1.06, 0.72),
  vec3f(1.0, 1.0, 0.74), vec3f(0.94, 0.96, 0.78), vec3f(1.0, 1.1, 0.7), vec3f(1.1, 1.04, 0.66));
fn vegTintA(seed: f32, arch: f32) -> vec3f { return vegTint(seed) * VEG_SP[u32(clamp(arch, 0.0, 8.0))]; }
const VEG_H = array<f32, 9>(20.5, 12.6, 27.9, 11.7, 8.5, 3.7, 1.8, 0.5, 1.2);   // Altura por arquetipo (m)
#ifdef PASS_SHADOW
// Proyección de sombras de árboles en cascadas de luz.

fn vegShadowCull(base: vec3f, h: f32) -> bool {
  let slot = P.camPos.w; if (slot > 3.5) { return false; }
  let lp = P.viewProj * vec4f(base + vec3f(0.0, h * 0.5, 0.0), 1.0);
  let inv = length(vec3f(P.viewProj[0][0], P.viewProj[1][0], P.viewProj[2][0]));   // 1 / radio de la cascada
  let m = (h * 0.75 + 5.0) * inv;
  return abs(lp.x) > 1.0 + m || abs(lp.y) > 1.0 + m || lp.z > 1.02 || lp.z < -0.08;
}
// en cascadas 0 y 1 solo los árboles próximos al frustum usan malla; los lejanos proyectan desde impostores
// (cuya sombra ya llega difusa) usando la tarjeta
fn vegShadowMesh(base: vec3f, fade: f32) -> bool {
  let slot = P.camPos.w; if (slot > 2.5 || fade >= 0.5) { return false; }
  let lp = P.viewProj * vec4f(base, 1.0);
  let inv = length(vec3f(P.viewProj[0][0], P.viewProj[1][0], P.viewProj[2][0]));
  let zr = 1.0 / max(length(vec3f(P.viewProj[0][2], P.viewProj[1][2], P.viewProj[2][2])), 1e-6);   // profundidad total de la caja (m)
  return abs(lp.x) < 1.0 + 20.0 * inv && abs(lp.y) < 1.0 + 20.0 * inv && (1.0 - lp.z) * zr < 2.0 / inv + 75.0;
}
#endif
`;
WGSL["veg_bake"] =
  `// Vegetación — horneado de impostores ortográficos en 8 azimuts.
struct BU { vp: mat4x4f }
@group(0) @binding(0) var<uniform> U: BU; // @dyn
@group(0) @binding(1) var tLeaf: texture_2d<f32>;
@group(0) @binding(2) var sLeaf: sampler;
@group(0) @binding(3) var tNoise: texture_2d<f32>;
struct VIn { @location(0) pos: vec3f, @location(1) nrm: vec4f, @location(2) uv: vec2f, @location(3) mat: vec4u, @location(4) col: vec4f }
struct V2F { @builtin(position) pos: vec4f, @location(0) nrm: vec3f, @location(1) uv: vec2f, @location(2) @interpolate(flat) mat: u32, @location(3) col: vec4f }
@vertex fn vs(in: VIn) -> V2F {
  var o: V2F; o.pos = U.vp * vec4f(in.pos, 1.0); o.nrm = in.nrm.xyz; o.uv = in.uv; o.mat = in.mat.x | (in.mat.z << 16u); o.col = in.col; return o;
}
struct BOut { @location(0) a: vec4f, @location(1) n: vec4f }
@fragment fn fs(in: V2F) -> BOut {
  var o: BOut; let n = normalize(in.nrm);
  if ((in.mat & 255u) == 1u) {
    let t = textureSample(tLeaf, sLeaf, in.uv);
    if (t.a < 0.25) { discard; }
    o.a = vec4f(t.rgb * in.col.rgb * mix(1.0, in.col.a, 0.75), smoothstep(0.25, 0.6, t.a));
    o.n = vec4f(n * 0.5 + 0.5, 1.0);
  } else {
    let bt = (in.mat >> 16u) & 255u;
    // corteza: estrías verticales con contraste (el tronco del impostor no debe verse liso ni claro)
    let k = (0.3 + 0.75 * smoothstep(0.3, 0.75, textureSample(tNoise, sLeaf, in.uv * vec2f(0.55, 0.11)).b)) * (0.7 + 0.5 * textureSample(tNoise, sLeaf, in.uv * vec2f(0.21, 0.07)).r);
    o.a = vec4f(in.col.rgb * k * 0.56 * mix(1.0, in.col.a, 0.75), 1.0);
    o.n = vec4f(n * 0.5 + 0.5, 0.0);
  }
  return o;
}
`;
WGSL["veg_tree"] =
  `// Vegetación — mallas de árbol/sotobosque instanciadas (cerca). Cambio progresivo a impostor a lo lejos.
#include veg_common
struct VIn { @location(0) pos: vec3f, @location(1) nrm: vec4f, @location(2) uv: vec2f, @location(3) mat: vec4u, @location(4) col: vec4f, @location(5) i0: vec4f, @location(6) i1: vec4f }
@group(3) @binding(0) var tLeaf: texture_2d<f32>;
@group(3) @binding(1) var sLeaf: sampler;
fn vert(in: VIn) -> VSOut {
  var o: VSOut;
  let base = in.i0.xyz; let s = in.i0.w; let c = in.i1.x; let sn = in.i1.y;
  let lp = in.pos * s; let rel = vec3f(lp.x * c - lp.z * sn, lp.y, lp.x * sn + lp.z * c);
  let ln = in.nrm.xyz; o.nrm = vec3f(ln.x * c - ln.z * sn, ln.y, ln.x * sn + ln.z * c);
  let d = distance(base.xz, F.camPos.xz) * vegZoom();   // distancia efectiva (con el zoom de la lente)
  let under = in.i1.w >= VEG_NT;
  var fade = vegFade(d, in.i1.z, VEG_D0, VEG_D1);
  if (under) { fade = vegFade(d, in.i1.z, VEG_U0, VEG_U1); }
  let fl = f32(in.mat.w) / 255.0; let ph = f32(in.mat.y) / 255.0;
  let t = F.wind.w;
  var wp = base + rel + vegWind(base, rel, in.nrm.w, fl, ph, t);
  var pp = base + rel + vegWind(base, rel, in.nrm.w, fl, ph, t - F.misc.x);
#ifdef PASS_SHADOW
  if ((!under && !vegShadowMesh(base, fade)) || fade >= 0.5 || vegShadowCull(base, VEG_H[u32(in.i1.w)] * s)) { wp = base; pp = base; }
#else
  if (fade >= 1.0) { wp = base; pp = base; }
#endif
  o.wpos = wp; o.pwpos = pp; o.uv = in.uv;
  o.mat = in.mat.x | (in.mat.y << 8u) | (in.mat.z << 16u) | (in.mat.w << 24u);
  let tint = vegTintA(in.i1.z, in.i1.w);
  // en proximidad, las hojas individuales cubren los quads: estos forman el núcleo sombreado de la copa
  let inner = select(1.0, mix(0.78, 1.0, smoothstep(VEG_L0 * 0.8, VEG_L1 * 1.5, d)), !under && in.i1.w != 3.0);
  o.col = vec4f(in.col.rgb * select(vec3f(1.0), tint * inner, in.mat.x == 1u), in.col.a);
  o.ext = vec4f(fade, in.i1.z, rel.y, d);
  return o;
}
fn leafAlpha(uv: vec2f) -> f32 { return textureSample(tLeaf, sLeaf, uv).a; }
fn surfAlpha(in: V2F) -> f32 {
  if (matId(in.mat) != 1u) { return 1.0; }
  return leafAlpha(in.uv) * 0.84;   // sombra ligeramente calada: pequeños intersticios de luz entre hojas
}
fn surf(in: V2F, ff: bool) -> Surface {
  let nz = vegNoise(in.pos.xy);
  // fracción conservada del fragmento: cambio de LOD (complementario al impostor), desvanecimiento cerca de la lente y cobertura del borde foliar,
  // todo en una única prueba estocástica por píxel
  var keep = 1.0 - in.ext.x;
  let dcam = distance(in.wpos, F.camPos.xyz);
  // follaje muy cerca de la lente desaparece poco a poco (evita polígonos planos delante de una cámara de TV)
  keep *= sat((dcam - 1.0) / 2.2);
  var s = surfDefault(normalize(in.nrm));
  if (matId(in.mat) == 1u) {
    let t = textureSample(tLeaf, sLeaf, in.uv);
    keep *= vegCover(t.a, 0.5);   // umbral elevado: copa más aireada (ramas y cielo visibles entre follaje)
    // quad próximo a la lente: se desvanece gradualmente preservando las hojas individuales
    if (in.ext.w < VEG_D0) { keep *= sat((dcam - 3.0) / 5.0); }
    if (keep <= nz) { discard; }
    let ao = in.col.a;
    // iluminación volumétrica en copa: normal volumétrica modulada por el plano del quad y microrrelieve foliar
    // para que cada mata reciba el sol de forma distinta (masas claras y oscuras en lugar de mancha plana)
    var geo = normalize(cross(dpdx(in.wpos), dpdy(in.wpos))); if (dot(geo, s.normal) < 0.0) { geo = -geo; }
    let dn = textureSample(tNoise, sLin, in.uv * 3.0 + in.ext.y * 13.0).rg - 0.5;
    let lum0 = dot(t.rgb, vec3f(0.3, 0.6, 0.1));
    s.normal = normalize(mix(s.normal, geo, 0.2) + vec3f(dn.x, (lum0 - 0.25) * 0.5, dn.y) * 0.26);
    // hojas en cara opuesta de la copa (normal orientada lejos de la cámara): se aprecia el envés foliar
    // no expuesto al sol directo — solo luz transmitida. Se invierte la normal para coherencia a contraluz.
    let Vd = normalize(F.camPos.xyz - in.wpos); let nvd = dot(s.normal, Vd);
    if (nvd < 0.0) { s.normal = normalize(s.normal - Vd * (nvd * 1.7)); }
    // núcleo interior más umbrío (auto-sombra volumétrica), periferia más luminosa
    // verde forestal denso de baja saturación (tono por especie de árbol); variaciones a escala de mata
    // (ruido celular): matas claras y oscuras juntas dan lectura de follaje a media distancia en vez de mancha lisa
    var lc = t.rgb * in.col.rgb * vec3f(0.57, 0.64, 0.33);   // verde natural, saturación moderada
    let cell = textureSample(tNoise, sLin, in.uv * 1.6 + in.ext.y * 7.0).b; let cell2 = textureSample(tNoise, sLin, in.uv * 0.55 + in.ext.y * 3.0).r;
    lc *= (0.74 + 0.5 * cell) * (0.78 + 0.44 * cell2);   // variación continua (sin escalones que posterizan la copa)
    lc = mix(lc, lc * vec3f(1.2, 1.1, 0.72), smoothstep(0.62, 0.9, cell2) * ao * 0.4);   // puntas al sol tiran al verde amarillento
    // núcleo de la copa: verde umbrío no nulo (~60% del albedo exterior; resto modulado por oclusión)
    s.albedo = lc * mix(0.62, 1.0, ao * ao);
    // a corta distancia los quads forman el interior sombrío bajo las hojas geométricas
    let nearK = smoothstep(VEG_L0 * 0.8, VEG_L1 * 1.5, in.ext.w);
    // translucidez (subsurface): hojas perimetrales atravesadas por el sol adquieren tono verde vivo a contraluz
    // (el pase de luz devuelve ~1,7 × sss del sol de frente: ~20% atraviesa)
    s.sss = (0.26 + 0.12 * sat(-nvd * 2.0)) * (0.12 + 0.88 * ao * ao) * mix(0.45, 1.0, nearK);
    // contraluz: mirando hacia el sol, las hojas periféricas adquieren reflejo verde-dorado
    let back = smoothstep(0.15, 0.8, dot(-Vd, F.sunDir.xyz)) * ao * ao;
    s.albedo = mix(s.albedo, s.albedo * vec3f(1.28, 1.22, 0.66), back * 0.7);
    // dispersión luminosa periférica: resplandor dorado en hojas exteriores contra la fuente solar
    // (evita auto-oclusión excesiva; radiancia = albedo × emissive × 16 ≈ 25% de la luz solar directa)
    s.emissive = 0.05 * smoothstep(0.35, 0.9, dot(-Vd, F.sunDir.xyz)) * ao * ao * ao * smoothstep(1.5, 5.0, in.ext.z);
    // brillo especular: cutícula cerosa brillante en ciertas hojas; el resto mate
    s.rough = mix(0.95, 0.7, smoothstep(0.7, 0.85, cell) * ao); s.ao = max(ao, 0.58) * mix(0.88, 1.0, nearK);
    // envés de la hoja: ligeramente más claro y mate
    if (!ff) { s.albedo *= vec3f(1.06, 1.08, 0.94); s.rough = 0.98; }
  } else {
    if (keep <= nz) { discard; }
    let bt = (in.mat >> 16u) & 255u; let N = s.normal;
    // corteza en dos escalas: surcos verticales profundos (ruido celular estirado) + placas/escamas finas; relieve por gradiente de altura
    var sc = vec2f(0.55, 0.11); var depth = 1.0;
    if (bt == 1u) { sc = vec2f(0.34, 0.42); depth = 0.42; } if (bt == 2u) { sc = vec2f(0.5, 1.4); depth = 0.7; }
    let wr = textureSample(tNoise, sLin, in.uv * vec2f(0.21, 0.07)).rg;
    let q = in.uv * sc + wr * 0.09; let e = 0.004;
    let q2 = in.uv * sc * vec2f(3.1, 2.3) + wr.yx * 0.05;
    let h0 = textureSample(tNoise, sLin, q).b * 0.72 + textureSample(tNoise, sLin, q2).b * 0.28;
    let hx = textureSample(tNoise, sLin, q + vec2f(e, 0.0)).b * 0.72 + textureSample(tNoise, sLin, q2 + vec2f(e * 3.1, 0.0)).b * 0.28;
    let hy = textureSample(tNoise, sLin, q + vec2f(0.0, e)).b * 0.72 + textureSample(tNoise, sLin, q2 + vec2f(0.0, e * 2.3)).b * 0.28;
    let g = vec2f(hx - h0, hy - h0) / e * 0.034 * depth;
    let dp1 = dpdx(in.wpos); let dp2 = dpdy(in.wpos); let du1 = dpdx(q); let du2 = dpdy(q);
    let p2 = cross(dp2, N); let p1 = cross(N, dp1);
    let T = p2 * du1.x + p1 * du2.x; let B = p2 * du1.y + p1 * du2.y; let im = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
    let fd = sat(1.25 - in.ext.w / 70.0);
    s.normal = normalize(N - (T * g.x + B * g.y) * im * fd);
    // surco oscuro (h0 bajo) × cresta clara: contraste fuerte para que el relieve también destaque en sombra
    let ridge = smoothstep(0.28, 0.72, h0);
    var k = mix(1.0, mix(0.16, 1.45, ridge), 0.5 + 0.5 * depth) * (0.6 + 0.8 * wr.x);
    // vetas verticales estilizadas y oscurecimiento basal junto al suelo (humedad y tierra)
    let vein = textureSample(tNoise, sLin, in.uv * vec2f(1.9, 0.05)).g;
    k *= mix(0.68, 1.14, smoothstep(0.35, 0.62, vein)) * mix(0.5, 1.0, smoothstep(0.0, 1.8, in.ext.z));
    if (bt == 2u) { k *= 0.72 + 0.28 * smoothstep(0.08, 0.2, abs(fract(in.uv.y * 2.6) - 0.5)); }
    if (bt == 1u) { // corteza lisa: manchas claras de liquen y anillos horizontales discretos
      let pt = textureSample(tNoise, sLin, in.uv * vec2f(0.33, 0.12) + 0.4).r;
      k *= mix(0.82, 1.3, smoothstep(0.5, 0.66, pt)) * (0.9 + 0.1 * smoothstep(0.1, 0.25, abs(fract(in.uv.y * 1.3 + wr.x) - 0.5)));
    }
    // musgo/líquenes cerca de la base y en las caras orientadas hacia arriba
    let moss = smoothstep(0.46, 0.7, wr.y + (1.0 - sat(in.ext.z * 0.2)) * 0.26 + sat(N.y) * 0.25) * 0.6;
    // variación de color a lo largo del tronco (franjas más rojizas y grisáceas) + musgo
    let hue = textureSample(tNoise, sLin, in.uv * vec2f(0.13, 0.031) + 0.7).g;
    s.albedo = mix(in.col.rgb * mix(vec3f(1.12, 0.92, 0.78), vec3f(0.86, 0.98, 1.1), smoothstep(0.3, 0.7, hue)) * k * 0.56, vec3f(0.07, 0.1, 0.03) * (0.6 + 0.8 * h0), moss);
    s.rough = 0.88; s.ao = in.col.a * mix(1.0, 0.4 + 0.6 * ridge, depth) * mix(0.55, 1.0, smoothstep(0.0, 0.9, in.ext.z));
  }
  return s;
}
`;
WGSL["veg_leaf"] =
  `// Vegetación — capa de hojas individuales (solo de cerca): un quad por hoja; contorno y nervaduras calculados en el shader
// a partir de (u a lo largo de la hoja, v transversal), manteniendo el borde nítido a cualquier ampliación (sin textura borrosa).
// Con la distancia cada hoja se repliega hacia su peciolo y se desvanece sin saltos bruscos.
#include veg_common
struct VIn { @location(0) pos: vec3f, @location(1) off: vec4f, @location(2) nrm: vec4f, @location(3) uvx: vec4u, @location(4) col: vec4f, @location(5) i0: vec4f, @location(6) i1: vec4f }
fn vert(in: VIn) -> VSOut {
  var o: VSOut;
  let base = in.i0.xyz; let s = in.i0.w; let c = in.i1.x; let sn = in.i1.y;
  let zoom = vegZoom();
  let lb = (in.pos - in.off.xyz * 0.6) * s;                                   // base de la hoja (espacio del árbol)
  let relb = vec3f(lb.x * c - lb.z * sn, lb.y, lb.x * sn + lb.z * c);
  let dl = distance(base + relb, F.camPos.xyz) * zoom;
  // cada hoja se desvanece a una distancia individual (fase alta = mayor cercanía): copa gradual de 23 a 61 m
  let rk = mix(1.6, 0.6, f32(in.uvx.z) / 255.0);
  let k = 1.0 - smoothstep(VEG_L0 * rk, VEG_L1 * rk, dl);
  let lp = (in.pos - in.off.xyz * (0.6 * (1.0 - k))) * s;
  let rel = vec3f(lp.x * c - lp.z * sn, lp.y, lp.x * sn + lp.z * c);
  let ln = in.nrm.xyz; o.nrm = vec3f(ln.x * c - ln.z * sn, ln.y, ln.x * sn + ln.z * c);
  let fl = in.nrm.w; let ph = f32(in.uvx.z) / 255.0; let t = F.wind.w;
  var wp = base + rel + vegWind(base, rel, in.off.w, fl, ph, t);
  var pp = base + rel + vegWind(base, rel, in.off.w, fl, ph, t - F.misc.x);
  if (k <= 0.0) { wp = base; pp = base; }
  o.wpos = wp; o.pwpos = pp;
  o.uv = vec2f(f32(in.uvx.x) / 255.0, f32(in.uvx.y) / 127.5 - 1.0);
  o.mat = 2u | (u32(in.col.a * 255.0 + 0.5) << 8u);
  o.col = vec4f(in.col.rgb * 2.0 * vegTintA(in.i1.z, in.i1.w), f32(in.uvx.w) / 255.0);
  o.ext = vec4f(k, in.i1.z, rel.y, dl);
  return o;
}
// semianchura de la hoja en u (0 = base, 1 = punta), normalizada: > |v| = interior
fn leafHalf(u: f32, t: u32) -> f32 {
  let uu = clamp(u, 0.0, 1.0);
  if (t == 1u) { return pow(sin(3.14159 * pow(uu, 0.6)), 0.6); }       // ovalada redondeada
  if (t == 2u) { return pow(sin(3.14159 * pow(uu, 0.8)), 0.85); }      // lanceolada
  return pow(sin(3.14159 * pow(uu, 0.68)), 0.75);                      // elíptica de punta aguda
}
fn surfAlpha(in: V2F) -> f32 { return select(0.0, 1.0, leafHalf(in.uv.x, (in.mat >> 8u) & 255u) > abs(in.uv.y)); }
fn surf(in: V2F, ff: bool) -> Surface {
  let u = in.uv.x; let v = in.uv.y; let ty = (in.mat >> 8u) & 255u;
  let w = leafHalf(u, ty);
  // borde analítico con ~1 píxel de transición estocástica (el TAA resuelve un borde suave)
  let ed = (w - abs(v)) / max(fwidth(v) + fwidth(w), 1e-4);
  if (ed + 0.5 <= vegNoise(in.pos.xy + 7.0)) { discard; }
  // follaje muy cerca de la lente desaparece gradualmente
  let dcam = distance(in.wpos, F.camPos.xyz);
  if (dcam < 3.2 && vegNoise(in.pos.xy) >= sat((dcam - 1.0) / 2.2)) { discard; }
  var s = surfDefault(normalize(in.nrm));
  // envés de la hoja: orientado hacia la cámara; la luz posterior incide únicamente como dispersión subsuperficial
  let Vd = normalize(F.camPos.xyz - in.wpos); let nvd = dot(s.normal, Vd);
  if (nvd < 0.0) { s.normal = normalize(s.normal - Vd * (nvd * 1.7)); }
  let ao = in.col.a; let near = sat(1.0 - in.ext.w / 16.0);
  // nervadura central clara + nervaduras laterales en espina (se atenúan con la distancia para evitar centelleo)
  let mid = (1.0 - smoothstep(0.035, 0.08 + fwidth(v) * 1.5, abs(v))) * 0.55;
  let vp = abs(fract(u * 7.0 - abs(v) * 1.7) - 0.5);
  let veins = (1.0 - smoothstep(0.04, 0.1 + fwidth(u) * 9.0, vp)) * 0.22 * near * smoothstep(0.06, 0.2, abs(v));
  // verde más oscuro junto a la nervadura y la base, puntas y bordes ligeramente más claros
  var alb = vec3f(0.062, 0.076, 0.029) * in.col.rgb * (0.78 + 0.34 * u) * (0.9 + 0.16 * sat(abs(v) / max(w, 0.05)));
  alb = mix(alb, alb * vec3f(1.55, 1.5, 1.25) + 0.004, max(mid, veins));
  // hojas con cutícula brillante y mayoría mate; translucidez en hojas periféricas
  s.rough = mix(0.92, 0.66, step(0.78, fract(in.col.a * 37.3 + in.ext.y * 11.1))); s.ao = max(ao, 0.5);
  s.sss = (0.3 + 0.12 * sat(-nvd * 2.0)) * (0.12 + 0.88 * ao * ao);
  let back = smoothstep(0.15, 0.8, dot(-Vd, F.sunDir.xyz)) * ao * ao;   // contraluz: hoja atravesada por el sol, verde amarillenta
  alb = mix(alb, alb * vec3f(1.16, 1.12, 0.78), back * 0.6);
  s.emissive = 0.05 * smoothstep(0.35, 0.9, dot(-Vd, F.sunDir.xyz)) * ao * ao * ao * smoothstep(1.5, 5.0, in.ext.z);   // luz transmitida (ver veg_tree)
  if (!ff) { alb = alb * vec3f(1.06, 1.08, 0.95) + 0.002; s.rough = 0.92; }   // envés: ligeramente más claro y difuso
  s.albedo = alb * (0.7 + 0.3 * ao);
  return s;
}
`;
WGSL["veg_imp"] =
  `// Vegetación — impostores: una tarjeta por árbol, orientada hacia la cámara (o hacia el sol en los pases de sombra),
// con atlas de 8 azimuts por arquetipo (albedo+alfa y normal+máscara de hoja), iluminado en el G-buffer.
#include veg_common
struct VIn { @builtin(vertex_index) vi: u32, @location(5) i0: vec4f, @location(6) i1: vec4f }
struct ImpU { a: array<vec4f, 12> }   // por arquetipo: (semianchura, altura, _, _)
@group(3) @binding(0) var tImpA: texture_2d_array<f32>;
@group(3) @binding(1) var tImpN: texture_2d_array<f32>;
@group(3) @binding(2) var sImp: sampler;
@group(3) @binding(3) var<uniform> IU: ImpU;
fn vert(in: VIn) -> VSOut {
  var o: VSOut;
  let base = in.i0.xyz; let s = in.i0.w; let c = in.i1.x; let sn = in.i1.y; let arch = in.i1.w;
  let ai = u32(arch); let dim = IU.a[min(ai, 11u)];
  let slot = P.camPos.w;
  let d = distance(base.xz, F.camPos.xz) * vegZoom();   // distancia efectiva (con el zoom de la lente)
  var fade = vegFade(d, in.i1.z, VEG_D0, VEG_D1);
  var kill = arch >= VEG_NT;
#ifdef PASS_GBUF
  var h = P.camPos.xz - base.xz;
  if (fade <= 0.0) { kill = true; }
#endif
#ifdef PASS_SHADOW
  var h = F.sunDir.xz;
  if (vegShadowMesh(base, fade)) { kill = true; }
  if (vegShadowCull(base, dim.y * s)) { kill = true; }
  fade = 1.0;
#endif
#ifdef PASS_CUBE
  var h = P.camPos.xz - base.xz;
  fade = 1.0;
  if (distance(base.xz, P.camPos.xz) > 700.0) { kill = true; }
#endif
  h = normalize(h);
  let right = vec3f(h.y, 0.0, -h.x);
  let cx = f32(in.vi & 1u) * 2.0 - 1.0; let cy = f32(in.vi >> 1u);
  var wp = base + right * (cx * dim.x * s) + vec3f(0.0, cy * dim.y * s, 0.0);
#ifdef PASS_SHADOW
  wp -= vec3f(F.sunDir.x, 0.0, F.sunDir.z) * (dim.x * s * 0.55);   // sesgo solar: evita auto-sombra excesiva en la copa
#endif
  if (kill) { wp = base; }
  // fotograma del atlas: ángulo de la dirección cámara→árbol en el espacio local del árbol
  let hl = vec2f(h.x * c + h.y * sn, -h.x * sn + h.y * c);
  let f = fract(atan2(hl.y, hl.x) / 6.2831853 + 1.0) * 8.0;
  o.wpos = wp; o.pwpos = wp;
  o.nrm = vec3f(c, sn, fract(f));
  o.uv = vec2f(cx * 0.5 + 0.5, 1.0 - cy);
  o.mat = ai | (u32(floor(f)) << 8u);
  o.col = vec4f(vegTintA(in.i1.z, arch), 1.0);
  o.ext = vec4f(fade, d, 0.0, 0.0);
  return o;
}
fn impLayers(in: V2F) -> vec2i {
  let f0 = (in.mat >> 8u) & 255u; let b = (in.mat & 255u) * 8u;
  return vec2i(i32(b + f0), i32(b + ((f0 + 1u) & 7u)));
}
fn surfAlpha(in: V2F) -> f32 {
  let L = impLayers(in);
  // sombra de copa con silueta foliar: canal alfa perforado por ruido celular (claros de luz interfoliares)
  // en lugar de la silueta maciza de la tarjeta. Una única muestra con muestreador simple (este pase tiene mucha sobreposición).
  let a = textureSampleBias(tImpA, sImp, in.uv, select(L.x, L.y, in.nrm.z > 0.5), 0.3).a + 0.06;
  let n = textureSampleLevel(tNoise, sImp, in.uv * 6.0 + f32(L.x) * 0.37, 0.0).b;
  return a * (0.52 + 0.6 * smoothstep(0.3, 0.62, n));
}
fn surf(in: V2F, ff: bool) -> Surface {
  let nz = 1.0 - vegNoise(in.pos.xy);   // complementario al de la malla: en el cambio de LOD cada píxel pertenece a uno u otro
  // mezcla los dos azimuts vecinos del atlas (la silueta se transforma gradualmente)
  let L = impLayers(in); let t = smoothstep(0.15, 0.85, in.nrm.z);
  let a = mix(textureSample(tImpA, sImp, in.uv, L.x), textureSample(tImpA, sImp, in.uv, L.y), t);
  // grado de ampliación del atlas en pantalla (teleobjetivo): 0 = 1 texel por píxel o menos, 1 = muy ampliado
  let tpp = max(fwidth(in.uv.x), fwidth(in.uv.y)) * 512.0; let mag = sat(1.0 - tpp);
  // ampliado, el atlas borroso se vuelve mancha: rompe la silueta y el tono con ruido a escala de hoja
  let dn = textureSample(tNoise, sLin, in.uv * 7.0 + f32(L.x) * 0.37);
  let dn2 = textureSample(tNoise, sLin, in.uv * 19.0 + f32(L.x) * 0.11);
  // a gran distancia los mipmaps estilizan la copa: compensación de umbral alfa
  let thr = 0.5 - 0.22 * smoothstep(120.0, 600.0, in.ext.y);
  let aa = a.a + (dn.r * 0.6 + dn2.g * 0.4 - 0.5) * 0.5 * mag * smoothstep(0.05, 0.4, a.a) * (1.0 - smoothstep(0.75, 1.0, a.a));
  if (vegCover(aa, thr) * in.ext.x <= nz) { discard; }
  let nt = mix(textureSample(tImpN, sImp, in.uv, L.x), textureSample(tImpN, sImp, in.uv, L.y), t);
  var nl = nt.xyz * 2.0 - 1.0; let c = in.nrm.x; let sn = in.nrm.y;
  nl += vec3f(dn.g - 0.5, dn2.r - 0.5, dn.b - 0.5) * (0.2 + 0.3 * mag) * nt.a;
  // normales suavizadas a distancia (tratamiento de copa como volumen continuo)
  let far = smoothstep(90.0, 450.0, in.ext.y);
  nl = normalize(mix(nl, vec3f(nl.x * 0.5, abs(nl.y) * 0.5 + 0.6, nl.z * 0.5), far * 0.7));
  var s = surfDefault(normalize(vec3f(nl.x * c - nl.z * sn, nl.y, nl.x * sn + nl.z * c)));
  // inversión de normal en envés foliar contra observador para coherencia en iluminación
  let Vd = normalize(F.camPos.xyz - in.wpos); let nvd = dot(s.normal, Vd);
  if (nvd < 0.0) { s.normal = normalize(s.normal - Vd * (nvd * 1.7)); }
  // mismo tono que la malla (ver veg_tree.wgsl), con variación de masa clara/oscura a escala de mata
  // 0,69 ≈ modulación media de follaje en malla (ruido celular × núcleo sombrío) para paridad de tono
  var lc = a.rgb * mix(vec3f(0.8), in.col.rgb * vec3f(0.57, 0.64, 0.33) * 0.74, nt.a);
  // matas claras y oscuras (misma idea que la malla), que se atenúan a lo lejos
  let tuft = (0.66 + 0.68 * smoothstep(0.25, 0.8, dn.b)) * (0.8 + 0.4 * dn2.r);
  s.albedo = lc * mix(1.0, tuft, nt.a * (1.0 - 0.6 * far)) * mix(1.0, 0.85, far * nt.a);
  // translucidez más fuerte en el borde de la silueta (cobertura difusa baja), menor a lo lejos; follaje mate
  let ab = textureSampleBias(tImpA, sImp, in.uv, L.x, 3.0).a;
  let edge = 1.0 - smoothstep(0.5, 0.92, ab);
  s.sss = 0.24 * nt.a * mix(0.3, 1.0, edge) * mix(1.0, 0.4, far);
  let back = smoothstep(0.15, 0.8, dot(-Vd, F.sunDir.xyz)) * edge * nt.a * (1.0 - 0.6 * far);
  s.albedo = mix(s.albedo, s.albedo * vec3f(1.28, 1.22, 0.66), back * 0.7);
  s.emissive = 0.04 * back;   // dispersión subsuperficial en contorno de copa
  s.rough = mix(0.9, 0.95, nt.a) + 0.04 * far; s.ao = mix(1.0, 0.8, far * (1.0 - edge));
  return s;
}
`;
