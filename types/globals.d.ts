// Declaraciones de tipos globales del motor WebGPU y del simulador Carreras.
// Permiten a `npm run typecheck` (tsc --noEmit) validar llamadas entre módulos vanilla JS.

declare const ConfigLoader: {
  get(globalKey: string, fallbackNodePath?: string): any;
  val<T = any>(cfgObj: any, dotPath: string, fallback: T): T;
  loadAll(): Promise<void>;
  isLoaded(): boolean;
};

interface PitSpec {
  side: 1 | -1;
  entryS: number;
  laneS0: number;
  laneS1: number;
  wallEndS?: number;
  exitS: number;
  wallD: number;
  laneInnerD?: number;
  entryOuterD?: number;
  outerD: number;
  exitOuterD?: number;
  exitOuterProfile?: Array<[number, number]>;
  boxS: number;
  boxD?: number;
  boxCount?: number;
  boxStartS?: number;
  boxSpacing?: number;
  wallColor?: [number, number, number];
  speedLimitKmh?: number;
  s0?: number;
  s1?: number;
}

interface TrackRuntime {
  id: string;
  name?: string;
  N: number;
  ds: number;
  L: number;
  hw: number;
  pit?: PitSpec;
  barL?: Float64Array | number[];
  barR?: Float64Array | number[];
  roadL?: Float64Array | number[];
  roadR?: Float64Array | number[];
  tx?: Float64Array | number[];
  tz?: Float64Array | number[];
  groundGrid?: unknown;
}

interface VehicleState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vy: number;
  r: number;
  s: number;
  d: number;
  speed?: number;
  hits: number;
  hint: number;
  time?: number;
  pitState?: string;
  pitTimer?: number;
  pitDuration?: number;
  pitStops?: number;
  pitLimiter?: boolean;
  pitBoxDist?: number;
  pitSpeedLimit?: number;
  pitDoneFlash?: number;
  pitTargetFuel?: number;
  pitRefuelRate?: number;
  fuel?: number;
  fuelMax?: number;
  fuelStart?: number;
  tyreCompound?: string;
  tyreWear?: Float32Array | number[];
  tireTemp?: number[];
  tyreTemp?: number[];
  damage?: { front: number; rear: number; suspL: number; suspR: number; engine: number; zones?: number[] };
  setup?: Record<string, unknown>;
  beached?: boolean;
  gravelTime?: number;
  fl?: number;
  fr?: number;
  rl?: number;
  rr?: number;
  dmg?: number;
  wear?: number;
  temp?: number;
  isAI?: boolean;
}

interface AppLoggerApi {
  isDebug(): boolean;
  setDebug(enabled: boolean): void;
  log(...args: unknown[]): void;
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
  debug(...args: unknown[]): void;
}

declare class MeshBuilder {
  ni: number;
  constructor(cap?: number);
  push(M: Float32Array): this;
  pop(): this;
  mat(id: number, rough?: number, met?: number, emit?: number): this;
  color(r: number, g: number, b: number, a?: number): this;
  /** Añade una caja centrada en (cx, cy, cz) con dimensiones (sx, sy, sz). */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): this;
  tube(path: Array<number[]>, r: number, segs?: number, opts?: Record<string, unknown>): this;
  upload(): unknown;
}

declare class MeshSet {
  constructor(family: unknown);
  add(mesh: unknown, a?: number, b?: number, c?: number): void;
}

declare const TRK: TrackRuntime | null;
declare const VEH: VehicleState;
declare const VP: Record<string, any>;
declare const WLX: number[];
declare const CARS: { active?: any; byId?: Record<string, any>; get?: (id: string) => any };
declare const SHOWROOM: {
  active?: boolean;
  brands?: any[];
  brandIdx?: number;
  carIdx?: number;
  carModel?: any;
  autoRotate?: boolean;
  yaw?: number;
};
declare function showroomSetCameraMode(mode: string): void;
declare var PitGeometry: any;
declare var PitPenalties: any;
declare var PitHud: any;
declare var GarageSetup: any;
declare var DriverRoster: any;
declare var DriverFactory: any;
declare var TeamFactory: any;
declare var RivalFactory: any;
declare var VEH_RIVAL: any;
declare var VEH_RIVAL2: any;
declare var VEH_RIVAL3: any;
declare var VIN_RIVAL: Float64Array;
declare var VIN_RIVAL2: Float64Array;
declare var VIN_RIVAL3: Float64Array;
declare var GS_RIVAL: any;
declare var GS_RIVAL2: any;
declare var GS_RIVAL3: any;
declare function createVehicleState(): any;
declare function createGsRival(): any;
declare function cloneCarModelForGrid(baseModel: any, instanceIndex: number): any;
declare var Patterns: {
  EventBus?: any;
  EventBusSingleton?: {
    emit: (ev: string, data?: any) => void;
    on: (ev: string, fn: any) => () => void;
    once?: (ev: string, fn: any) => () => void;
    off?: (ev: string, fn: any) => void;
    clear?: () => void;
  };
  StorageAdapter?: any;
  StorageAdapterSingleton?: {
    getItem: (k: string) => string | null;
    setItem: (k: string, v: string) => void;
    removeItem: (k: string) => void;
    getJSON: (k: string, def?: any) => any;
    setJSON: (k: string, v: any) => void;
  };
  GameStateManager?: any;
  GameStateManagerSingleton?: { transition: (id: number) => boolean; getState: () => number };
};
declare var require: ((id: string) => any) | undefined;
declare var module: { exports?: any } | undefined;
declare function applyCarPhysics(car: any): void;
declare const R: {
  families: Record<string, unknown>;
  drawables: unknown[];
};
declare const G: {
  dev?: unknown;
};
declare const BUILD: Array<() => void>;
declare var Logger: AppLoggerApi;
declare var CACHE_VERSION: string;
declare var AssetWorkerPool: unknown;
declare var ASSET_POOL: unknown;
declare const GLBParser: {
  decodeMeshoptGlbAsync?: (
    gltf: unknown,
    buf: ArrayBuffer,
    binOffset: number,
  ) => Promise<{ buf: ArrayBuffer; binOffset: number; binLength: number }>;
};

interface Window {
  Logger?: AppLoggerApi;
  CACHE_VERSION?: string;
  AssetWorkerPool?: unknown;
  ASSET_POOL?: unknown;
  __CFG_GAME_PARTS?: Record<string, any>;
}

declare function m4(): Float32Array;
declare function trackPos(s: number, d: number, out?: Float64Array): Float64Array;
declare function hfAt(x: number, z: number): number;
declare function mkFamily(name: string, opts: Record<string, unknown>): unknown;
