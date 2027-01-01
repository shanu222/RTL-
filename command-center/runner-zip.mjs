// The PC runner as one zip inside the web app, so a new PC can download it there. Only the runner's own code files.
import fs from "node:fs";
import path from "node:path";
import { zipSync } from "fflate";
const OK = /\.(mjs|js|bat|cmd|vbs|sh|txt)$|^package(-lock)?\.json$/;
export const runnerZip = (src, skip) => ({ name: "runner-zip", apply: "build", writeBundle({ dir }) {
  if (skip) { fs.rmSync(path.join(dir, "globe"), { recursive: true, force: true }); return; } // the globe is only for the web
  const files = {};
  const add = (d, to) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) if (f.isFile() && OK.test(f.name)) files[`${to}/${f.name}`] = new Uint8Array(fs.readFileSync(path.join(d, f.name))); };
  add(src, "PC Runner"); add(path.join(src, "rb"), "PC Runner/rb");
  fs.writeFileSync(path.join(dir, "RTL-PC-Runner.zip"), zipSync(files, { level: 9 }));
} });
