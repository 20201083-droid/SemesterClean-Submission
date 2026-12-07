import { defineConfig } from "vite";
export default defineConfig({
  // Keep build output isolated; retaining hashed old assets avoids Windows
  // file-handle contention while a local preview is open.
  build: {
    outDir: "dist/web",
    emptyOutDir: false,
    rollupOptions: {
      input: {
        main: "index.html",
        cinematic: "experiments/cinematic-3d/index.html",
        cinematicV2: "experiments/cinematic-3d-v2/index.html",
      },
      output: {
        manualChunks: {
          three: [
            "three",
            "three/addons/controls/OrbitControls.js",
            "three/addons/renderers/CSS2DRenderer.js",
          ],
          icons: ["lucide"],
        },
      },
    },
  },
});
