import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5173",
    viewport: { width: 1440, height: 1000 },
    launchOptions: { args: ["--use-angle=swiftshader", "--enable-webgl"] },
  },
  webServer: [
    {
      command: "npm run dev -- --port 5173 --strictPort",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: true,
    },
    {
      command:
        '"' +
        root +
        '/.venv/Scripts/python.exe" -m uvicorn backend.app:create_app --factory --host 127.0.0.1 --port 8001',
      cwd: root,
      env: {
        SEMESTERCLEAN_DATA_DIR:
          root + "/prototype/qa-output/real-service-test-" + Date.now(),
        SEMESTERCLEAN_SCAN_INTERVAL: "0.2",
        GROQ_API_KEY: "",
        OPENAI_API_KEY: "",
      },
      url: "http://127.0.0.1:8001/api/health",
      reuseExistingServer: false,
    },
    {
      command: "npm run dev -- --port 5175 --strictPort",
      env: { SEMESTERCLEAN_API_TARGET: "http://127.0.0.1:8001" },
      url: "http://127.0.0.1:5175",
      reuseExistingServer: false,
    },
  ],
});
