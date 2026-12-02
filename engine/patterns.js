(function (RootScope) {
  "use strict";
  /**
   * ============================================================================
   * MOTOR DE CARRERAS - PATRONES DE DISEÑO EN PRODUCCIÓN (engine/patterns.js)
   * ============================================================================
   * Fachada centralizada que expone únicamente los 3 patrones activos en runtime:
   * 1. engine/patterns/event-bus.js     -> Observer (EventBus, EventBusSingleton)
   * 2. engine/patterns/adapters.js      -> Adapter (StorageAdapter, StorageAdapterSingleton)
   * 3. engine/patterns/state-machine.js -> State (GameStateManager, GameStateManagerSingleton)
   */

  if (
    typeof process !== "undefined" &&
    process.versions &&
    process.versions.node
  ) {
    try {
      if (typeof RootScope.EventBus === "undefined") {
        Object.assign(RootScope, require("./patterns/event-bus.js"));
      }
      if (typeof RootScope.StorageAdapter === "undefined") {
        Object.assign(RootScope, require("./patterns/adapters.js"));
      }
      if (typeof RootScope.GameStateManager === "undefined") {
        Object.assign(RootScope, require("./patterns/state-machine.js"));
      }
    } catch {
      // En sandbox o navegador donde los scripts ya fueron inyectados
    }
  }

  let _stateMgrSingleton = null;

  const Patterns = {
    // 1. Observer (EventBus)
    get EventBus() {
      return RootScope.EventBus;
    },
    get EventBusSingleton() {
      return RootScope.EventBusSingleton;
    },
    // 2. Adapter (Storage)
    get StorageAdapter() {
      return RootScope.StorageAdapter;
    },
    get StorageAdapterSingleton() {
      return RootScope.StorageAdapterSingleton;
    },
    // 3. State Machine (Game lifecycle)
    get GameStateBase() {
      return RootScope.GameStateBase;
    },
    get GameStateManager() {
      return RootScope.GameStateManager;
    },
    get GameStateManagerSingleton() {
      if (!_stateMgrSingleton && RootScope.GameStateManager) {
        _stateMgrSingleton = new RootScope.GameStateManager();
      }
      return _stateMgrSingleton;
    },
  };

  RootScope.Patterns = Patterns;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = Patterns;
  }
})(
  typeof window !== "undefined"
    ? window
    : typeof global !== "undefined"
      ? global
      : this,
);
