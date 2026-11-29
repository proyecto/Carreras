'use strict';
/**
 * GpuCuller - Frustum & Distance Culling en GPU mediante Compute Shader + drawIndexedIndirect.
 * Evalúa esferas envolventes (x, y, z, rad) en paralelo (@workgroup_size(64))
 * y escribe instanceCount = 1 o 0 en un buffer GPUBufferUsage.INDIRECT.
 */
class GpuCuller {
  constructor(maxRanges = 4096) {
    this.maxRanges = maxRanges;
    this.pipe = null;
    this.sphereBuf = null;
    this.indirectBuf = null;
    this.uniformBuf = null;
    this.bg = null;
    this._uData = new Float32Array(28); // 6 planos (vec4 x 6 = 24) + camPos/count (vec4 = 4)
  }

  init() {
    if (this.pipe || typeof G === 'undefined' || !G.dev) return;
    const dev = G.dev;
    const wgsl = /* wgsl */ `
      struct CullParams {
        planes: array<vec4f, 6>,
        camPosCount: vec4f, // xyz = camPos, w = rangeCount
      };
      struct RangeSphere {
        sphere: vec4f, // xyz = center, w = radius
        meta: vec4u,   // x = indexCount, y = firstIndex, z = maxDistBits, w = flags
      };
      struct DrawIndirectArgs {
        indexCount: u32,
        instanceCount: u32,
        firstIndex: u32,
        baseVertex: i32,
        firstInstance: u32,
      };
      @group(0) @binding(0) var<uniform> params: CullParams;
      @group(0) @binding(1) var<storage, read> ranges: array<RangeSphere>;
      @group(0) @binding(2) var<storage, read_write> draws: array<DrawIndirectArgs>;

      @compute @workgroup_size(64)
      fn main(@builtin(global_invocation_id) gid: vec3u) {
        let idx = gid.x;
        let count = u32(params.camPosCount.w);
        if (idx >= count) { return; }
        let r = ranges[idx];
        let c = r.sphere.xyz;
        let rad = r.sphere.w;
        var vis = 1u;
        for (var i = 0u; i < 6u; i++) {
          let p = params.planes[i];
          if (dot(p.xyz, c) + p.w < -rad) { vis = 0u; break; }
        }
        if (vis == 1u) {
          let d = c - params.camPosCount.xyz;
          let maxD = bitcast<f32>(r.meta.z) + rad;
          if (dot(d, d) > maxD * maxD) { vis = 0u; }
        }
        draws[idx].indexCount = r.meta.x;
        draws[idx].instanceCount = vis;
        draws[idx].firstIndex = r.meta.y;
        draws[idx].baseVertex = 0;
        draws[idx].firstInstance = 0u;
      }
    `;
    const mod = dev.createShaderModule({ label: 'gpu_cull', code: wgsl });
    this.pipe = dev.createComputePipeline({
      label: 'gpu_cull_pipe',
      layout: 'auto',
      compute: { module: mod, entryPoint: 'main' }
    });
    this.uniformBuf = dev.createBuffer({ size: 28 * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sphereBuf = dev.createBuffer({ size: this.maxRanges * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.indirectBuf = dev.createBuffer({
      size: this.maxRanges * 20,
      usage: GPUBufferUsage.INDIRECT | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
    });
    this.bg = dev.createBindGroup({
      layout: this.pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuf } },
        { binding: 1, resource: { buffer: this.sphereBuf } },
        { binding: 2, resource: { buffer: this.indirectBuf } }
      ]
    });
  }

  uploadRanges(ranges) {
    this.init();
    if (!this.sphereBuf || !ranges || !ranges.length) return 0;
    const n = Math.min(ranges.length, this.maxRanges);
    const buf = new ArrayBuffer(n * 32);
    const f32 = new Float32Array(buf);
    const u32 = new Uint32Array(buf);
    for (let i = 0; i < n; i++) {
      const r = ranges[i];
      const o = i * 8;
      f32[o] = r.x; f32[o + 1] = r.y; f32[o + 2] = r.z; f32[o + 3] = r.rad;
      u32[o + 4] = r.count; u32[o + 5] = r.first;
      f32[o + 6] = r.maxDist || 1e9;
      u32[o + 7] = r.flags || 7;
    }
    G.dev.queue.writeBuffer(this.sphereBuf, 0, buf);
    return n;
  }

  dispatch(enc, planes, cx, cy, cz, count) {
    if (!this.pipe || !count) return;
    const u = this._uData;
    for (let i = 0; i < 24 && i < planes.length; i++) u[i] = planes[i];
    u[24] = cx; u[25] = cy; u[26] = cz; u[27] = count;
    G.dev.queue.writeBuffer(this.uniformBuf, 0, u);
    const pass = enc.beginComputePass({ label: 'gpu_cull' });
    pass.setPipeline(this.pipe);
    pass.setBindGroup(0, this.bg);
    pass.dispatchWorkgroups(Math.ceil(count / 64));
    pass.end();
  }
}

if (typeof window !== 'undefined') window.GpuCuller = GpuCuller;
if (typeof module !== 'undefined' && module.exports) module.exports = { GpuCuller };
