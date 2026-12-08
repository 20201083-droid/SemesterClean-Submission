import { defineConfig } from "vite";
export default defineConfig({
  server: {
    watch: {
      // QA databases, scripts and captures must never reload an active service UI.
      ignored: [
        "**/qa-output/**",
        "**/qa/screenshots/**",
        "**/qa/videos/**",
        "**/test-results/**",
        "**/playwright-report/**",
      ],
    },
    proxy: {
      "/api": process.env.SEMESTERCLEAN_API_TARGET || "http://127.0.0.1:8000",
    },
  },
  preview: {
    proxy: {
      "/api": process.env.SEMESTERCLEAN_API_TARGET || "http://127.0.0.1:8000",
    },
  },
  // Keep build output isolated; retaining hashed old assets avoids Windows
  // file-handle contention while a local preview is open.
  build: {
    outDir: "dist/web",
    emptyOutDir: false,
    rollupOptions: {
      input: {
        main: "index.html",
        demo: "demo.html",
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
