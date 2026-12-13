import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// preview 모드: 단일 HTML(file:// 로 열어 시각 검수용). 기본: Tauri 번들용 dist.
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === "preview" ? [viteSingleFile()] : [])],
  base: "./",
  clearScreen: false,
  server: { port: 5190, strictPort: true },
  build: { outDir: mode === "preview" ? "dist-preview" : "dist", target: "es2022" },
  test: { globals: true, environment: "node", include: ["tests/**/*.test.ts"] },
}));
