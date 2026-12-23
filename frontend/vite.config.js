import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
export default defineConfig(({ mode }) => {
  const { VITE_API_URL } = loadEnv(mode, process.cwd());
  const backend = new URL(VITE_API_URL || "/api", "http://127.0.0.1:5000");
  return {
    plugins: [react()],
    server: {
      ...(mode === "phone" && {
        host: "192.168.29.27", port: 5443, strictPort: true,
        https: {
          key: readFileSync("../.local-https/server.key"),
          cert: readFileSync("../.local-https/server.crt")
        }
      }),
      fs: { allow: [".", "../shared"] },
      proxy: {
        "/api": {
          target: backend.origin,
          changeOrigin: true,
          rewrite: path => path.replace(/^\/api/, backend.pathname.replace(/\/$/, ""))
        }
      }
    }
  };
});
