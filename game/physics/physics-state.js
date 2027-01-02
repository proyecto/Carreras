"use strict";
// ---- 40_vehicle.js
// Física de vehículos: modelo de 4 ruedas con transferencia de carga, elipse de rozamiento,
// tracción delantera/trasera/total, transmisión automática/secuencial, freno de mano, peralte y colisiones.
// Paso fijo a 120 Hz (1/120 s). Cero asignaciones de memoria durante simulación.
const PHYSICS_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get("__CFG_GAME_PHYSICS", "../config/game/physics.json")
    : (typeof window !== "undefined" && window.__CFG_GAME_PHYSICS) ||
      (typeof require === "function"
        ? (() => {
            try {
              return require("../../config/game/physics.json");
            } catch {
              return {};
            }
          })()
        : {});
function _phV(path, fb) {
  return typeof ConfigLoader !== "undefined"
    ? ConfigLoader.val(PHYSICS_CFG, "physics." + path, fb)
    : fb;
}
const _phC = PHYSICS_CFG.physics || {};
const PHYS_DT = 1 / _phV("hz", 120);
const K_W = 1,
  K_S = 2,
  K_A = 4,
  K_D = 8,
  K_SPACE = 16,
  K_C = 32,
  K_R = 64,
  K_V = 128,
  K_PAD = 256,
  K_PADS = 512,
  K_GEAR_UP = 1024,
  K_GEAR_DN = 2048,
  K_TC = 4096,
  K_ABS = 8192,
  K_BB_UP = 16384,
  K_BB_DN = 32768;
// Entradas analógicas del mando: VIN[0] acelerador 0..1, VIN[1] freno 0..1, VIN[2] dirección -1..1.
// Registro digital de entradas idéntico para teclado y vueltas guiadas.
const VIN = new Float64Array(3);
const VIN_RIVAL = new Float64Array(3);
const VIN_RIVAL2 = new Float64Array(3);
const VIN_RIVAL3 = new Float64Array(3);
// Parámetros físicos base cargados desde config/game/physics.json (se sobreescriben con cars/<id>.json)
const VP = Object.assign({}, _phV("defaultVehicleParams", {}));
delete VP._comment;

