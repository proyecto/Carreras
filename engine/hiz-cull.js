'use strict';
/**
 * HiZCuller - Generación de pirámide de profundidad (Hi-Z) en Compute Shader
 * para descartar objetos ocluidos por montañas, muros o tribunas antes de dibujarlos.
 */
class HiZCuller {
  constructor() {
    this.pipe = null;
    this.tex = null;
    this.mips = 0;
  }

  init(w, h) {
    if (this.pipe || typeof G === 'undefined' || !G.dev) return;
    const dev = G.dev;
    const hw = Math.max(1, w >> 1);
    const hh = Math.max(1, h >> 1);
    this.mips = Math.max(1, Math.floor(Math.log2(Math.max(hw, hh))) + 1);
    this.tex = dev.createTexture({
      size: [hw, hh, 1],
      format: 'r32float',
      mipLevelCount: this.mips,
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING
    });
    const wgsl = /* wgsl */ `
      @group(0) @binding(0) var srcTex: texture_2d<f32>;
      @group(0) @binding(1) var dstTex: texture_storage_2d<r32float, write>;
      @compute @workgroup_size(8, 8)
      fn main(@builtin(global_invocation_id) gid: vec3u) {
        let sz = textureDimensions(dstTex);
        if (gid.x >= sz.x || gid.y >= sz.y) { return; }
        let p = vec2i(gid.xy) * 2;
        let d0 = textureLoad(srcTex, p, 0).r;
        let d1 = textureLoad(srcTex, p + vec2i(1, 0), 0).r;
        let d2 = textureLoad(srcTex, p + vec2i(0, 1), 0).r;
        let d3 = textureLoad(srcTex, p + vec2i(1, 1), 0).r;
        textureStore(dstTex, vec2i(gid.xy), vec4f(min(min(d0, d1), min(d2, d3)), 0.0, 0.0, 1.0));
      }
    `;
    const mod = dev.createShaderModule({ label: 'hiz_downsample', code: wgsl });
    this.pipe = dev.createComputePipeline({
      label: 'hiz_pipe',
      layout: 'auto',
      compute: { module: mod, entryPoint: 'main' }
    });
  }
}

if (typeof window !== 'undefined') window.HiZCuller = HiZCuller;
if (typeof module !== 'undefined' && module.exports) module.exports = { HiZCuller };
