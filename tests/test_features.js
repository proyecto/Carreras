"use strict";
/**
 * tests/test_features.js
 * Suite de pruebas unitarias para subsistemas de juego (Campeonato, Clima Dinámico, Daños, etc.).
 *
 * Responsabilidad Única (SRP):
 * - Verificar de forma aislada y determinista las reglas de negocio de los módulos de gameplay.
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

/**
 * Crea un contexto VM con mock de localStorage para probar módulos de gameplay.
 * @returns {{ ctx: object, store: Map<string, string> }} Contexto VM y almacenamiento en memoria.
 */
function createFeatureVm() {
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  const ctx = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    Float32Array,
    Float64Array,
    Int32Array,
    Uint8Array,
    isFinite,
    isNaN,
    localStorage,
    URLSearchParams,
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  return { ctx, store };
}

/**
 * Ejecuta las pruebas de subsistemas de gameplay.
 * @returns {{ passed: number, failed: number }} Conteo de aserciones.
 */
function runFeaturesTestSuite() {
  console.log("\n--- [TEST SUITE] Subsistemas de Gameplay (Campeonato, Clima, Daños) ---");
  let passed = 0;
  let failed = 0;
  const assert = (cond, msg) => {
    if (cond) passed++;
    else {
      failed++;
      console.error(`  ❌ FALLO: ${msg}`);
    }
  };

  const root = path.resolve(__dirname, "..");
  const { ctx } = createFeatureVm();

  // 1. Modo Campeonato (ChampionshipManager)
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/championship-manager.js"), "utf8"),
    ctx,
  );
  const CM = ctx.ChampionshipManager;
  assert(!!CM, "ChampionshipManager cargado en contexto global");
  assert(CM.pointsForPosition(1) === 25, "P1 otorga 25 puntos FIA");
  assert(CM.pointsForPosition(2) === 18, "P2 otorga 18 puntos FIA");
  assert(CM.pointsForPosition(10) === 1, "P10 otorga 1 punto FIA");
  assert(CM.pointsForPosition(11) === 0, "P11 otorga 0 puntos FIA");
  assert(CM.pointsForPosition(1, true) === 0, "DNF otorga 0 puntos");

  const season = CM.startNewSeason({
    carId: "porsche_992_gt3_rs",
    tracks: [
      { id: "imola_gp", name: "Imola GP" },
      { id: "silverstone_gp", name: "Silverstone GP" },
    ],
    lapsPerRace: 3,
  });
  assert(season.rounds.length === 2, "Temporada creada con 2 rondas");
  assert(CM.isActive() === true, "Temporada marcada como activa");

  CM.recordRaceResults([
    { isPlayer: true, driverName: "TÚ", teamName: "Porsche", carName: "Porsche 992 GT3 RS", dnf: false },
    { isPlayer: false, driverName: "V. Rossi", teamName: "BMW", carName: "BMW M4 GT3", dnf: false },
    { isPlayer: false, driverName: "R. Marciello", teamName: "BMW", carName: "BMW M4 GT3", dnf: false },
  ]);
  let st = CM.loadState();
  assert(st.currentRound === 1 && st.phase === "quali", "Tras ronda 1 avanza a ronda 2 (Clasificación)");
  let drivers = CM.getDriverStandings(st);
  let teams = CM.getTeamStandings(st);
  assert(drivers[0].name === "TÚ" && drivers[0].points === 25, "Líder de pilotos es TÚ con 25 pts");
  assert(teams[0].team === "BMW" && teams[0].points === 33, "Escudería BMW suma 18+15=33 pts");

  CM.recordRaceResults([
    { isPlayer: false, driverName: "V. Rossi", teamName: "BMW", carName: "BMW M4 GT3", dnf: false },
    { isPlayer: true, driverName: "TÚ", teamName: "Porsche", carName: "Porsche 992 GT3 RS", dnf: false },
  ]);
  st = CM.loadState();
  assert(st.phase === "finished", "Tras última ronda la temporada finaliza (podio final)");
  drivers = CM.getDriverStandings(st);
  assert(drivers[0].points === 43 && drivers[1].points === 43, "Empate a 43 puntos entre TÚ y V. Rossi");

  // 2. Parrilla GT3 Multimarca Equilibrada (TeamFactory)
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/team-factory.js"), "utf8"),
    ctx,
  );
  const all8 = [
    "mercedes_amg_gt3_evo",
    "mclaren_720s_gt3",
    "ford_mustang_gt3",
    "bmw_m4_gt3",
    "nissan_gtr_nismo_gt3",
    "porsche_992_gt3_rs",
    "lamborghini_huracan_gt3_evo",
    "munich_sports_nachtfalke_gt3_r",
  ];
  const fakeDrivers = Array.from({ length: 30 }, (_, i) => ({
    id: `drv_${i}`,
    name: `Driver ${i}`,
    tier: ["S", "A", "B", "C"][i % 4],
  }));
  const gridTeamPool = ctx.TeamFactory.buildRandomTeams(fakeDrivers, 42, all8);
  const grid8 = ctx.TeamFactory.assignGridBoxes(gridTeamPool, 7, 42, all8, "porsche_992_gt3_rs");
  const distinctCars = new Set(grid8.drivers.map((d) => d.carId));
  distinctCars.add("porsche_992_gt3_rs");
  assert(distinctCars.size === 8, `Parrilla de 8 coches cubre las 8 marcas GT3 (obtenidas: ${distinctCars.size})`);

  // 3. Estrategia de Boxes IA (ai-pit.js)
  ctx.GAME = { totalLaps: 6, weather: "sun" };
  ctx.TRK = {
    L: 5000,
    pit: { entryS: 4700, laneS0: 4850, laneS1: 300, exitS: 450, side: 1, wallD: 12, outerD: 24, speedLimitKmh: 80 },
  };
  ctx.PitSystem = {
    circSignedDist: (a, b, L) => {
      let d = ((b - a) % L + L) % L;
      if (d > L * 0.5) d -= L;
      return d;
    },
    query: (s, d) => ({
      inPitZone: s >= 4850 || s <= 300,
      inCorridor: s > 300 && s <= 450,
      outerLimit: 24,
    }),
    getRivalStall: () => ({ s: 100, d: 18, laneD: 14.5, side: 1 }),
  };
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/ai/ai-pit.js"), "utf8"),
    ctx,
  );
  const aiVeh = { s: 4600, d: 0, laps: 3, tyreWear: [0.65, 0.65, 0.65, 0.65], tyreCompound: "soft", aiPitMode: "RACE", pitStops: 0 };
  ctx.aiPitGuidance(aiVeh, 0, 50, 0, 7, 7);
  assert(aiVeh.aiPitMode === "PIT_IN" && aiVeh.aiRaceStop === true, "IA activa parada real PIT_IN por desgaste/ventana");
  aiVeh.s = 100;
  aiVeh.aiStopTimer = 0.01;
  ctx.aiPitGuidance(aiVeh, 0, 0.5, 18, 7, 7);
  assert(aiVeh.aiPitMode === "PIT_OUT" && aiVeh.pitStops === 1 && aiVeh.tyreCompound === "medium", "IA completa parada en cajón, cambia compuesto y pasa a PIT_OUT");

  // 4. Clima Dinámico y Secado Progresivo de la Trazada (WeatherSystem)
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/weather-system.js"), "utf8"),
    ctx,
  );
  const WS = ctx.WeatherSystem;
  ctx.TRK.aiLine = new Float32Array(1250);
  ctx.TRK.N = 1250;
  ctx.TRK.ds = 4;
  ctx.GAME.weather = "dynamic";
  WS.reset("dynamic", 100);
  assert(WS.getPhase() === "SECO" && WS.getWetness() === 0, "Clima dinámico arranca en SECO");
  const pVeh = { s: 100, d: 0, vx: 50, vy: 0 };
  for (let i = 0; i < 25; i++) WS.step(1.0, pVeh, 6);
  assert(WS.getPhase() === "LLOVIZNA" && WS.getRainIntensity() > 0.1, "Clima dinámico evoluciona a LLOVIZNA");
  for (let i = 0; i < 30; i++) WS.step(1.0, pVeh, 6);
  assert(WS.getPhase() === "LLUVIA INTENSA" && WS.getWetness() > 0.4, "Clima dinámico llega a LLUVIA INTENSA y moja el asfalto");
  for (let i = 0; i < 25; i++) WS.step(1.0, pVeh, 6);
  assert(WS.getPhase() === "SECADO" && WS.getDryLine() > 0.1, "Tras cesar la lluvia entra en SECADO y forma carril seco (Dry Line)");
  const wetOnLine = WS.getLocalWetness(100, 0);
  const wetOffLine = WS.getLocalWetness(100, 4.5);
  assert(wetOnLine < wetOffLine, `Carril seco menos mojado (${wetOnLine.toFixed(2)}) que exterior (${wetOffLine.toFixed(2)})`);

  // 5. Telemetría en Directo y Post-Vuelta (MotecTelemetry + LiveTelemetryHUD)
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/telemetry-motec.js"), "utf8"),
    ctx,
  );
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/hud/hud-live-telemetry.js"), "utf8"),
    ctx,
  );
  const MT = ctx.MotecTelemetry;
  MT.resetCurrent();
  for (let i = 0; i < 12; i++) {
    MT.recordStep({ lapS: i * 100, vx: 60 + i * 2, vy: 0, throttle: 0.9, brake: 0, gear: 5, steer: 0.1 }, i * 0.2);
  }
  MT.onLapComplete(92.5, false, [30.1, 31.2, 31.2]);
  MT.onLapComplete(92.8, false, [29.8, 31.9, 31.1]);
  const sum = MT.getSessionSummary();
  assert(sum.topSpeedKmh >= 290, `Velocidad punta registrada (${sum.topSpeedKmh} km/h)`);
  assert(Math.abs(sum.optimalLapTime - (29.8 + 31.2 + 31.1)) < 0.01, `Vuelta teórica óptima correcta (${sum.optimalLapTime.toFixed(2)}s)`);
  ctx.LiveTelemetryHUD.sample({ throttle: 0.8, brake: 0.1, steer: -0.2 }, -0.35);
  assert(ctx.LiveTelemetryHUD.toggle(false) === false && ctx.LiveTelemetryHUD.toggle(true) === true, "LiveTelemetryHUD alternable en tiempo real");

  // 6. Daños Mecánicos Progresivos y Reparación en Boxes (DamageSystem)
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/physics/damage-system.js"), "utf8"),
    ctx,
  );
  const DS = ctx.DamageSystem;
  const dmg = { front: 0.5, rear: 0.2, suspL: 0.6, suspR: 0.0, engine: 0.4, brakes: 0.5, zones: [0.5, 0, 0, 0, 0, 0] };
  const aero = DS.getAeroPenalties(dmg);
  assert(aero.dragMult > 1.05 && aero.downforceMult < 0.9, "Daño aero incrementa drag y reduce downforce");
  assert(DS.getSteeringBias(dmg) < -0.02, "Daño asimétrico de suspensión tuerce la dirección");
  assert(DS.getBrakeEfficiency(dmg) < 0.85, "Daño de frenos reduce eficacia de frenada");
  const repSec = DS.computeRepairSeconds(dmg);
  assert(repSec >= 10 && repSec <= 26, `Tiempo realista de reparación en boxes (${repSec}s)`);
  const alerts = DS.getDduAlerts(dmg);
  assert(alerts.includes("AERO") && alerts.includes("SUSP") && alerts.includes("ENG") && alerts.includes("BRK"), "Alertas DDU completas");
  DS.clearDamage(dmg);
  assert(DS.computeRepairSeconds(dmg) === 0 && DS.getDduAlerts(dmg).length === 0, "clearDamage limpia todos los daños");

  // 7. Retrovisor Virtual Configurable y Radar ACC de Punto Ciego (CockpitMirrorHUD)
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/hud/hud-cockpit-mirror.js"), "utf8"),
    ctx,
  );
  const CMH = ctx.CockpitMirrorHUD;
  assert(CMH.setMode("panoramic") === "panoramic", "Modo retrovisor panoramic activado");
  assert(CMH.cycleMode() === "cas_m3", "Ciclo de retrovisor pasa a cámara trasera CAS-M3");
  const proxSide = CMH.evaluateProximity(
    { x: 0, z: 0, yaw: 0 },
    [{ veh: { x: 1.2, z: 2.6 } }],
  );
  assert(proxSide.active === true && proxSide.right === true && proxSide.left === false, "Radar ACC detecta rival en paralelo en punto ciego derecho");
  const proxFar = CMH.evaluateProximity(
    { x: 0, z: 0, yaw: 0 },
    [{ veh: { x: 40, z: 0 } }],
  );
  assert(proxFar.active === false, "Radar ACC se oculta cuando no hay rivales cercanos");

  // 8. Repetición Instantánea (30-60s), Cámaras TV/Heli/Onboard y Modo Foto (ReplaySystem)
  ctx.VEH = { x: 0, y: 0, z: 0, yaw: 0, gPitch: 0, gRoll: 0, steer: 0, spin: new Float32Array(4), pspin: new Float32Array(4), vx: 40, vy: 0 };
  ctx.GS = { frozen: false, freeCam: false, cam: 0, cut: false };
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/replay-system.js"), "utf8"),
    ctx,
  );
  const RS = ctx.ReplaySystem;
  RS.reset();
  for (let i = 0; i < 800; i++) {
    ctx.VEH.x = i * 2;
    RS.recordStep(ctx.VEH, 0.05);
  }
  assert(RS.enter(30) === true && RS.isActive() === true, "Instant Replay rebobina los últimos 30 s");
  assert(RS.getCameraMode() === "tv", "Replay inicia en cámara TV del circuito");
  assert(RS.cycleCameraMode() === "heli", "Alterna a cámara Helicóptero");
  assert(RS.cycleCameraMode() === "onboard", "Alterna a cámara Onboard");
  assert(RS.togglePhotoMode(true) === true && RS.isPhotoMode() === true, "Modo Foto sin HUD activado");
  RS.exit();
  assert(RS.isActive() === false && RS.isPhotoMode() === false, "Salida limpia de Replay y Modo Foto");

  // 9. Trazada Óptima 3D Dinámica (RacingLine3D)
  vm.runInContext(
    fs.readFileSync(path.join(root, "engine/procedural-track/racing-line-3d.js"), "utf8"),
    ctx,
  );
  const RL = ctx.RacingLine3D;
  assert(RL.setMode("off") === "off" && RL.cycleMode() === "braking" && RL.cycleMode() === "full", "Ciclo de modos de RacingLine3D (off -> braking -> full)");
  assert(RL.evaluateColor(40, 60, 0).color === "green", "Velocidad inferior a la óptima se muestra en verde");
  assert(RL.evaluateColor(72, 50, 0.5).color === "red", "Exceso de velocidad en frenada se muestra en rojo");
  assert(RL.evaluateColor(54, 60, 0.1, 0.9).brakeNeed > RL.evaluateColor(54, 60, 0.1, 0.0).brakeNeed, "En lluvia la trazada 3D anticipa la frenada");

  // 10. Neumático Transitorio, Flatspots, Micro-Baches y Par Mz (TyreTransient)
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/physics/tyre-transient.js"), "utf8"),
    ctx,
  );
  const TT = ctx.TyreTransient;
  const tv = { s: 100, d: 0, ax: -8, spin: new Float32Array(4), tyreSurfaceTemp: new Float32Array(4).fill(80), tyrePressure: new Float32Array(4).fill(1.8) };
  TT.reset(tv);
  const a1 = TT.relaxSlipAngle(tv, 0, 0.15, 25, 1 / 120, 4200);
  const a2 = TT.relaxSlipAngle(tv, 0, 0.15, 25, 1 / 120, 4200);
  assert(a1 > 0 && a2 > a1 && a2 < 0.15, "Longitud de relajación suaviza la carga lateral de la carcasa");
  const gBefore = TT.stepFlatspot(tv, 0, false, 50, 0.1);
  for (let i = 0; i < 30; i++) TT.stepFlatspot(tv, 0, true, 55, 0.05);
  const gAfter = TT.stepFlatspot(tv, 0, false, 50, 0.05);
  assert(gAfter < gBefore && tv.flatspot[0] > 0.1 && tv.tyreSurfaceTemp[0] > 95, "Bloqueo a alta velocidad genera flatspot, pico térmico y reduce agarre");
  TT.clearFlatspots(tv);
  assert(tv.flatspot[0] === 0, "Cambio de neumáticos en boxes elimina los flatspots");
  assert(Math.abs(TT.computeAligningTorque(4000, 4000, 0.08, 0)) > Math.abs(TT.computeAligningTorque(4000, 4000, 0.30, 0)), "Par Mz cae en subviraje severo");
  assert(TT.computeAligningTorque(0, 0, 0, 0.8) > 0.15, "Kickback de piano se inyecta en el par Mz de dirección");

  // 11. Ciclo Solar Progresivo (SolarCycle)
  vm.runInContext(
    fs.readFileSync(path.join(root, "engine/solar-cycle.js"), "utf8"),
    ctx,
  );
  const SC = ctx.SolarCycle;
  const sDir = new Float32Array(3), sCol = new Float32Array(3), sFog = new Float32Array(4);
  const nightNoon = SC.evaluateAtHour(12.8, sDir, sCol, sFog);
  assert(!nightNoon && sDir[1] > 0.7, "Mediodía tiene sol alto y modo diurno");
  const nightGolden = SC.evaluateAtHour(17.8, sDir, sCol, sFog);
  assert(!nightGolden && sCol[0] > sCol[2] * 1.4 && sFog[0] > sFog[2], "Hora dorada produce iluminación y niebla atmosférica cálidas");
  const nightMidnight = SC.evaluateAtHour(22.5, sDir, sCol);
  assert(nightMidnight === true, "Hora 22:30 activa iluminación nocturna y faros");
  SC.setMode("dynamic");
  const h0 = SC.getHour();
  ctx.R = { sun: new Float32Array(3), sunCol: new Float32Array(3) };
  SC.step(0.4);
  assert(SC.getHour() > h0, "Modo solar dinámico avanza progresivamente la hora solar");

  // 12. Importador 1-Click de Mods de Assetto Corsa (scripts/lib/ac-physics-parser.mjs)
  const parserSrc = fs
    .readFileSync(path.join(root, "scripts/lib/ac-physics-parser.mjs"), "utf8")
    .replace(/export function /g, "function ");
  const acCtx = vm.createContext({ Math, Number, String, Array, Object, JSON });
  vm.runInContext(parserSrc, acCtx);
  const acSpec = acCtx.buildCarrerasCarSpec({
    uiCar: {
      name: "Ferrari 296 GT3",
      brand: "Ferrari",
      class: "race",
      specs: { bhp: "600 bhp", torque: "710 Nm", weight: "1250 kg", topspeed: "295 km/h" },
    },
    carIni: "[BASIC]\nTOTALMASS=1340 ; con piloto\n[GRAPHICS]\nDRIVEREYES=0.33, 0.94, -0.18\n",
    engineIni: "[ENGINE_DATA]\nLIMITER=8000\nMINIMUM=1600\n[TURBO_0]\nMAX_BOOST=1.45\n",
    powerLut: "2000|420\n4500|690\n6000|710\n7800|580\n",
    drivetrainIni: "[TRACTION]\nTYPE=RWD\n[GEARS]\nCOUNT=6\nGEAR_R=-3.2\nGEAR_1=3.05\nGEAR_2=2.28\nGEAR_3=1.81\nGEAR_4=1.46\nGEAR_5=1.20\nGEAR_6=0.98\nFINAL=3.52\n",
    tyresIni: "[FRONT]\nRADIUS=0.342\nDX_REF=1.74\nDY_REF=1.70\n",
    suspensionsIni: "[BASIC]\nWHEELBASE=2.660\nCG_LOCATION=0.46\n[FRONT]\nTRACK=1.71\n[REAR]\nTRACK=1.70\n",
    aeroIni: "[WING_0]\nCHORD=1.0\nSPAN=1.9\nCD_GAIN=1.2\nCL_GAIN=1.4\n",
    brakesIni: "[DATA]\nFRONT_SHARE=0.615\n",
  });
  assert(acSpec.id === "ferrari_296_gt3" && acSpec.physics.m === 1340, "Importador AC extrae id y masa real de car.ini");
  assert(acSpec.physics.gears.length === 6 && acSpec.physics.turboBoostBar === 1.45 && acSpec.sound.architecture === "v6_tt", "Importador AC parsea 6 marchas, turbo boost y arquitectura V6 TT");
  assert(acSpec.physics.brakeF === 0.615 && acSpec.cockpitCam[1] === 0.94 && acSpec.cockpitCam[2] === -0.33, "Importador AC calibra brakeF desde brakes.ini y cockpitCam desde DRIVEREYES");
  assert(acSpec.physics.revLimitRpm === 8000 && acSpec.hubs.length === 4 && acSpec.dash3d.render3d === true, "Importador AC calibra limitador, 4 hubs y dash3d");

  // 13. Lluvia en Parabrisas y Limpiaparabrisas Cockpit (WindshieldRainHUD)
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/hud/hud-windshield-rain.js"), "utf8"),
    ctx,
  );
  const WR = ctx.WindshieldRainHUD;
  const angDry = WR.step(0.05, 0.0, 30);
  const angWet1 = WR.step(0.15, 0.85, 50);
  const angWet2 = WR.step(0.15, 0.85, 50);
  assert(angDry < -1.0 && angWet1 !== angWet2, "Limpiaparabrisas en cockpit reposa en seco y barre dinámicamente en lluvia");

  // 14. PilotProfile Cloud-Ready (Licencia, SR, Incidentes, Récords, Export/Import)
  vm.runInContext(fs.readFileSync(path.join(root, "game/profile-store.js"), "utf8"), ctx);
  const PP = ctx.PilotProfile;
  PP.updateIdentity({ callsign: "RAFAEL", number: 44, country: "ES" });
  assert(PP.getProfile().identity.callsign === "RAFAEL" && PP.getProfile().identity.number === 44, "PilotProfile actualiza identidad");
  PP.resetSessionIncidents();
  const sr0 = PP.getProfile().ratings.safetyRating;
  PP.recordIncident(4, "Contacto");
  assert(PP.getSessionIncidents() === 4 && PP.getProfile().ratings.safetyRating < sr0, "Incidente 4x reduce Safety Rating");
  const isPb = PP.recordLap("spa_ardennes_basic", "mclaren_720s_gt3", 138450, [42000, 61000, 35450], "dry", true);
  assert(isPb && PP.getBestRecord("spa_ardennes_basic", "mclaren_720s_gt3").bestLapMs === 138450, "PilotProfile guarda récords personales por (circuito, coche)");
  assert(PP.importJson(PP.exportJson()) === true, "PilotProfile exporta e importa JSON");

  // 15. MfdRelativeHUD (Relative iRacing + MFD Boxes/Electrónica)
  vm.runInContext(fs.readFileSync(path.join(root, "game/hud/hud-mfd-relative.js"), "utf8"), ctx);
  const MFD = ctx.MfdRelativeHUD;
  const relRows = MFD.computeRelative(
    { s: 500, vx: 50, vy: 0, laps: 2 },
    [
      { driver: { name: "Líder" }, veh: { s: 620, laps: 2 } },
      { driver: { name: "Perseguidor" }, veh: { s: 440, laps: 2 } },
    ],
    5000,
  );
  assert(relRows.length === 3 && relRows[0].name === "Líder" && relRows[1].isPlayer && relRows[2].name === "Perseguidor", "Relative ordena coches físicamente delante y detrás");
  assert(MFD.setPage("pit") === "pit" && MFD.cyclePage() === "electronics", "MFD cicla páginas pit -> electronics");

  // 16. VoiceEngineer, SetupModal, TrackState y PedalCalibration
  vm.runInContext(fs.readFileSync(path.join(root, "game/audio/voice-engineer.js"), "utf8"), ctx);
  assert(ctx.VoiceEngineer.toggle(true) === true && ctx.VoiceEngineer.speak("Coche a la izquierda", true) === true, "VoiceEngineer emite avisos de radio");

  vm.runInContext(fs.readFileSync(path.join(root, "game/ui/setup-modal.js"), "utf8"), ctx);
  const wetStp = ctx.SetupModal.applyPreset("wet", "spa_ardennes_basic", "mclaren_720s_gt3");
  assert(wetStp.compound === "wet" && ctx.SetupModal.estimateMetrics(wetStp).df250Kg > 900, "SetupModal aplica preset Lluvia y estima carga aerodinámica");

  vm.runInContext(fs.readFileSync(path.join(root, "game/track-state.js"), "utf8"), ctx);
  ctx.WeatherSystem.reset("dry");
  ctx.TrackState.reset("green");
  const gGreen = ctx.TrackState.getGrip();
  for (let i = 0; i < 60; i++) ctx.TrackState.step(5.0, 12);
  assert(ctx.TrackState.getGrip() > gGreen && ctx.TrackState.getAsphaltTempC() > 15, "TrackState evoluciona el agarre de GREEN hacia FAST/OPTIMUM");

  vm.runInContext(fs.readFileSync(path.join(root, "game/ui/pedal-calibration.js"), "utf8"), ctx);
  ctx.PedalCalibration.setConfig({ brakeGamma: 2.0, pedalDeadzone: 0.02 });
  assert(ctx.PedalCalibration.shapeBrake(0.01) === 0 && ctx.PedalCalibration.shapeBrake(0.5) < 0.35, "PedalCalibration aplica zona muerta y curva Load-Cell gamma");

  console.log(`Resultado Gameplay: ${passed} aserciones correctas, ${failed} fallos.`);
  return { passed, failed };
}

if (require.main === module) {
  const res = runFeaturesTestSuite();
  process.exit(res.failed > 0 ? 1 : 0);
}

module.exports = { runFeaturesTestSuite };