function createVehicleState() {
  const initFuel = _phV("initialState.fuelL", 50);
  const initFuelMax = _phV("initialState.fuelMaxL", 100);
  const ambientTyreTemp = _phV("tyres.ambientTempC", 20);
  const coldTyrePressure = _phV("tyres.coldPressureBar", 1.4);
  return {
    x: 0,
    z: 0,
    yaw: 0,
    vx: 0,
    vy: 0,
    r: 0, // Posición del CG en el plano, orientación, velocidades locales (longitudinal, lateral) y guiñada
    steer: 0,
    rpm: _phV("initialState.idleRpm", 900),
    gear: 1,
    throttle: 0,
    beached: false,
    gravelTime: 0,
    brake: 0,
    hand: 0,
    ax: 0,
    ay: 0, // Aceleraciones filtradas en chasis
    roll: 0,
    rollV: 0,
    pitch: 0,
    pitchV: 0,
    heave: 0,
    heaveV: 0,
    y: 0,
    gPitch: 0,
    gRoll: 0, // Altura e inclinación del suelo bajo el coche (filtradas)
    spin: new Float32Array(4),
    omega: new Float32Array(4),
    susp: new Float32Array(4),
    suspVel: new Float32Array(4),
    prevGPitch: 0,
    bottoming: 0,
    kerbJolt: 0,
    slip: new Float32Array(4), // Intensidad de derrape por rueda 0..1 (humo y marcas de neumático)
    wx: new Float32Array(4),
    wy: new Float32Array(4),
    wz: new Float32Array(4),
    wzone: new Uint8Array(4),
    whint: new Int32Array(4).fill(-1),
    fz: new Float32Array(4),
    hint: -1,
    s: 0,
    d: 0,
    zone: 0,
    lapS: 0,
    lastS: 0,
    laps: 0,
    curSector: 0,
    sectorStartTime: 0,
    sectorTimes: new Float64Array([-1, -1, -1]),
    sectorBest: new Float64Array([-1, -1, -1]),
    sectorStatus: new Uint8Array(3),
    maxOff: 0,
    offCount: 0,
    hits: 0,
    time: 0,
    steps: 0,
    fuel: initFuel,
    fuelMax: initFuelMax,
    fuelStart: initFuel,
    tyreCompound: _phV("initialState.tyreCompound", "medium"),
    tyreIMO: new Float32Array(12).fill(ambientTyreTemp),
    tyreMarbles: new Float32Array(4),
    pitStops: 0,
    pitTargetCompound: "medium",
    tyreStints: [],
    tyreWear: new Float32Array(4),
    tyrePressure: new Float32Array(4).fill(coldTyrePressure),
    tyreCoreTemp: new Float32Array(4).fill(ambientTyreTemp),
    tyreSurfaceTemp: new Float32Array(4).fill(ambientTyreTemp),
    flatspot: new Float32Array(4),
    slipAlphaEff: new Float32Array(4),
    steerMz: 0,
    tcLevel: 3,
    absLevel: 3,
    brakeBias: 0.62,
    brakeTemp: new Float32Array(4).fill(120),
    absActive: 0,
    wheelLocked: new Uint8Array(4),
    understeer: 0,
    trackLimitWarnings: 0,
    penaltyTime: 0,
    lapInvalid: false,
    offTrackCooldown: 0,
    trackLimitToast: "",
    trackLimitToastTimer: 0,
    activeFlag: 0,
    retired: false,
    fastRepairsLeft: 1,
    damage: {
      bodywork: 0,
      front: 0,
      rear: 0,
      cooling: 0,
      suspL: 0,
      suspR: 0,
      engine: 0,
      brakes: 0,
      gearbox: 0,
      stress: 0,
      runTime: 0,
      nextCheckS: 110,
      meatball: false,
      meatballLaps: 0,
      puncture: [0, 0, 0, 0],
      lastEvent: "",
      lastEventSeq: 0,
      zones: [0, 0, 0, 0, 0, 0],
    },
    ctl: new Float32Array(2), // Salida de audio: acelerador y freno efectivos del último paso
    // Estado anterior para interpolación de render
    px: 0,
    pz: 0,
    pyaw: 0,
    py: 0,
    proll: 0,
    ppitch: 0,
    pheave: 0,
    pgPitch: 0,
    pgRoll: 0,
    psteer: 0,
    pspin: new Float32Array(4),
    psusp: new Float32Array(4),
  };
}

const VEH = createVehicleState();
const VEH_RIVAL = createVehicleState();
const VEH_RIVAL2 = createVehicleState();
const VEH_RIVAL3 = createVehicleState();

function resetVehicleSectors(V) {
  if (!V) return;
  V.curSector = 0;
  V.sectorStartTime = 0;
  if (!V.sectorTimes || V.sectorTimes.length !== 3) {
    V.sectorTimes = new Float64Array(3);
  }
  V.sectorTimes.fill(-1);
  if (!V.sectorBest || V.sectorBest.length !== 3) {
    V.sectorBest = new Float64Array(3);
  }
  V.sectorBest.fill(-1);
  if (!V.sectorStatus || V.sectorStatus.length !== 3) {
    V.sectorStatus = new Uint8Array(3);
  }
  V.sectorStatus.fill(0);
}
const _vl = new Float64Array(4),
  _vp = new Float64Array(5);
// Posiciones locales de las ruedas (x avance, z anchura): FL, FR, RL, RR
const WLX = [VP.a, VP.a, -VP.b, -VP.b],
  WLZ = [-VP.tw / 2, VP.tw / 2, -VP.tw / 2, VP.tw / 2];

