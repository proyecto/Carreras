"use strict";
// Sincronización binaria de telemetría WebRTC, interpolación remota y canal de eventos
const _NS_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get("__CFG_GAME_NETWORK_SYNC", "../config/game/network-sync.json")
    : (typeof window !== "undefined" && /** @type {any} */ (window).__CFG_GAME_NETWORK_SYNC) ||
      (typeof require === "function"
        ? (() => { try { return require("../config/game/network-sync.json"); } catch { return {}; } })()
        : {});
function _nsV(path, fb) {
  return typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_NS_CFG, path, fb) : fb;
}
const NetSyncMethods = {
  _bindDataChannel(dc, isBinary = true) {
    if (!dc) return;
    if (isBinary) dc.binaryType = "arraybuffer";

    dc.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        this._unpackTelemetry(event.data);
      }
    };
  },

  /**
   * Configura el canal confiable de eventos
   */
  _bindEventChannel(dc) {
    if (!dc) return;
    dc.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        this._handleRemoteEvent(msg);
      } catch (e) {
        globalThis.Logger?.warn("[NET] Error parseando evento confiable:", e);
      }
    };
  },

  /**
   * Desempaqueta el buffer binario Float32Array recibido a 60 Hz
   */
  _unpackTelemetry(buffer) {
    if (buffer.byteLength < 48) return;
    const view = new Float32Array(buffer);
    const r = this.remoteState;

    r.x = view[0];
    r.y = view[1];
    r.z = view[2];
    r.yaw = view[3];
    r.vx = view[4];
    r.vy = view[5];
    r.steer = view[6];
    r.rpm = view[7];
    r.gear = view[8];
    r.s = view[9];
    r.d = view[10];
    r.timestamp = view[11];
    r.receivedAt =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    r.hasNewData = true;
  },

  /**
   * Envía el estado local del vehículo a 60 Hz (empaquetado en Float32Array de 48 bytes)
   */
  sendLocalState(veh) {
    if (
      !this.connected ||
      !this.dcData ||
      this.dcData.readyState !== "open" ||
      !veh
    )
      return;

    const buf = this._sendBuffer;
    buf[0] = veh.x;
    buf[1] = veh.y;
    buf[2] = veh.z;
    buf[3] = veh.yaw;
    buf[4] = veh.vx;
    buf[5] = veh.vy;
    buf[6] = veh.steer;
    buf[7] = veh.rpm;
    buf[8] = veh.gear;
    buf[9] = veh.s;
    buf[10] = veh.d;
    buf[11] =
      typeof performance !== "undefined" ? performance.now() : Date.now();

    try {
      this.dcData.send(buf.buffer);
    } catch (e) {
      // Ignorar saturación ocasional en canales UDP
    }
  },

  /**
   * Aplica extrapolación de movimiento (Dead Reckoning) y actualiza VEH_RIVAL
   */
  updateRemoteVehicle(vehRival, dt = 1 / 120) {
    if (!this.connected || !vehRival || !this.remoteState.hasNewData) return;

    const r = this.remoteState;
    const now =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    // Acotar extrapolación máxima a 250 ms para evitar saltos largos ante pérdida de paquetes
    const age = Math.min(0.25, Math.max(0, (now - r.receivedAt) / 1000));

    // Guardar estado previo para interpolación gráfica
    vehRival.px = vehRival.x;
    vehRival.pz = vehRival.z;
    vehRival.pyaw = vehRival.yaw;
    vehRival.py = vehRival.y;
    vehRival.psteer = vehRival.steer;

    // Extrapolación cinemática suave según velocidad longitudinal/lateral
    const c = Math.cos(r.yaw);
    const s = Math.sin(r.yaw);
    const fwdX = c * r.vx - s * r.vy;
    const fwdZ = s * r.vx + c * r.vy;

    const extraDistX = fwdX * age;
    const extraDistZ = fwdZ * age;

    // Filtro complementario de posición para evitar saltos
    const smoothK = _nsV("networkSync.smoothK", 0.65);
    const targetX = r.x + extraDistX;
    const targetZ = r.z + extraDistZ;

    vehRival.x += (targetX - vehRival.x) * smoothK;
    vehRival.z += (targetZ - vehRival.z) * smoothK;
    vehRival.y = r.y;
    // Interpolación angular por el arco más corto (sin saltos en +/-PI)
    let dYaw = r.yaw - vehRival.yaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    vehRival.yaw += dYaw * smoothK;
    vehRival.vx = r.vx;
    vehRival.vy = r.vy;
    vehRival.steer = r.steer;
    vehRival.rpm = r.rpm;
    vehRival.gear = r.gear;
    vehRival.s = r.s;
    vehRival.d = r.d;
  },

  /**
   * Envía eventos confiables (handshake, ping, restart)
   */
  sendEvent(data) {
    if (!this.connected || !this.dcEvent || this.dcEvent.readyState !== "open")
      return;
    try {
      this.dcEvent.send(JSON.stringify(data));
    } catch (e) {
      globalThis.Logger?.warn("[NET] Error enviando evento confiable:", e);
    }
  },

  _sendHandshake() {
    const activeCarId =
      typeof CARS !== "undefined" && CARS.active
        ? CARS.active.id
        : "mercedes-amg-gt3-2020";
    const activeTrackId =
      typeof TRACKS !== "undefined" && TRACKS.active
        ? TRACKS.active.id
        : "nurburgring-gp";

    this.sendEvent({
      type: "handshake",
      carId: activeCarId,
      trackId: activeTrackId,
      isHost: this.isHost,
      name: this.isHost ? "Jugador 1 (Host)" : "Jugador 2",
    });
  },

  _handleRemoteEvent(msg) {
    if (msg.type === "handshake") {
      this.remoteCarId = msg.carId;
      this.remotePlayerName = msg.name || "Rival P2P";
      globalThis.Logger?.log(`[NET] Handshake recibido: Rival conduce ${msg.carId}`);

      if (typeof this.onRemoteCarSelected === "function") {
        this.onRemoteCarSelected(msg.carId, msg.name);
      }
      this._notifyStatus(
        "connected",
        `¡Conectado con ${this.remotePlayerName}!`,
      );
    } else if (msg.type === "ping") {
      this.sendEvent({ type: "pong", sentAt: msg.t });
    } else if (msg.type === "pong") {
      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      const rtt = Math.max(1, Math.round(now - msg.sentAt));
      this.ping = rtt;
    } else if (msg.type === "restart") {
      if (typeof this.onRaceRestart === "function") {
        this.onRaceRestart();
      }
    }
  },

  _startPingInterval() {
    if (this._pingTimer) clearInterval(this._pingTimer);
    this._pingTimer = setInterval(() => {
      if (this.connected) {
        const now =
          typeof performance !== "undefined" ? performance.now() : Date.now();
        this.sendEvent({ type: "ping", t: now });
      }
    }, _nsV("networkSync.pingIntervalMs", 1500));
  },

};
if (typeof NET !== "undefined") Object.assign(NET, NetSyncMethods);
if (typeof module !== "undefined" && module.exports) module.exports = NetSyncMethods;
