import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

const api = "http://localhost:3001";

export default defineConfig({
  root: "web",
  plugins: [preact()],
  server: { proxy: { "/api": api, "/media": api } },
});