// Aplica parámetros físicos del coche activo (CARS.active.physics) + setup de garaje en VP, WLX y WLZ.
function applyCarPhysics(car) {
  if (!car || !car.physics) return;
  const defVP = _phV("defaultVehicleParams", null);
  if (defVP && typeof defVP === "object") {
    Object.assign(VP, defVP);
    delete VP._comment;
  }
  VP.clA = 0.0;
  VP.aeroSplitF = _phV("initialState.defaultAeroSplitF", 0.4);
  VP.tyreMuMult = 1.0;
  VP.tyreWearRate = 1.0;
  VP.damperStiff = 1.0;
  VP.damperDamp = 1.0;
  VP.rideHeightM = 0.0;
  VP.camberRad = _phV("initialState.defaultCamberRad", -0.035);
  VP.camberGripMult = 1.0;
  VP.fuelDensity = _phV("fuel.densityKgPerL", 0.75);
  Object.assign(VP, car.physics);
  WLX[0] = VP.a;
  WLX[1] = VP.a;
  WLX[2] = -VP.b;
  WLX[3] = -VP.b;
  WLZ[0] = -VP.tw / 2;
  WLZ[1] = VP.tw / 2;
  WLZ[2] = -VP.tw / 2;
  WLZ[3] = VP.tw / 2;
  if (typeof GarageSetup !== "undefined" && GarageSetup.applyToPhysics) {
    GarageSetup.applyToPhysics(car);
  }
}

function engineTorque(rpm, P = VP) {
  // Curva de par motor (N·m) a partir de P (o VP por defecto)
  const x = rpm / 1000;
  const t =
    P.torqueBase +
    P.torquePeak *
      Math.sin(clamp((x - P.torquePeakStart) / P.torquePeakSpan, 0, 1) * PI) -
    Math.max(0, x - P.torqueDropRpm) * P.torqueDrop;
  return Math.max(0, t);
}
// Consulta de cota de suelo sin boxing: entrada _gq[0]=x, _gq[1]=z; salida _gq[8]=altura; devuelve tipo de zona.
// wi = índice de rueda (-1 para el centro de gravedad)
const _gq = new Float64Array(12);
function groundQ(wi, veh = VEH) {
  const q = _gq,
    V = veh;
  trackLocateQ(wi >= 0 ? V.whint[wi] : V.hint, q);
  if (q[3] > 90 || q[3] < -90) trackLocateQ(-1, q);
  const i0 = q[4] | 0,
    f = q[5],
    d = q[3],
    ad = d < 0 ? -d : d,
    i1 = (i0 + 1) % TRK.N;
  if (wi >= 0) V.whint[wi] = i0;
  else {
    V.hint = i0;
    V.s = q[2];
    V.d = d;
  }
  const zone = zoneAtQ(q),
    roadEdge = TRK.roadL ? (d < 0 ? TRK.roadL[i0] : TRK.roadR[i0]) : TRK.hw,
    lim = roadEdge + APRON,
    bankLim = TRK.hw || 6.0;
  const ty =
    TRK.y[i0] +
    (TRK.y[i1] - TRK.y[i0]) * f -
    (d < -bankLim ? -bankLim : d > bankLim ? bankLim : d) *
      (TRK.bank[i0] + (TRK.bank[i1] - TRK.bank[i0]) * f);
  let y = ty;
  if (ad <= lim - 0.4) {
    if (zone === ZONE.KERB) {
      const kx = ad - roadEdge;
      if (kx > 0 && kx < KERB_W)
        y +=
          0.012 +
          0.036 *
            Math.sin(Math.min(1, kx / (KERB_W * 0.82)) * PI * 0.5) *
            (kx > KERB_W * 0.82 ? (KERB_W - kx) / (KERB_W * 0.18) : 1) +
          0.008 * Math.sin(q[2] * 5.2);
    }
    const kArr = d < 0 ? TRK.kerbL : TRK.kerbR;
    if (kArr && kArr[i0] === 3) {
      const kx = ad - roadEdge;
      if (kx >= 1.38 && kx <= 2.02 && i0 % 3 !== 2) {
        const st = (kx - 1.38) / 0.64;
        y += 0.115 * Math.sin(st * PI);
      }
    }
  } else {
    hfAtQ(q, q[4] | 0);
    let e = (ad - (lim - 0.4)) / 1.2;
    e = e < 0 ? 0 : e > 1 ? 1 : e;
    y = ty + (q[6] - ty) * e;
    if (zone === ZONE.GRAVEL) {
      y -= V.beached
        ? _phV("gravel.sinkBeachedDepthM", 0.085)
        : _phV("gravel.sinkDepthM", 0.045);
    }
  }
  q[8] = y;
  return zone;
}
// Versión de conveniencia para pruebas y utilidades
function groundAt(x, z, wi, veh = VEH) {
  _gq[0] = x;
  _gq[1] = z;
  _vl[3] = groundQ(wi, veh);
  return _gq[8];
}
// Coeficientes de fricción (ZMU) y resistencia al avance por rozamiento/hundimiento (ZDRAG) por superficie:
// 0: ASPHALT  - Agarre 100%, resistencia nominal de rodadura
// 1: KERB     - Agarre 94% (hormigón pintado; permite abrir radio R de curva pero con vibración rumble y pérdida de tracción al abusar)
// 2: GRASS    - Agarre 38% (baja adherencia en hierba, patinaje severo y pérdida de fuerza lateral)
// 3: GRAVEL   - Agarre 26% (piedra suelta, resistencia masiva de arrastre 0.52 G + arado hidrodinámico que frena el coche)
// 4: ROUGH    - Agarre 34% (tierra y arena fuera de límites)
// 5: PIT      - Agarre 98% (carril de boxes limpio)
// 6: CONCRETE - Agarre 88% (asfalto pintado de escapatorias urbanas)
const ZMU = _phV(
  "surfaces.zoneGrip",
  [1.0, 0.94, 0.38, 0.26, 0.34, 0.98, 0.88],
);
const ZDRAG = _phV(
  "surfaces.zoneDrag",
  [0, 0.012, 0.075, 0.52, 0.14, 0, 0.008],
);

