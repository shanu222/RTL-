// Plain text out of Office files (docx, xlsx, pptx) and a list of what is inside a zip, so the team can read what
// Shahnawaz attaches in the talk screen. PDFs, images and text files are read directly by Claude.
import fs from "node:fs";
import path from "node:path";

const un = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
const strip = (xml, para) => un(xml.replace(new RegExp(`</${para}>`, "g"), "\n").replace(/<w:tab\/>/g, "\t").replace(/<[^>]+>/g, "")).replace(/\n{3,}/g, "\n\n").trim();

export async function officeText(file) {
  const ext = path.extname(file).toLowerCase();
  if (![".docx", ".xlsx", ".pptx", ".zip"].includes(ext)) return null;
  if (fs.statSync(file).size > (ext === ".zip" ? 300e6 : 60e6)) return ext === ".zip" ? "(large zip: unzip it in a job to see inside)" : null;
  const { unzipSync, strFromU8 } = await import("fflate"), buf = new Uint8Array(fs.readFileSync(file));
  if (ext === ".zip") { const names = []; unzipSync(buf, { filter: (f) => { names.push(`${f.name} (${f.originalSize} bytes)`); return false; } }); return `Files in this zip (${names.length}):\n${names.slice(0, 400).join("\n")}`; }
  const want = { ".docx": /^word\/(document|header\d*|footer\d*)\.xml$/, ".xlsx": /^xl\/(sharedStrings|workbook|worksheets\/sheet\d+)\.xml$/, ".pptx": /^ppt\/slides\/slide\d+\.xml$/ }[ext];
  const z = unzipSync(buf, { filter: (f) => want.test(f.name) }), get = (n) => (z[n] ? strFromU8(z[n]) : "");
  if (ext === ".docx") return strip(get("word/document.xml"), "w:p");
  const num = (n) => Number(n.match(/\d+/)?.[0] || 0);
  if (ext === ".pptx") return Object.keys(z).sort((a, b) => num(a) - num(b)).map((n) => `--- Slide ${num(n)} ---\n${strip(get(n), "a:p")}`).join("\n");
  const shared = [...get("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => un(m[1].replace(/<[^>]+>/g, "")));
  const names = [...get("xl/workbook.xml").matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => un(m[1]));
  return Object.keys(z).filter((n) => n.includes("worksheets")).sort((a, b) => num(a) - num(b)).map((n, i) => `--- ${names[i] || `Sheet ${i + 1}`} ---\n${[...get(n).matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].slice(0, 3000).map((r) =>
    [...r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => { const v = c[2]?.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? c[2]?.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? ""; return /t="s"/.test(c[1]) ? shared[Number(v)] ?? "" : un(v); }).join(" | ")).join("\n")}`).join("\n");
}
