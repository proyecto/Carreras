"use strict";
/**
 * engine/car/car-screens-3d.js - Pantallas 3D del cockpit renderizadas en WebGPU con Z-buffer real.
 *
 * Responsabilidad Única (SRP):
 * - Registrar el shader WGSL["mat_car_screen_3d"] para proyectar los canvas 2D (#hdash y #hm)
 *   sobre mallas 3D en el espacio del chasis (CAR.slotBody) con test de profundidad real,
 *   garantizando que el volante 3D ocluya siempre a las pantallas al girar.
 */

if (typeof WGSL !== "undefined") {
  WGSL["mat_car_screen_3d"] = `
#include mesh_vert
@group(3) @binding(0) var tScreen: texture_2d<f32>;

fn surf(in: V2F, ff: bool) -> Surface {
  var n = normalize(in.nrm);
  if (!ff) { n = -n; }
  var s = surfDefault(n);
  let tex = textureSample(tScreen, sLin, in.uv);
  s.albedo = tex.rgb;
  s.rough = 0.14;
  s.metal = 0.02;
  s.emissive = 0.18;
  return s;
}
`;

  // Modo cámara retrovisora trasera CAS-M3 proyectado directamente desde V.mirrorHdr (0 copias CPU)
  WGSL["mat_car_screen_mirror"] = `
#include mesh_vert
@group(3) @binding(0) var tMirror: texture_2d<f32>;

fn surf(in: V2F, ff: bool) -> Surface {
  var n = normalize(in.nrm);
  if (!ff) { n = -n; }
  var s = surfDefault(n);
  let muv = vec2f(1.0 - in.uv.x, in.uv.y);
  let hdr = textureSample(tMirror, sLin, muv).rgb;
  let nightK = step(0.5, F.sunDir.w);
  let expVal = mix(0.62, 1.35, nightK);
  let mapped = hdr * expVal / (vec3f(1.0) + hdr * expVal);
  // Borde sutil verde/cian CAS-M3 en el perímetro de la pantalla
  let bx = min(in.uv.x, 1.0 - in.uv.x);
  let by = min(in.uv.y, 1.0 - in.uv.y);
  let border = 1.0 - smoothstep(0.015, 0.032, min(bx, by));
  s.albedo = mix(pow(max(mapped, vec3f(0.0)), vec3f(1.0 / 2.2)), vec3f(0.10, 0.85, 0.55), border * 0.45);
  s.rough = 0.12;
  s.metal = 0.02;
  s.emissive = 0.30;
  return s;
}
`;
}

/**
 * Alterna el modo de la pantalla central 3D del cockpit entre mapa de circuito ("map") y cámara trasera CAS-M3 ("rear").
 * @returns {string} Nuevo modo activo ("map" | "rear").
 */
function toggleCockpitCenterScreenMode() {
  if (typeof GAME === "undefined") return "map";
  GAME.centerScreenMode = GAME.centerScreenMode === "rear" ? "map" : "rear";
  if (typeof hudMsg === "function") {
    hudMsg(
      GAME.centerScreenMode === "rear"
        ? "📹 Pantalla central: Cámara trasera CAS-M3"
        : "🗺️ Pantalla central: Mapa de circuito y rivales",
      2.2,
    );
  }
  return GAME.centerScreenMode;
}

/**
 * Construye una malla rectangular 3D orientada hacia el piloto (-X) para una pantalla del cockpit.
 * @param {number} x Posición X en espacio local del coche.
 * @param {number} y0 Borde inferior Y.
 * @param {number} y1 Borde superior Y.
 * @param {number} z0 Borde izquierdo Z.
 * @param {number} z1 Borde derecho Z.
 * @param {number} [tilt=0.12] Inclinación hacia arriba en radianes.
 * @returns {any} Malla GPU subida vía MeshBuilder.upload().
 */
function _buildScreenQuad3D(x, y0, y1, z0, z1, tilt = 0.12) {
  const mb = new MeshBuilder(16);
  const ym = (y0 + y1) * 0.5;
  const hh = (y1 - y0) * 0.5;
  const st = Math.sin(tilt);
  const ct = Math.cos(tilt);
  // Coincide con rot_xyz(..., rz=+tilt) del bisel 3D: el borde superior se inclina hacia -X (hacia el piloto)
  const xTop = x - hh * st;
  const xBot = x + hh * st;
  const yTop = ym + hh * ct;
  const yBot = ym - hh * ct;
  mb.mat(0).color(1, 1, 1, 1);
  // UV: (0,0) arriba-izquierda (z0, yTop), (1,1) abajo-derecha (z1, yBot), normal mirando a -X/-Y
  const i0 = mb.v(xTop, yTop, z0, -ct, -st, 0, 0, 0);
  const i1 = mb.v(xTop, yTop, z1, -ct, -st, 0, 1, 0);
  const i2 = mb.v(xBot, yBot, z1, -ct, -st, 0, 1, 1);
  const i3 = mb.v(xBot, yBot, z0, -ct, -st, 0, 0, 1);
  mb.tri(i0, i1, i2);
  mb.tri(i0, i2, i3);
  return mb.upload();
}

/**
 * Inicializa las pantallas 3D WebGPU (dash3d y centerScreen3d con render3d: true) de un vehículo.
 * @param {any} CAR Objeto del vehículo recién construido.
 * @returns {void}
 */