function vehicleReset(s, d, heading, veh = VEH, vin = VIN, resetTyres = true) {
  const V = veh;
  trackPos(s, d, _vp);
  V.x = _vp[0];
  V.z = _vp[2];
  V.yaw = Math.atan2(_vp[4], _vp[3]) + (heading || 0);
  V.vx = V.vy = V.r = 0;
  V.steer = 0;
  V.rpm = 900;
  V.gear = 1;
  V.beached = false;
  V.gravelTime = 0;
  V.pitState = "OUT";
  V.pitLimiter = false;
  V.pitTimer = 0;
  V.pitDoneFlash = 0;
  V.yellowLineTimer = 0;
  V.pushOffTimer = 0;
  V.pitCommitState = "NONE";
  V.pitCommitPrevS = -1;
  V.passThroughPending = false;
  V.passThroughReason = "";
  V.passThroughPitTime = 0;
  V.passThroughClearFlash = 0;
  V.passThroughDeadlineLap = 0;
  if (typeof GarageSetup !== "undefined" && GarageSetup.initVehicle) {
    const activeId =
      typeof CARS !== "undefined" && CARS.active ? CARS.active.id : null;
    GarageSetup.initVehicle(V, activeId, V !== VEH, resetTyres);
  } else {
    V.fuel = V.fuelMax || 100;
    if (resetTyres && V.tyreWear) V.tyreWear.fill(0);
  }
  if (resetTyres && typeof TyreModel !== "undefined") TyreModel.reset(V);
  if (resetTyres && typeof TyreTransient !== "undefined") TyreTransient.reset(V);
  if (resetTyres && V.brakeTemp) V.brakeTemp.fill(120);
  if (resetTyres) {
    V.trackLimitWarnings = 0;
    V.penaltyTime = 0;
    V.lapInvalid = false;
    V.trackLimitToast = "";
    V.trackLimitToastTimer = 0;
    V.retired = false;
    V.dsqReason = "";
    V.fastRepairsLeft = 1;
    if (V.damage) {
      if (typeof DamageSystem !== "undefined") DamageSystem.clearDamage(V.damage);
      else {
        V.damage.bodywork = 0;
        V.damage.front = 0;
        V.damage.rear = 0;
        V.damage.cooling = 0;
        V.damage.suspL = 0;
        V.damage.suspR = 0;
        V.damage.engine = 0;
        V.damage.brakes = 0;
        V.damage.gearbox = 0;
        V.damage.stress = 0;
        V.damage.lastEvent = "";
        V.damage.zones = [0, 0, 0, 0, 0, 0];
      }
      V.damage.runTime = 0;
      V.damage.nextCheckS = 110;
    }
    V.waterTemp = 78.0;
    V.oilTemp = 82.0;
    V.oilPress = 3.2;
    V.waterPress = 1.1;
  }
  V.offTrackCooldown = 0;
  V.activeFlag = 0;
  if (V.wheelLocked) V.wheelLocked.fill(0);
  V.absActive = 0;
  V.understeer = 0;
  V.ax = V.ay = 0;
  V.roll = V.rollV = V.pitch = V.pitchV = V.heave = V.heaveV = 0;
  V.hint = -1;
  V.whint.fill(-1);
  V.omega.fill(0);
  V.slip.fill(0);
  if (V.susp) V.susp.fill(0);
  if (V.suspVel) V.suspVel.fill(0);
  V.prevGPitch = 0;
  V.bottoming = 0;
  V.kerbJolt = 0;
  vin[0] = 0;
  vin[1] = 0;
  vin[2] = 0;
  _gq[0] = V.x;
  _gq[1] = V.z;
  groundQ(-1, V);
  V.y = _gq[8];
  V.gPitch = 0;
  V.gRoll = 0;
  V.lastS = V.s;
  for (let k = 0; k < 6; k++) vehicleGround(1, V);
  vehicleSavePrev(V);
}
function vehicleSavePrev(veh = VEH) {
  const V = veh;
  V.px = V.x;
  V.pz = V.z;
  V.pyaw = V.yaw;
  V.py = V.y;
  V.proll = V.roll;
  V.ppitch = V.pitch;
  V.pheave = V.heave;
  V.pgPitch = V.gPitch;
  V.pgRoll = V.gRoll;
  V.psteer = V.steer;
  V.pspin.set(V.spin);
  V.psusp.set(V.susp);
}
// Muestrea cota de suelo en las 4 ruedas; actualiza balanceo y cabeceo del chasis
function vehicleGround(k, veh = VEH) {
  const V = veh,
    P = V.vp || VP,
    c = Math.cos(V.yaw),
    s = Math.sin(V.yaw);
  for (let i = 0; i < 4; i++) {
    const wlx = i < 2 ? P.a : -P.b,
      wlz = i & 1 ? P.tw * 0.5 : -P.tw * 0.5;
    const wx = V.x + c * wlx - s * wlz,
      wz = V.z + s * wlx + c * wlz;
    V.wx[i] = wx;
    V.wz[i] = wz;
    _gq[0] = wx;
    _gq[1] = wz;
    V.wzone[i] = groundQ(i, V);
    V.wy[i] = Number.isFinite(_gq[8]) ? _gq[8] : 0;
  }
  const yF = (V.wy[0] + V.wy[1]) / 2,
    yR = (V.wy[2] + V.wy[3]) / 2,
    yL = (V.wy[0] + V.wy[2]) / 2,
    yRt = (V.wy[1] + V.wy[3]) / 2;
  const gy = (yF * P.b + yR * P.a) / P.L,
    gp = Math.atan2(yF - yR, P.L),
    gr = Math.atan2(yRt - yL, P.tw);
  if (Number.isFinite(gy)) V.y += (gy - V.y) * k;
  if (Number.isFinite(gp)) V.gPitch += (gp - V.gPitch) * k;
  if (Number.isFinite(gr)) V.gRoll += (gr - V.gRoll) * k;
  _gq[0] = V.x;
  _gq[1] = V.z;
  V.zone = groundQ(-1, V);
}
