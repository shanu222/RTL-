// Draws a certificate as a 1600 × 1130 picture, on this device. It says plainly that the holder is an AI agent.
import { weekText } from "./perf.js";
const W = 1600, H = 1130, NAVY = "#0a2233", TEAL = "#0f9d8c", INK = "#14303f", SOFT = "#5b7482";
const load = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
function wrap(g, t, x, y, max, line) { let row = ""; for (const w of t.split(" ")) { const n = row ? `${row} ${w}` : w; if (g.measureText(n).width > max && row) { g.fillText(row, x, y); y += line; row = w; } else row = n; } g.fillText(row, x, y); return y + line; }
const fit = (g, t, max, size, font) => { do { g.font = font(size); size -= 2; } while (g.measureText(t).width > max && size > 24); };
// Fine interlaced lines, like on a bank note.
function weave(g, x0, x1, color, seed) {
  g.strokeStyle = color; g.lineWidth = 1.1; const mid = (x0 + x1) / 2, amp = (x1 - x0) / 2;
  for (let k = 0; k < 26; k++) { g.beginPath(); for (let y = -10; y <= H + 10; y += 6) { const a = Math.sin(y / 92 + k * .24 + seed) * Math.cos(y / 231 + k * .09), x = mid + a * amp * .96; y < 0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }
}
export async function drawCertificate(c) {
  const el = document.createElement("canvas"); el.width = W; el.height = H; const g = el.getContext("2d"), logo = await load("./rtl-logo.png");
  const serif = (s) => `600 ${s}px "Playfair Display", Georgia, "Noto Serif", "Times New Roman", serif`, sans = (s, w = 400) => `${w} ${s}px "Segoe UI", Roboto, system-ui, sans-serif`;
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, H);
  // Left band
  g.fillStyle = NAVY; g.fillRect(0, 0, 420, H); g.save(); g.beginPath(); g.rect(0, 0, 420, H); g.clip(); g.globalAlpha = .34; weave(g, 20, 400, "#2dd4bf", 0); g.restore();
  g.fillStyle = TEAL; g.fillRect(420, 0, 10, H);
  // Logo on a clean disc
  g.fillStyle = NAVY; g.beginPath(); g.arc(210, 250, 128, 0, 7); g.fill(); g.strokeStyle = "#2dd4bf"; g.lineWidth = 3; g.stroke();
  if (logo) { const s = 190 / Math.max(logo.width, logo.height), w = logo.width * s, h = logo.height * s; g.save(); g.beginPath(); g.arc(210, 250, 118, 0, 7); g.clip(); g.drawImage(logo, 210 - w / 2, 250 - h / 2, w, h); g.restore(); }
  // Seal with the score
  const sx = 210, sy = 800, R = 130; g.fillStyle = "#f3c969"; g.beginPath(); for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2, r = i % 2 ? R : R - 11; g.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); } g.closePath(); g.fill();
  g.fillStyle = NAVY; g.beginPath(); g.arc(sx, sy, R - 24, 0, 7); g.fill(); g.textAlign = "center"; g.fillStyle = "#ffffff"; g.font = serif(76); g.fillText(String(c.score ?? ""), sx, sy + 16); g.font = sans(20, 500); g.fillStyle = "#f3c969"; g.fillText("score of 100", sx, sy + 52);
  // Text
  const x = 520, max = W - x - 110; g.textAlign = "left"; g.fillStyle = SOFT; g.font = sans(28); g.fillText("Resilience Technologies Labs presents this certificate for", x, 190);
  g.fillStyle = TEAL; fit(g, c.title, max, 74, serif); g.fillText(c.title, x, 280);
  g.fillStyle = SOFT; g.font = sans(28); g.fillText("to", x, 372);
  g.fillStyle = INK; fit(g, c.name, max, 132, serif); g.fillText(c.name, x, 500);
  g.fillStyle = INK; fit(g, `${c.role}, Virtual Employee`, max, 36, (s) => sans(s, 600)); g.fillText(`${c.role}, Virtual Employee`, x, 566);
  g.strokeStyle = "#cfdde3"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 610); g.lineTo(x + max, 610); g.stroke();
  g.fillStyle = INK; g.font = sans(33); const pct = Math.round((c.done / Math.max(1, c.done + c.failed)) * 100);
  wrap(g, `For completing ${c.done} ${c.done === 1 ? "task" : "tasks"} with a ${pct}% success rate${c.files ? ` and delivering ${c.files} ${c.files === 1 ? "file" : "files"}` : ""} in the week of ${weekText(c.week)}.`, x, 674, max, 48);
  g.fillStyle = INK; g.font = serif(40); g.fillText("Shahnawaz", x, 900); g.strokeStyle = INK; g.beginPath(); g.moveTo(x, 922); g.lineTo(x + 330, 922); g.stroke(); g.font = sans(24); g.fillStyle = SOFT; g.fillText("Founder and Chief Executive", x, 958);
  const d = new Date(c.at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); g.fillStyle = INK; g.font = serif(32); g.fillText(d, x + 470, 900); g.beginPath(); g.moveTo(x + 470, 922); g.lineTo(x + 800, 922); g.stroke(); g.font = sans(24); g.fillStyle = SOFT; g.fillText(`Certificate no. ${c.no}`, x + 470, 958);
  g.font = sans(22); g.fillText(`${c.name} is an AI agent working for Resilience Technologies Labs, not a person.`, x, 1050);
  return new Promise((r) => el.toBlob(r, "image/jpeg", .93));
}
