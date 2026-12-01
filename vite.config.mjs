import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  publicDir: false,
  server: {
    port: 8080,
    strictPort: false,
    open: false,
  },
  preview: {
    port: 8080,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
});
