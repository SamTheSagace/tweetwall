import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// 127.0.0.1, not localhost: on Windows "localhost" can resolve to IPv6 and miss the API.
const api = "http://127.0.0.1:3001";

export default defineConfig({
  root: "web",
  plugins: [preact()],
  server: { proxy: { "/api": api, "/media": api } },
});
