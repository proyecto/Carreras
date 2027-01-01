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
    // Tinte dinámico de librea (O.p1.rgb = color objetivo, O.p1.w = intensidad 0..1)
    let livK = sat(O.p1.w);
    if (livK > 0.01) {
      let baseLum = max(0.12, lum(paintCol));
      let tinted = O.p1.rgb * mix(1.0, clamp(baseLum * 1.65, 0.35, 1.35), select(0.25, 0.78, hasTex));
      paintCol = mix(paintCol, tinted, livK);
    }
    // Suciedad progresiva de carrera (bajos y morro) + brillo húmedo en lluvia
    let dirtK = sat(F.car.w);
    let wetCar = sat(F.car2.z);
    if (dirtK > 0.02 || wetCar > 0.05) {
      let dn = textureSample(tNoise, sLin, p.xz * 2.8 + p.xy * 2.1).r;
      let lowMask = (1.0 - smoothstep(0.18, 0.56, p.y)) + smoothstep(1.35, 2.05, p.x) * 0.45;
      let splat = sat(lowMask * (0.45 + 0.75 * dn) * (dirtK * 0.78 + wetCar * 0.25));
      paintCol = mix(paintCol, vec3f(0.11, 0.095, 0.075), splat * 0.62);
    }
    s.albedo = paintCol;
    s.metal = select(0.22, max(0.12, metIn), hasPbr) * (1.0 - dirtK * 0.25);
    s.rough = clamp(select(0.12, clamp(rghIn, 0.05, 0.18), hasPbr) + dirtK * 0.22 - wetCar * 0.05, 0.04, 0.65);
    s.coat = select(0.95, max(0.85, coatIn), hasPbr) * (1.0 - dirtK * 0.35);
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
    s.emissive = glow * glow * mix(2.2, 4.2, nightK);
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
    // Ópticas frontales LED Matrix / DRL (potenciadas de noche, atardecer y lluvia con bloom HDR)
    let nightK = step(0.5, F.sunDir.w);
    let wetK = sat(F.car2.z);
    let duskK = smoothstep(0.28, 0.08, F.sunDir.y);
    let hlBoost = max(nightK, max(wetK * 0.85, duskK * 0.65));
    s.albedo = select(vec3f(0.95, 0.98, 1.0), baseCol, hasTex);
    s.emissive = mix(0.80, 3.2, hlBoost);
  } else if (id == 48u) {
    // Pilotos traseros LED + luz de freno reactiva (O.p0.x) + estrobo FIA de lluvia (F.car2.z)
    let brk = sat(O.p0.x);
    let nightK = step(0.5, F.sunDir.w);
    let wetK = sat(F.car2.z);
    let rainStrobe = wetK * step(0.5, fract(F.misc.x * 4.0));
    let tailCol = select(vec3f(0.72, 0.02, 0.02), baseCol, hasTex);
    s.albedo = mix(tailCol, vec3f(1.0, 0.05, 0.03), max(brk, rainStrobe * 0.85));
    let baseEm = mix(0.42, 1.05, max(nightK, wetK * 0.7));
    let brkEm = mix(1.45, 3.4, nightK);
    s.emissive = max(mix(baseEm, brkEm, brk), rainStrobe * 2.6);
    s.coat = 0.85;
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

  // Material PBR extendido para modelos Sketchfab/glTF con mapas Normal y MetallicRoughness
  WGSL["mat_car_pbr"] = `// Material PBR con Normal Map (espacio tangente vía dpdx/dpdy) y MetallicRoughness Map
#include mesh_vert
@group(3) @binding(0) var tAtlas: texture_2d<f32>;
@group(3) @binding(1) var tNormal: texture_2d<f32>;
@group(3) @binding(2) var tMR: texture_2d<f32>;

fn perturbNormalCar(N: vec3f, p: vec3f, uv: vec2f, mapN: vec3f) -> vec3f {
  let dp1 = dpdx(p);
  let dp2 = dpdy(p);
  let duv1 = dpdx(uv);
  let duv2 = dpdy(uv);
  let dp2perp = cross(dp2, N);
  let dp1perp = cross(N, dp1);
  let T = dp2perp * duv1.x + dp1perp * duv2.x;
  let B = dp2perp * duv1.y + dp1perp * duv2.y;
  let lenSq = max(dot(T, T), dot(B, B));
  if (lenSq < 1e-8) { return N; }
  let invmax = inverseSqrt(lenSq);
  return normalize(T * (mapN.x * invmax) + B * (mapN.y * invmax) + N * mapN.z);
}

fn surf(in: V2F, ff: bool) -> Surface {
  var s = surfDefault(normalize(in.nrm));
  if (!ff) { s.normal = -s.normal; }

  let id = matId(in.mat);
  let rghIn = matA(in.mat);
  let metIn = matB(in.mat);
  let coatIn = matC(in.mat);
  let hasPbr = (rghIn + metIn + coatIn) > 0.005;
  let uv = in.uv;
  let tx = textureSample(tAtlas, sLin, uv);
  let hasTex = textureDimensions(tAtlas).x > 4u;
  let baseCol = select(in.col.rgb, tx.rgb * in.col.rgb, hasTex);

  // Normal Map (espacio tangente glTF) cuando tNormal > 4px
  if (textureDimensions(tNormal).x > 4u) {
    let nTex = textureSample(tNormal, sLin, uv).xyz * 2.0 - 1.0;
    let mapN = normalize(vec3f(nTex.xy * 0.85, max(0.15, nTex.z)));
    s.normal = perturbNormalCar(s.normal, in.wpos, uv, mapN);
  }
  // MetallicRoughness Map glTF (G = roughness, B = metallic) cuando tMR > 4px
  let hasMR = textureDimensions(tMR).x > 4u;
  let mrSample = textureSample(tMR, sLin, uv);
  let texRgh = select(rghIn, mrSample.g * max(0.25, rghIn), hasMR);
  let texMet = select(metIn, mrSample.b * max(0.25, metIn), hasMR);

  if (id == 10u) {
    s.albedo = vec3f(0.84, 0.87, 0.90);
    s.rough = 0.035;
    s.metal = 0.97;
  } else if (id == 8u || id == 16u || id == 43u) {
    var paintCol = baseCol;
    let livK = sat(O.p1.w);
    if (livK > 0.01) {
      let baseLum = max(0.12, lum(paintCol));
      let tinted = O.p1.rgb * clamp(baseLum * 1.65, 0.35, 1.35);
      paintCol = mix(paintCol, tinted, livK);
    }
    let dirtK = sat(F.car.w);
    let wetCar = sat(F.car2.z);
    if (dirtK > 0.02 || wetCar > 0.05) {
      let dn = textureSample(tNoise, sLin, in.ext.xz * 2.8 + in.ext.xy * 2.1).r;
      let lowMask = (1.0 - smoothstep(0.18, 0.56, in.ext.y)) + smoothstep(1.35, 2.05, in.ext.x) * 0.45;
      let splat = sat(lowMask * (0.45 + 0.75 * dn) * (dirtK * 0.72 + wetCar * 0.22));
      paintCol = mix(paintCol, vec3f(0.11, 0.095, 0.075), splat * 0.58);
    }
    s.albedo = paintCol;
    s.metal = select(0.08, clamp(texMet * 0.45, 0.02, 0.14), hasPbr || hasMR);
    s.rough = clamp(select(0.34, clamp(max(texRgh, 0.32), 0.32, 0.58), hasPbr || hasMR) + dirtK * 0.18 - wetCar * 0.10, 0.08, 0.72);
    s.coat = max(0.08, wetCar * 0.75) * (1.0 - dirtK * 0.35);
    s.ao = smoothstep(-0.02, 0.36, in.ext.y) * 0.30 + 0.70;
  } else if (id == 4u) {
    s.albedo = baseCol;
    s.metal = 0.02;
    s.rough = clamp(select(0.72, texRgh, hasMR), 0.45, 0.92);
    s.ao = 0.88;
  } else if (id == 2u) {
    s.albedo = baseCol;
    s.metal = select(0.85, clamp(texMet, 0.35, 0.96), hasMR || hasPbr);
    s.rough = select(0.22, clamp(texRgh, 0.08, 0.45), hasMR || hasPbr);
    s.coat = 0.45;
  } else if (id == 0u) {
    let glow = sat(O.p0.y);
    let nightK = step(0.5, F.sunDir.w);
    let hotCol = mix(vec3f(0.95, 0.14, 0.01), vec3f(1.0, 0.56, 0.08), glow);
    s.albedo = mix(baseCol, hotCol, glow * 0.88);
    s.metal = mix(0.84, 0.20, glow);
    s.rough = mix(0.26, 0.42, glow);
    s.emissive = glow * glow * mix(2.2, 4.2, nightK);
  } else if (id == 9u || id == 25u) {
    s.albedo = baseCol;
    s.metal = select(0.14, clamp(texMet, 0.05, 0.45), hasMR);
    s.rough = select(0.28, clamp(texRgh, 0.12, 0.55), hasMR);
    s.coat = 0.68;
  } else if (id == 47u && in.ext.x >= -0.5) {
    let nightK = step(0.5, F.sunDir.w);
    let wetK = sat(F.car2.z);
    let duskK = smoothstep(0.28, 0.08, F.sunDir.y);
    let hlBoost = max(nightK, max(wetK * 0.85, duskK * 0.65));
    s.albedo = select(vec3f(0.95, 0.98, 1.0), baseCol, hasTex);
    s.emissive = mix(0.80, 3.2, hlBoost);
  } else if (id == 48u || (id == 47u && in.ext.x < -0.5)) {
    let brk = sat(O.p0.x);
    let nightK = step(0.5, F.sunDir.w);
    let wetK = sat(F.car2.z);
    let rainStrobe = wetK * step(0.5, fract(F.misc.x * 4.0));
    let tailCol = vec3f(0.82, 0.03, 0.02);
    s.albedo = mix(tailCol, vec3f(1.0, 0.05, 0.03), max(brk, rainStrobe * 0.85));
    let baseEm = mix(0.48, 1.10, max(nightK, wetK * 0.7));
    let brkEm = mix(1.45, 3.4, nightK);
    s.emissive = max(mix(baseEm, brkEm, brk), rainStrobe * 2.6);
    s.coat = 0.85;
  } else {
    s.albedo = baseCol;
    s.metal = select(0.08, clamp(texMet, 0.02, 0.90), hasMR || hasPbr);
    s.rough = select(0.52, clamp(texRgh, 0.14, 0.92), hasMR || hasPbr);
    s.ao = smoothstep(-0.05, 0.40, in.ext.y) * 0.25 + 0.75;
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
  }
  return s;
}
`;
}
