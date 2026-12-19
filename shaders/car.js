if (typeof WGSL !== "undefined") {
  WGSL["mat_car_default"] =
    `// Material PBR universal de alta fidelidad para carrocerías, carbono, llantas, frenos y ópticas
#include mesh_vert
@group(3) @binding(0) var tAtlas: texture_2d<f32>;

fn surf(in: V2F, ff: bool) -> Surface {
  var s = surfDefault(normalize(in.nrm));
  if (!ff) { s.normal = -s.normal; }

  let id = matId(in.mat);
  let rghIn = matA(in.mat);
  let metIn = matB(in.mat);
  let coatIn = matC(in.mat);
  let hasPbr = (rghIn + metIn + coatIn) > 0.005;
  let p = in.ext.xyz;
  let uv = in.uv;
  let tx = textureSample(tAtlas, sLin, uv);
  let hasTex = textureDimensions(tAtlas).x > 4u;
  let baseCol = select(in.col.rgb, tx.rgb * in.col.rgb, hasTex);

  if (id == 10u) {
    // Espejo retrovisor físico
    s.normal = normalize(s.normal + vec3f(0.0, -0.10, 0.0));
    s.albedo = vec3f(0.84, 0.87, 0.90);
    s.rough = 0.035;
    s.metal = 0.97;
  } else if (id == 8u || id == 16u || id == 43u) {
    // Pintura multicapa metálica con barniz Clearcoat + librea GT3 procedural en coches sin atlas
    let flake = textureSample(tNoise, sLin, p.xz * 42.0 + p.xy * 31.0).rgb - 0.5;
    s.normal = normalize(s.normal + flake * 0.0025);
    var paintCol = baseCol;
    if (!hasTex) {
      let isLight = lum(baseCol) > 0.36;
      let stripeCol = select(vec3f(0.92, 0.93, 0.95), vec3f(0.08, 0.09, 0.11), isLight);
      let accentCol = vec3f(0.84, 0.10, 0.08);
      // Franja central deportiva GT3 sobre capó, techo y zaga + doble filete lateral
      let topMask = smoothstep(0.25, 0.55, s.normal.y);
      let centerStripe = (1.0 - smoothstep(0.17, 0.19, abs(p.z))) * topMask;
      let pinStripe = (smoothstep(0.22, 0.23, abs(p.z)) * (1.0 - smoothstep(0.255, 0.265, abs(p.z)))) * topMask;
      paintCol = mix(paintCol, stripeCol, centerStripe * 0.88);
      paintCol = mix(paintCol, accentCol, pinStripe * 0.92);
      // Faldón inferior deportivo oscuro + línea de acento en ambos costados
      let sideMask = smoothstep(0.35, 0.70, abs(s.normal.z));
      let skirt = (1.0 - smoothstep(0.29, 0.31, p.y)) * sideMask;
      let sideLine = smoothstep(0.31, 0.32, p.y) * (1.0 - smoothstep(0.345, 0.355, p.y)) * sideMask;
      paintCol = mix(paintCol, vec3f(0.04, 0.045, 0.055), skirt * 0.92);
      paintCol = mix(paintCol, accentCol, sideLine * 0.90);
      // Porta-dorsal FIA GT3 en ambas puertas (rectángulo blanco con cabecera roja)
      let inPlateX = smoothstep(0.36, 0.34, abs(p.x - 0.05));
      let inPlateY = smoothstep(0.43, 0.45, p.y) * smoothstep(0.77, 0.75, p.y);
      let plate = inPlateX * inPlateY * sideMask;
      let plateHeader = smoothstep(0.67, 0.69, p.y) * plate;
      let plateInner = smoothstep(0.33, 0.31, abs(p.x - 0.05)) * smoothstep(0.46, 0.48, p.y) * smoothstep(0.74, 0.72, p.y) * sideMask;
      paintCol = mix(paintCol, vec3f(0.07, 0.08, 0.10), plate * 0.95);
      paintCol = mix(paintCol, vec3f(0.93, 0.94, 0.95), plateInner * 0.96);
      paintCol = mix(paintCol, accentCol, plateHeader * plateInner * 0.96);
    }
    s.albedo = paintCol;
    s.metal = select(0.22, max(0.12, metIn), hasPbr);
    s.rough = select(0.12, clamp(rghIn, 0.05, 0.18), hasPbr);
    s.coat = select(0.95, max(0.85, coatIn), hasPbr);
    s.ao = smoothstep(-0.02, 0.36, p.y) * 0.32 + 0.68;
  } else if (id == 4u) {
    // Neumático slick / semi-slick de competición (respeta textura de flanco Pirelli/Michelin)
    let tread = textureSample(tNoise, sLin, uv * 18.0).r;
    s.albedo = select(in.col.rgb * (0.85 + 0.30 * tread), baseCol, hasTex);
    s.metal = 0.02;
    s.rough = select(0.74, max(0.45, rghIn), hasPbr);
    s.ao = 0.88;
  } else if (id == 2u) {
    // Llantas forjadas center-lock
    s.albedo = select(select(vec3f(0.16, 0.17, 0.19), in.col.rgb, hasPbr), baseCol, hasTex);
    s.metal = select(0.86, metIn, hasPbr);
    s.rough = select(0.23, max(0.08, rghIn), hasPbr);
    s.coat = select(0.45, coatIn, hasPbr);
  } else if (id == 0u) {
    // Discos de freno ventilados y perforados PCCB + incandescencia térmica (O.p0.y = brakeGlow 0..1)
    let rad = length(p.xy);
    let groove = 0.88 + 0.12 * sin(rad * 260.0);
    let glow = sat(O.p0.y);
    let nightK = step(0.5, F.sunDir.w);
    let baseDisc = select(select(vec3f(0.28, 0.29, 0.31), in.col.rgb, hasPbr), baseCol, hasTex) * groove;
    let hotCol = mix(vec3f(0.95, 0.14, 0.01), vec3f(1.0, 0.56, 0.08), glow);
    s.albedo = mix(baseDisc, hotCol, glow * 0.88);
    s.metal = mix(0.84, 0.20, glow);
    s.rough = mix(0.26, 0.42, glow);
    s.emissive = glow * glow * mix(1.6, 3.2, nightK);
  } else if (id == 1u) {
    // Pinzas de freno Porsche PCCB / competición
    s.albedo = select(select(vec3f(0.85, 0.58, 0.02), in.col.rgb, hasPbr), baseCol, hasTex);
    s.metal = 0.42;
    s.rough = 0.20;
    s.coat = 0.86;
  } else if (id == 9u || id == 25u) {
    // Fibra de carbono tejida (twill 2x2) con laca brillante
    let cw = fract((p.x + p.z) * 95.0);
    let weave = mix(0.78, 1.22, smoothstep(0.25, 0.75, abs(cw - 0.5) * 2.0));
    s.albedo = select(select(vec3f(0.032, 0.034, 0.039), in.col.rgb, hasPbr) * weave, baseCol, hasTex);
    s.metal = 0.14;
    s.rough = select(0.30, max(0.10, rghIn), hasPbr);
    s.coat = select(0.70, coatIn, hasPbr);
  } else if (id == 47u) {
    // Ópticas frontales LED Matrix / DRL (potenciadas de noche con bloom HDR)
    let nightK = step(0.5, F.sunDir.w);
    s.albedo = select(vec3f(0.95, 0.97, 1.0), baseCol, hasTex);
    s.emissive = mix(0.75, 2.4, nightK);
  } else if (id == 48u) {
    // Pilotos traseros LED + luz de freno reactiva (O.p0.x = freno activo)
    let brk = sat(O.p0.x);
    let nightK = step(0.5, F.sunDir.w);
    let tailCol = select(vec3f(0.72, 0.02, 0.02), baseCol, hasTex);
    s.albedo = mix(tailCol, vec3f(1.0, 0.06, 0.04), brk);
    s.emissive = mix(mix(0.38, 0.9, nightK), mix(1.0, 2.2, nightK), brk);
    s.coat = 0.80;
  } else if (id == 5u || id == 6u) {
    // Titanio de escapes / cromo y metales mecanizados
    s.albedo = select(select(vec3f(0.62, 0.56, 0.44), in.col.rgb, hasPbr), baseCol, hasTex);
    s.metal = select(0.90, metIn, hasPbr);
    s.rough = select(0.18, max(0.06, rghIn), hasPbr);
  } else if (id == 14u) {
    // Cinturones de competición y costuras interiores
    s.albedo = baseCol;
    s.metal = 0.04;
    s.rough = 0.62;
  } else {
    // Alcántara, cuero, salpicadero, rejillas y plásticos técnicos
    s.albedo = select(select(vec3f(0.036, 0.037, 0.042), in.col.rgb, hasPbr), baseCol, hasTex);
    s.metal = select(0.08, metIn, hasPbr);
    s.rough = select(0.55, max(0.15, rghIn), hasPbr);
    s.ao = smoothstep(-0.05, 0.40, p.y) * 0.25 + 0.75;
  }

  let ghostK = sat(O.p0.w);
  if (ghostK > 0.01) {
#ifdef PASS_GBUF
    if (ghostK > 0.98 || ign(in.pos.xy, F.misc.y) < ghostK) { discard; }
#else
    discard;
#endif
    s.albedo = mix(s.albedo, vec3f(0.30, 0.86, 1.0), 0.48);
    s.emissive = max(s.emissive, 0.18);
    s.metal = mix(s.metal, 0.15, 0.5);
    s.rough = mix(s.rough, 0.25, 0.5);
  }

  return s;
}
`;
}
