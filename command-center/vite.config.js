import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { runnerZip } from "./runner-zip.mjs";
// Reuses the Record Book's own vault, crypto, schema and fix-guide code (one source of truth).
export default defineConfig({
  base: "./",
  plugins: [react(), runnerZip(fileURLToPath(new URL("../runner", import.meta.url)), process.env.NO_ZIP)],
  resolve: { alias: { "@rb": fileURLToPath(new URL("../client/src", import.meta.url)) } },
  server: { fs: { allow: [".."] } },
});
