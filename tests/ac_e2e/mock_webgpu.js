"use strict";

function createMockWebGPU(errors) {
  const drawStats = {
    zeroIndexDraws: 0,
    zeroVertexDraws: 0,
    totalDrawIndexed: 0,
    totalTrianglesDrawn: 0,
    passCount: {},
    byPass: {},
  };

  class MockGPUBuffer {
    constructor(desc) {
      this.size = desc.size || 64;
      this.usage = desc.usage || 0;
      this._buf = desc.mappedAtCreation ? new ArrayBuffer(this.size) : null;
    }
    getMappedRange() {
      if (!this._buf) this._buf = new ArrayBuffer(this.size);
      return this._buf;
    }
    mapAsync() {
      if (!this._buf) this._buf = new ArrayBuffer(this.size);
      return Promise.resolve();
    }
    unmap() {
      if (this.size > 65536) this._buf = null;
    }
    destroy() {
      this._buf = null;
    }
  }

  class MockGPUTextureView {
    constructor(tex, desc) {
      this._tex = tex;
      this._desc = desc || {};
    }
  }

  class MockGPUTexture {
    constructor(desc) {
      this.size = desc.size || [1, 1, 1];
      this.width = Array.isArray(desc.size)
        ? desc.size[0]
        : desc.size.width || 1;
      this.height = Array.isArray(desc.size)
        ? desc.size[1]
        : desc.size.height || 1;
      this.format = desc.format || "rgba8unorm";
      this.usage = desc.usage || 0;
      this.mipLevelCount = desc.mipLevelCount || 1;
    }
    createView(desc) {
      return new MockGPUTextureView(this, desc);
    }
    destroy() {}
  }

  const metrics = {
    compiledShaders: 0,
    invalidShaders: 0,
    bcTexturesCreated: 0,
    rgbaFallbackTexturesCreated: 0,
  };

  function makeMockPassEncoder(label) {
    const key = label || "unnamed";
    if (!drawStats.byPass[key]) {
      drawStats.byPass[key] = { indexed: 0, nonIndexed: 0, indices: 0 };
    }
    return {
      setPipeline() {},
      setBindGroup() {},
      setVertexBuffer() {},
      setIndexBuffer() {},
      setScissorRect() {},
      setViewport() {},
      draw(vertexCount, instanceCount = 1) {
        if (
          !vertexCount ||
          vertexCount <= 0 ||
          !instanceCount ||
          instanceCount <= 0
        ) {
          drawStats.zeroVertexDraws++;
        }
        drawStats.byPass[key].nonIndexed++;
      },
      drawIndexed(indexCount, instanceCount = 1) {
        if (
          !indexCount ||
          indexCount <= 0 ||
          !instanceCount ||
          instanceCount <= 0
        ) {
          drawStats.zeroIndexDraws++;
        }
        drawStats.totalDrawIndexed++;
        drawStats.totalTrianglesDrawn +=
          Math.floor(indexCount / 3) * instanceCount;
        drawStats.byPass[key].indexed++;
        drawStats.byPass[key].indices += indexCount;
      },
      end() {},
    };
  }

  function createMockDevice(hasBC = true) {
    return {
      features: new Set(
        hasBC
          ? [
              "float32-filterable",
              "rg11b10ufloat-renderable",
              "texture-compression-bc",
            ]
          : ["float32-filterable", "rg11b10ufloat-renderable"],
      ),
      limits: {
        maxColorAttachmentBytesPerSample: 64,
        maxSampledTexturesPerShaderStage: 24,
        maxBufferSize: 1073741824,
        maxTextureDimension2D: 8192,
      },
      addEventListener() {},
      createBuffer(desc) {
        return new MockGPUBuffer(desc);
      },
      createTexture(desc) {
        const tex = new MockGPUTexture(desc);
        // Validación equivalente a Dawn/Chrome (CreateTexture)
        const w = tex.width,
          h = tex.height;
        const maxMips = 1 + Math.floor(Math.log2(Math.max(1, w, h)));
        const fmt = tex.format;
        const isBC = fmt.startsWith("bc");
        let err = null;
        if (!(w >= 1 && h >= 1)) err = `Texture size inválido (${w}x${h})`;
        else if (w > 8192 || h > 8192)
          err = `Texture size ${w}x${h} supera maxTextureDimension2D`;
        else if (!(tex.mipLevelCount >= 1) || tex.mipLevelCount > maxMips)
          err = `Texture mip level count (${tex.mipLevelCount}) exceeds the maximum (${maxMips}) for its size (${w}x${h})`;
        else if (isBC && !hasBC)
          err = `Formato ${fmt} sin feature texture-compression-bc`;
        else if (isBC && (w & 3 || h & 3))
          err = `Formato ${fmt} requiere dimensiones múltiplo de 4 (${w}x${h})`;
        if (err) {
          tex._invalid = true;
          errors.push("GPU: " + err);
        }
        if (isBC) metrics.bcTexturesCreated++;
        else if (fmt === "rgba8unorm-srgb" && w > 4)
          metrics.rgbaFallbackTexturesCreated++;
        return tex;
      },
      createSampler() {
        return {};
      },
      createBindGroupLayout(desc) {
        return { _entries: desc ? desc.entries : [] };
      },
      createPipelineLayout() {
        return {};
      },
      createBindGroup(desc) {
        return { _entries: desc ? desc.entries : [] };
      },
      createShaderModule({ code, label }) {
        metrics.compiledShaders++;
        let depth = 0;
        for (let i = 0; i < code.length; i++) {
          if (code[i] === "{") depth++;
          else if (code[i] === "}") depth--;
          if (depth < 0) {
            metrics.invalidShaders++;
            break;
          }
        }
        if (depth !== 0 || code.includes("#include")) metrics.invalidShaders++;
        return {
          label,
          getCompilationInfo: () => Promise.resolve({ messages: [] }),
        };
      },
      createRenderPipeline(desc) {
        return {
          label: desc.label,
          getBindGroupLayout: () => ({}),
        };
      },
      createRenderPipelineAsync(desc) {
        return Promise.resolve({
          label: desc.label,
          getBindGroupLayout: () => ({}),
        });
      },
      createComputePipeline() {
        return { getBindGroupLayout: () => ({}) };
      },
      createQuerySet() {
        return { destroy() {} };
      },
      createCommandEncoder() {
        return {
          beginRenderPass(desc) {
            const label = desc && desc.label ? desc.label : "pass";
            drawStats.passCount[label] = (drawStats.passCount[label] || 0) + 1;
            return makeMockPassEncoder(
              label,
            );
          },
          beginComputePass() {
            return {
              setPipeline() {},
              setBindGroup() {},
              dispatchWorkgroups() {},
              end() {},
            };
          },
          copyBufferToBuffer() {},
          copyTextureToBuffer() {},
          resolveQuerySet() {},
          finish() {
            return {};
          },
        };
      },
      queue: {
        writeBuffer() {},
        writeTexture(dst, data, layout, size) {
          const tex = dst && dst.texture;
          if (!tex) return errors.push("GPU: writeTexture sin textura");
          if (tex._invalid)
            return errors.push(
              "GPU: [Invalid Texture] is invalid due to a previous error (writeTexture)",
            );
          const mip = dst.mipLevel || 0;
          if (mip >= tex.mipLevelCount)
            return errors.push(
              `GPU: writeTexture mipLevel ${mip} >= mipLevelCount ${tex.mipLevelCount}`,
            );
          const sw = Array.isArray(size) ? size[0] : size.width;
          const sh = Array.isArray(size) ? size[1] || 1 : size.height || 1;
          const mw = Math.max(1, tex.width >> mip),
            mh = Math.max(1, tex.height >> mip);
          const isBC = tex.format.startsWith("bc");
          const pw = isBC ? (mw + 3) & ~3 : mw,
            ph = isBC ? (mh + 3) & ~3 : mh;
          if (sw > pw || sh > ph)
            return errors.push(
              `GPU: writeTexture fuera de límites (${sw}x${sh} > ${mw}x${mh} mip ${mip})`,
            );
          if (isBC && (sw & 3 || sh & 3))
            return errors.push(
              `GPU: writeTexture BC con tamaño no múltiplo de 4 (${sw}x${sh})`,
            );
          const bpr = layout && layout.bytesPerRow;
          const rowBytes = isBC
            ? (sw >> 2) * (tex.format.startsWith("bc1") ? 8 : 16)
            : sw * 4;
          const rows = isBC ? sh >> 2 : sh;
          if (bpr < rowBytes)
            return errors.push(`GPU: bytesPerRow ${bpr} < ${rowBytes}`);
          const need = (layout.offset || 0) + bpr * (rows - 1) + rowBytes;
          if (data.byteLength < need)
            return errors.push(
              `GPU: writeTexture datos insuficientes (${data.byteLength} < ${need})`,
            );
        },
        copyExternalImageToTexture(src, dst) {
          if (dst && dst.texture && dst.texture._invalid)
            errors.push(
              "GPU: [Invalid Texture] is invalid due to a previous error (copyExternalImageToTexture)",
            );
        },
        submit() {},
        onSubmittedWorkDone: () => Promise.resolve(),
      },
    };
  }


  return { drawStats, metrics, createMockDevice, MockGPUBuffer, MockGPUTexture };
}

module.exports = { createMockWebGPU };
