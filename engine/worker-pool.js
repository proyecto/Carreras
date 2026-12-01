'use strict';
/**
 * AssetWorkerPool - Pool de Web Workers para carga y parseo paralelo de assets y mods.
 * Incluye fallback automático a fetch() si Worker no está disponible.
 */
class AssetWorkerPool {
  constructor(size = 2) {
    this.size = Math.min(4, Math.max(1, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) ? Math.min(4, navigator.hardwareConcurrency >> 1 || 2) : size));
    this.workers = [];
    this.pending = new Map();
    this._nextId = 1;
    this._rr = 0;
    this._inited = false;
  }

  _init() {
    if (this._inited || typeof Worker === 'undefined') return;
    this._inited = true;
    const ver = (typeof window !== 'undefined' && window.CACHE_VERSION) ? '?v=' + encodeURIComponent(window.CACHE_VERSION) : '';
    for (let i = 0; i < this.size; i++) {
      try {
        const w = new Worker('engine/asset-worker.js' + ver);
        w.onmessage = (e) => {
          const { id, ok, error, ...rest } = e.data;
          const job = this.pending.get(id);
          if (!job) return;
          this.pending.delete(id);
          if (ok) job.resolve(rest);
          else job.reject(new Error(error || 'Error en AssetWorker'));
        };
        w.onerror = (err) => {
          globalThis.Logger?.warn('[AssetWorkerPool] Error en worker:', err.message);
        };
        this.workers.push(w);
      } catch (e) {
        break;
      }
    }
  }

  _run(type, url) {
    this._init();
    if (this.workers.length === 0) {
      return fetch(url).then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status} al cargar ${url}`);
        if (type === 'json') return { data: await r.json() };
        const buf = await r.arrayBuffer();
        if (type === 'glb') {
          const dv = new DataView(buf);
          let offset = 12, gltf = null, binOffset = 0, binLength = 0;
          while (offset + 8 <= buf.byteLength) {
            const chunkLen = dv.getUint32(offset, true);
            const chunkType = dv.getUint32(offset + 4, true);
            const dataStart = offset + 8;
            if (chunkType === 0x4E4F534A) {
              gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, dataStart, chunkLen)));
            } else if (chunkType === 0x004E4942) {
              binOffset = dataStart;
              binLength = chunkLen;
            }
            offset = dataStart + chunkLen;
          }
          if (gltf && typeof GLBParser !== 'undefined' && GLBParser.decodeMeshoptGlbAsync) {
            return GLBParser.decodeMeshoptGlbAsync(gltf, buf, binOffset).then((d) => ({
              gltf,
              buf: d.buf,
              binOffset: d.binOffset,
              binLength: d.binLength,
            }));
          }
          return { gltf, buf, binOffset, binLength };
        }
        return { buf };
      });
    }
    const resolvedUrl =
      typeof URL !== 'undefined' && typeof location !== 'undefined'
        ? new URL(url, (typeof document !== 'undefined' && document.baseURI) || location.href).href
        : url;
    const id = this._nextId++;
    const w = this.workers[this._rr++ % this.workers.length];
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      w.postMessage({ id, type, url: resolvedUrl });
    });
  }

  loadJSON(url) {
    return this._run('json', url).then(r => r.data);
  }

  loadGLB(url) {
    return this._run('glb', url);
  }
}

const ASSET_POOL = new AssetWorkerPool();
if (typeof window !== 'undefined') {
  window.AssetWorkerPool = AssetWorkerPool;
  window.ASSET_POOL = ASSET_POOL;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { AssetWorkerPool, ASSET_POOL };
}
