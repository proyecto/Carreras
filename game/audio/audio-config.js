"use strict";
const AUDIO_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get("__CFG_GAME_AUDIO", "../config/game/audio.json")
    : (typeof window !== "undefined" && window.__CFG_GAME_AUDIO) ||
      (typeof require === "function"
        ? (() => {
            try {
              return require("../config/game/audio.json");
            } catch {
              return {};
            }
          })()
        : {});
function _auV(path, fb) {
  return typeof ConfigLoader !== "undefined"
    ? ConfigLoader.val(AUDIO_CFG, "audio." + path, fb)
    : fb;
}
const _auC = AUDIO_CFG.audio || {};
function _sndCoreCfg() {
  const archs = _auC.engineArchitectures || {};
  const defArch = archs.i4_turbo || {};
  return {
    masterVolume: _auV("masterVolume", 0.4),
    ambientGain: _auV("ambientGain", 0.5),
    blockSize: _auV("blockSize", 32),
    cylinderGains: _auV("cylinderGains", [1, 0.8, 0.92, 0.74]),
    cameraResonatorGains: _auV("cameraResonatorGains", []),
    filters: _auV("filters", []),
    birdRngSeed: _auV("birdRngSeed", 20261116),
    birdPhrases: _auV("birdPhrases", []),
    defaultCarSound: {
      freq: defArch.freq || [105, 235, 470, 980, 2100],
      q: defArch.q || [2.2, 3.0, 3.5, 3.0, 2.5],
      cDiv: defArch.cDiv != null ? defArch.cDiv : 30,
      nCyl: defArch.nCyl != null ? defArch.nCyl : 4,
      cylGains: defArch.cylGains || [1, 0.8, 0.92, 0.74],
      drvBase: defArch.drvBase != null ? defArch.drvBase : 1.4,
      turbo: defArch.turbo || null,
      hybridWhine: !!defArch.hybridWhine,
      gearWhine: defArch.gearWhine != null ? defArch.gearWhine : 0.35,
      backfireGain: defArch.backfireGain != null ? defArch.backfireGain : 0.85,
    },
  };
}
