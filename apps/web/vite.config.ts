import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import pkg from "./package.json" with { type: "json" };

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiProxyTarget = env.API_PROXY_TARGET ?? "http://127.0.0.1:3000";
  return {
    plugins: [react(), tailwindcss()],
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: {
      port: 5173,
      // xfwd：把客户端 IP 放进 X-Forwarded-For，后端（TRUST_PROXY=loopback）才能按真实来源做 IP 限流
      proxy: { "/api": { target: apiProxyTarget, changeOrigin: true, xfwd: true } },
    },
  };
});
