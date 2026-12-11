import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

export default defineConfig({
  plugins: [solid()],
  server: {
    port: 5173,
    strictPort: true,
    // The board server holds the WebSocket rooms and the history API.
    proxy: {
      "/api": "http://127.0.0.1:8787",
      "/sync": { target: "ws://127.0.0.1:8787", ws: true },
    },
  },
});