function buildCarCockpitScreens3D(CAR) {
  if (
    !CAR ||
    typeof G === "undefined" ||
    !G ||
    !G.dev ||
    typeof R === "undefined" ||
    !R ||
    typeof mkFamily !== "function" ||
    typeof MeshSet === "undefined" ||
    typeof MeshBuilder === "undefined" ||
    typeof WGSL === "undefined" ||
    !WGSL["mat_car_screen_3d"]
  ) {
    return;
  }

  const hasDash3D = !!(CAR.dash3d && CAR.dash3d.render3d);
  const hasCenter3D = !!(CAR.centerScreen3d && CAR.centerScreen3d.render3d);
  if (!hasDash3D && !hasCenter3D) return;

  const fam =
    R.families.car_screen_3d ||
    mkFamily("car_screen_3d", {
      src: "mat_car_screen_3d",
      cull: "none",
      noShadow: true,
      noCube: true,
    });

  const screens = [];
  const makeTex = (w, h) =>
    G.dev.createTexture({
      size: [w, h, 1],
      format: "rgba8unorm-srgb",
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.RENDER_ATTACHMENT,
    });

  if (hasDash3D) {
    const d3 = CAR.dash3d;
    const hw = (d3.w || 0.148) * 0.5;
    const hh = (d3.h || 0.080) * 0.5;
    const set = new MeshSet(fam);
    set.add(_buildScreenQuad3D(d3.x, d3.y - hh, d3.y + hh, d3.z - hw, d3.z + hw, d3.tilt ?? 0.12), CAR.slotBody, 1);
    screens.push({ kind: "dash", set, tex: null, bg: null, w: 0, h: 0 });
  }

  const famMirror =
    WGSL["mat_car_screen_mirror"] &&
    (R.families.car_screen_mirror ||
      mkFamily("car_screen_mirror", {
        src: "mat_car_screen_mirror",
        cull: "none",
        noShadow: true,
        noCube: true,
      }));

  if (hasCenter3D) {
    const cs = CAR.centerScreen3d;
    const set = new MeshSet(fam);
    const quad = _buildScreenQuad3D(cs.x, cs.y0, cs.y1, cs.z0, cs.z1, cs.tilt ?? 0.12);
    set.add(quad, CAR.slotBody, 1);
    const mirrorSet = famMirror ? new MeshSet(famMirror) : null;
    if (mirrorSet) mirrorSet.add(quad, CAR.slotBody, 1);
    screens.push({ kind: "center", set, mirrorSet, mirrorBg: null, tex: null, bg: null, w: 0, h: 0 });
  }

  CAR._screens3D = screens;
  CAR._makeScreenTex = makeTex;

  R.drawables.push({
    draw(pass, ctx) {
      if (ctx.kind !== KIND.GBUF || ctx.isMirror || !fam.bgl3) return;
      if (typeof GS === "undefined" || GS.cam !== 3) return;
      const rearMode = typeof GAME !== "undefined" && GAME.centerScreenMode === "rear";
      for (let i = 0; i < screens.length; i++) {
        const sc = screens[i];
        if (
          sc.kind === "center" &&
          rearMode &&
          sc.mirrorSet &&
          famMirror &&
          famMirror.bgl3 &&
          typeof V !== "undefined" &&
          V &&
          V.mirrorHdr
        ) {
          if (!sc.mirrorBg || sc._mirrorView !== V.mirrorHdr) {
            sc._mirrorView = V.mirrorHdr;
            sc.mirrorBg = G.dev.createBindGroup({
              layout: famMirror.bgl3,
              entries: [{ binding: 0, resource: V.mirrorHdr }],
            });
          }
          pass.setBindGroup(3, sc.mirrorBg);
          sc.mirrorSet.draw(pass, ctx);
          continue;
        }
        if (!sc.tex) continue;
        if (!sc.bg) {
          sc.bg = G.dev.createBindGroup({
            layout: fam.bgl3,
            entries: [{ binding: 0, resource: sc.tex.createView() }],
          });
        }
        pass.setBindGroup(3, sc.bg);
        sc.set.draw(pass, ctx);
      }
    },
  });
}

/**
 * Sube el contenido actualizado de los canvas 2D (#hdash / #hm) a las texturas 3D del cockpit.
 * @param {any} CAR Vehículo activo.
 * @param {HTMLCanvasElement | null} dashCanvas Canvas 2D del display principal (#hdash).
 * @param {HTMLCanvasElement | null} centerCanvas Canvas 2D de circuito/rivales (#hm).
 * @returns {void}
 */
function uploadCarCockpitScreens3D(CAR, dashCanvas, centerCanvas) {
  if (!CAR || !Array.isArray(CAR._screens3D) || typeof G === "undefined" || !G || !G.dev) return;
  for (let i = 0; i < CAR._screens3D.length; i++) {
    const sc = CAR._screens3D[i];
    const src = sc.kind === "dash" ? dashCanvas : centerCanvas;
    if (!src || !src.width || !src.height) continue;
    if (!sc.tex || sc.w !== src.width || sc.h !== src.height) {
      sc.tex = CAR._makeScreenTex(src.width, src.height);
      sc.bg = null;
      sc.w = src.width;
      sc.h = src.height;
    }
    try {
      G.dev.queue.copyExternalImageToTexture(
        { source: src },
        { texture: sc.tex },
        [src.width, src.height],
      );
    } catch {
      // Ignorar si el canvas aún no está listo
    }
  }
}
