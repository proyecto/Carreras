"use strict";
/**
 * tests/test_patterns.js
 * Verifica los 3 patrones de diseño activos en producción:
 * 1. Observer (EventBus / EventBusSingleton)
 * 2. Adapter (StorageAdapter / StorageAdapterSingleton)
 * 3. State (GameStateManager / GameStateManagerSingleton + estado SHOWROOM)
 */
const assert = require("assert");
const Patterns = require("../engine/patterns.js");

console.log("--- [TEST SUITE] Patrones de Diseño en Producción (engine/patterns.js) ---");

let passed = 0;
function check(cond, msg) {
  assert.ok(cond, msg);
  passed++;
}

// 1. Observer (EventBus)
const bus = new Patterns.EventBus();
let received = [];
const unsub = bus.on("pit:service_done", (p) => received.push(p));
bus.emit("pit:service_done", { pitStops: 1, fuel: 50 });
check(received.length === 1 && received[0].pitStops === 1, "EventBus entrega payload correctamente");
unsub();
bus.emit("pit:service_done", { pitStops: 2 });
check(received.length === 1, "EventBus desuscribe correctamente");

let onceCalls = 0;
bus.once("garage:setup_changed", () => onceCalls++);
bus.emit("garage:setup_changed", {});
bus.emit("garage:setup_changed", {});
check(onceCalls === 1, "EventBus.once solo dispara una vez");
check(
  Patterns.EventBusSingleton instanceof Patterns.EventBus,
  "EventBusSingleton es instancia de EventBus",
);

// 2. Adapter (StorageAdapter)
const storage = new Patterns.StorageAdapter();
storage.setItem("test_key_pat", "ok");
check(storage.getItem("test_key_pat") === "ok", "StorageAdapter guarda y lee strings");
storage.setJSON("test_json_pat", { fuelL: 50, tyre: "soft" });
const obj = storage.getJSON("test_json_pat");
check(obj && obj.fuelL === 50 && obj.tyre === "soft", "StorageAdapter serializa y parsea JSON");
storage.removeItem("test_key_pat");
check(storage.getItem("test_key_pat") === null, "StorageAdapter elimina claves");
check(
  storage.getJSON("missing_key", { def: 1 }).def === 1,
  "StorageAdapter devuelve defaultValue si no existe la clave",
);
check(
  Patterns.StorageAdapterSingleton instanceof Patterns.StorageAdapter,
  "StorageAdapterSingleton es instancia de StorageAdapter",
);

// 3. State (GameStateManager + SHOWROOM)
const gsm = new Patterns.GameStateManager();
check(gsm.getState() === 0, "GameStateManager arranca en INICIO (0)");
let stateEvs = [];
const unsubSt = Patterns.EventBusSingleton.on("state:changed", (e) => stateEvs.push(e));
let srEntered = 0;
const unsubSr = Patterns.EventBusSingleton.on("state:enter_showroom", () => srEntered++);

check(gsm.transition(7) === true, "Transición a SHOWROOM (7) válida");
check(gsm.getState() === 7 && srEntered === 1, "SHOWROOM emite state:enter_showroom");
check(gsm.transition(1) === true && gsm.getState() === 1, "Transición a JUEGO (1) válida");
check(gsm.transition(2) === true && gsm.getState() === 2, "Transición a PAUSA (2) válida");
check(gsm.transition(5) === true && gsm.getState() === 5, "Transición a RESULT (5) válida");
check(gsm.transition(999) === false && gsm.getState() === 5, "Transición inválida rechazada sin mutar estado");
check(stateEvs.length === 4, "GameStateManager emite state:changed en cada transición válida");
unsubSt();
unsubSr();
check(
  Patterns.GameStateManagerSingleton instanceof Patterns.GameStateManager,
  "GameStateManagerSingleton disponible como Singleton",
);

// 4. Factory (RivalFactory + DriverRoster)
const DriverRoster = require("../game/driver-roster.js");
const RivalFactory = require("../game/rival-factory.js");
check(DriverRoster.all().length === 100, "DriverRoster carga exactamente 100 pilotos");
const picked = DriverRoster.pickForGrid(5, ["fx_ferrari_296xx", "ferrari_296_gt3"], 42);
const grid = RivalFactory.buildGrid({
  rivalCount: 5,
  playerSlot: 2,
  finalPool: [
    { id: "fx_ferrari_296xx", name: "Ferrari 296XX" },
    { id: "ferrari_296_gt3", name: "Ferrari 296 GT3" },
  ],
  drivers: picked,
  poseForSlot: (s) => ({ ds: -8 * (s + 1), dd: s % 2 ? 2 : -2 }),
});
check(grid.length === 5, "RivalFactory.buildGrid crea exactamente 5 rivales");
check(grid.every((r) => r.gridSlot !== 2), "RivalFactory respeta el cajón del jugador");
check(grid[0].driver && typeof grid[0].veh.aiPace === "number", "RivalFactory inyecta personalidad del piloto");
const remote = RivalFactory.createRemotePlayer({
  index: 0,
  slot: 1,
  playerName: "Rafa",
  peerId: "peer_1",
  baseModel: { id: "ferrari_296_gt3", name: "Ferrari 296 GT3" },
  modelUsage: {},
  pose: { ds: -8, dd: 2 },
});
check(remote.isRemote === true && remote.driverName === "Rafa" && remote.peerId === "peer_1", "RivalFactory.createRemotePlayer crea jugador remoto con mismo contrato");

console.log(`Resultado Patrones de Diseño: ${passed} aserciones correctas, 0 fallos.`);
module.exports = { totalAsserts: passed };
