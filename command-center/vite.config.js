import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
// Reuses the Record Book's own vault, crypto, schema and fix-guide code (one source of truth).
export default defineConfig({
  base: "./",
  plugins: [react()],
  resolve: { alias: { "@rb": fileURLToPath(new URL("../client/src", import.meta.url)) } },
  server: { fs: { allow: [".."] } },
});
