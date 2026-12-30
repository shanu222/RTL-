import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { DEPTS } from "./team.js";

// RTL headquarters in real 3D (web version only). Outside: the RTL tower from the front (behind the login).
// Inside: one office floor — the CEO's glass office at the front, one glass-walled room per department, every team
// member at their own desk (screen glowing and typing while they work, dimmed while resting). The camera flies to
// your office after you unlock, and "take me to <department / person>" (buttons, voice or typing) flies there.
// Click a person to talk to them. Everything is drawn in code; no outside models or images.

const ZONE_W = 15, ZONE_D = 13;
const ZONE_POS = [[-24, -15], [-8, -15], [8, -15], [24, -15], [-24, 1], [-8, 1], [8, 1], [24, 1]];
const DEPT_COLOR = { web: 0x38bdf8, app: 0x22c55e, maint: 0xf59e0b, video: 0xf472b6, marketing: 0xa78bfa, company: 0x14b8a6, office: 0xfb923c, custom: 0x94a3b8 };

function textSprite(text, { color = "#e6f1f8", bg = "rgba(7,21,33,.85)", size = 44, border = "#2dd4bf" } = {}) {
  const c = document.createElement("canvas"), g = c.getContext("2d");
  g.font = `700 ${size}px system-ui, sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + 40, h = size + 28;
  c.width = w; c.height = h; g.font = `700 ${size}px system-ui, sans-serif`;
  g.fillStyle = bg; g.strokeStyle = border; g.lineWidth = 4;
  g.beginPath(); g.roundRect(2, 2, w - 4, h - 4, 18); g.fill(); g.stroke();
  g.fillStyle = color; g.textBaseline = "middle"; g.fillText(text, 20, h / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true }));
  s.scale.set(w / 150, h / 150, 1); return s;
}
function floorText(text, color) {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 160; const g = c.getContext("2d");
  g.font = "800 92px system-ui, sans-serif"; g.fillStyle = color; g.textBaseline = "middle"; g.fillText(text, 20, 84);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.25), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; return m;
}
function windowsTexture(cols, rows, seed = 1) {
  const c = document.createElement("canvas"); c.width = cols * 16; c.height = rows * 22; const g = c.getContext("2d");
  g.fillStyle = "#0a2233"; g.fillRect(0, 0, c.width, c.height);
  let r = seed; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const lit = rnd() > 0.38; g.fillStyle = lit ? (rnd() > 0.7 ? "#fde68a" : "#7dd3fc") : "#12354a";
    g.fillRect(x * 16 + 2, y * 22 + 3, 12, 16);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); } return t;
}
// Oak planks, office carpet, a code editor on screen, a night sky.
const woodTex = () => canvasTex(512, 512, (g, w, h) => {
  for (let y = 0; y < 8; y++) { const off = (y % 2) * 128;
    for (let x = -1; x < 3; x++) { const l = 52 + Math.random() * 14; g.fillStyle = `hsl(32 ${38 + Math.random() * 8}% ${l}%)`; g.fillRect(x * 256 + off, y * 64, 256, 64);
      g.strokeStyle = "rgba(60,35,15,.25)"; for (let k = 0; k < 6; k++) { g.beginPath(); const yy = y * 64 + 8 + k * 9 + Math.random() * 3; g.moveTo(x * 256 + off, yy); g.bezierCurveTo(x * 256 + off + 80, yy + 4, x * 256 + off + 170, yy - 4, x * 256 + off + 256, yy); g.stroke(); }
      g.strokeStyle = "rgba(40,22,10,.55)"; g.strokeRect(x * 256 + off, y * 64, 256, 64); } }
}, [10, 8]);
const carpetTex = (hex) => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = hex; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() > .5 ? "255,255,255" : "0,0,0"},${Math.random() * .07})`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
}, [4, 4]);
const codeTex = (accent) => canvasTex(256, 160, (g, w, h) => {
  g.fillStyle = "#0b1220"; g.fillRect(0, 0, w, h); g.fillStyle = "#111a2e"; g.fillRect(0, 0, 44, h); g.fillStyle = "#1e293b"; g.fillRect(0, 0, w, 12);
  const cols = [accent, "#93c5fd", "#fca5a5", "#86efac", "#e2e8f0", "#fde68a"];
  for (let y = 18; y < h - 4; y += 9) { let x = 52 + (Math.random() * 3 | 0) * 10; while (x < w - 20 && Math.random() > .18) { const l = 8 + Math.random() * 36; g.fillStyle = cols[Math.random() * cols.length | 0]; g.fillRect(x, y, l, 4); x += l + 5; } }
});
const skyTex = () => canvasTex(16, 512, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#020617"); gr.addColorStop(.55, "#0b2340"); gr.addColorStop(.8, "#164e63"); gr.addColorStop(1, "#f59e0b"); g.fillStyle = gr; g.fillRect(0, 0, w, h); });

// Pakistan flag: white band at the hoist, dark green field with a white crescent and star.
function drawFlag(x, X, Y, W, H) {
  x.fillStyle = "#ffffff"; x.fillRect(X, Y, W * 0.25, H); x.fillStyle = "#01411c"; x.fillRect(X + W * 0.25, Y, W * 0.75, H);
  const cx = X + W * 0.625, cy = Y + H / 2, r = H * 0.3;
  x.fillStyle = "#ffffff"; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  x.fillStyle = "#01411c"; x.beginPath(); x.arc(cx + r * 0.32, cy - r * 0.22, r * 0.86, 0, Math.PI * 2); x.fill();
  const sx = cx + r * 0.55, sy = cy - r * 0.45, R = r * 0.32; x.fillStyle = "#ffffff"; x.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5 + 0.35, rr = i % 2 ? R * 0.42 : R; x.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); } x.closePath(); x.fill();
}
const LOGO = typeof Image !== "undefined" ? Object.assign(new Image(), { src: "./rtl-logo.png" }) : null;
const SKIN_EXT = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
function buildExterior() {
  const g = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.CircleGeometry(160, 48), new THREE.MeshStandardMaterial({ color: 0x07131c, roughness: .9, metalness: 0, envMapIntensity: .2 }));
  ground.receiveShadow = true;
  // Street with lane marks and lamp posts in front of the building.
  const road = new THREE.Mesh(new THREE.PlaneGeometry(320, 14), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: .6 })); road.rotation.x = -Math.PI / 2; road.position.set(0, .02, 42); g.add(road);
  for (let x = -150; x < 150; x += 10) { const m = new THREE.Mesh(new THREE.PlaneGeometry(4, .3), new THREE.MeshBasicMaterial({ color: 0xfacc15 })); m.rotation.x = -Math.PI / 2; m.position.set(x, .04, 42); g.add(m); }
  const pole = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: .8, roughness: .3 }), bulb = new THREE.MeshBasicMaterial({ color: 0xfff1c1 });
  for (let x = -60; x <= 60; x += 20) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.15, .2, 7), pole); p.position.set(x, 3.5, 34); g.add(p);
    const b = new THREE.Mesh(new THREE.SphereGeometry(.45, 12, 10), bulb); b.position.set(x, 7.1, 34); g.add(b);
    const l = new THREE.PointLight(0xffd9a0, 18, 18, 2); l.position.set(x, 6.8, 34); g.add(l); }
  ground.rotation.x = -Math.PI / 2; g.add(ground);
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(70, 0.3, 40), new THREE.MeshStandardMaterial({ color: 0x1b3445, roughness: .8 }));
  plaza.position.set(0, 0.15, 12); g.add(plaza);
  // Main tower: glass with lit windows, a podium and a crown with the RTL sign.
  const front = windowsTexture(18, 30, 7), side = windowsTexture(12, 30, 3);
  const glass = (map) => new THREE.MeshPhysicalMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: .7, metalness: .9, roughness: .08, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.4 });
  const tower = new THREE.Mesh(new THREE.BoxGeometry(26, 66, 18), [glass(side), glass(side), new THREE.MeshStandardMaterial({ color: 0x134e4a }), new THREE.MeshStandardMaterial({ color: 0x0b1d2a }), glass(front), glass(front)]);
  tower.position.set(0, 34, -8); g.add(tower);
  const fins = new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x0f766e, emissiveIntensity: .6, metalness: .8, roughness: .3 });
  for (const x of [-13.2, 13.2]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.6, 68, 0.6), fins); f.position.set(x, 35, 1.2); g.add(f); }
  const mull = new THREE.MeshStandardMaterial({ color: 0x0b1d2a, metalness: .9, roughness: .3 });
  for (let y = 2; y < 67; y += 2.2) { const b = new THREE.Mesh(new THREE.BoxGeometry(26.4, .12, .2), mull); b.position.set(0, y, 1.05); g.add(b); }
  for (let x = -12; x <= 12; x += 3) { const b = new THREE.Mesh(new THREE.BoxGeometry(.12, 66, .2), mull); b.position.set(x, 34, 1.08); g.add(b); }
  const podium = new THREE.Mesh(new THREE.BoxGeometry(40, 7, 26), new THREE.MeshStandardMaterial({ color: 0x0f2a3b, metalness: .5, roughness: .4 }));
  podium.position.set(0, 3.5, -6); g.add(podium);
  const lobby = new THREE.Mesh(new THREE.BoxGeometry(18, 5.5, 0.3), new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: .45, transparent: true, opacity: .75 }));
  lobby.position.set(0, 2.9, 7.1); g.add(lobby);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(22, 0.5, 6), fins); canopy.position.set(0, 6.4, 9.5); g.add(canopy);
  const crown = new THREE.Mesh(new THREE.BoxGeometry(28, 3, 20), new THREE.MeshStandardMaterial({ color: 0x0b1d2a, metalness: .6 }));
  crown.position.set(0, 68.5, -8); g.add(crown);
  const sign = textSprite("RTL  ·  RESILIENCE TECHNOLOGIES LABS", { color: "#2dd4bf", bg: "rgba(0,0,0,0)", border: "rgba(0,0,0,0)", size: 64 });
  sign.visible = false;
  const door = textSprite("RTL HEADQUARTERS", { color: "#ffffff", bg: "rgba(6,26,43,.92)", border: "#2dd4bf", size: 60 }); door.scale.multiplyScalar(2.2); door.position.set(0, 8.2, 12.6); g.add(door);
  // Side towers, trees and lamps.
  [[-34, 22, -18, 5], [34, 28, -20, 9], [-52, 16, -36, 11], [55, 18, -40, 13]].forEach(([x, h, z, s]) => {
    const m = glass(windowsTexture(10, Math.round(h / 2.2), s)); const b = new THREE.Mesh(new THREE.BoxGeometry(14, h, 14), m); b.position.set(x, h / 2, z); g.add(b);
  });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: .9 }), trunk = new THREE.MeshStandardMaterial({ color: 0x5b4636 });
  for (let i = 0; i < 12; i++) {
    const x = (i % 6 - 2.5) * 11, z = i < 6 ? 22 : 30;
    const t = new THREE.Mesh(new THREE.CylinderGeometry(.25, .3, 2), trunk); t.position.set(x, 1, z); g.add(t);
    const l = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 10), leaf); l.position.set(x, 3, z); g.add(l);
  }
  // Big lettering across the tower, a lit billboard, parked cars, cars on the road and people walking.
  const letters = (() => { const c = document.createElement("canvas"); c.width = 2048; c.height = 256; const x = c.getContext("2d");
    x.font = "900 122px system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
    const gold = x.createLinearGradient(0, 40, 0, 220); gold.addColorStop(0, "#fff7cc"); gold.addColorStop(.45, "#fcd34d"); gold.addColorStop(.6, "#d97706"); gold.addColorStop(1, "#fde68a");
    x.shadowColor = "#f59e0b"; x.shadowBlur = 40; x.fillStyle = gold; x.fillText("RESILIENCE TECHNOLOGIES LABS", 1024, 132);
    x.shadowBlur = 0; x.lineWidth = 3; x.strokeStyle = "#78350f"; x.strokeText("RESILIENCE TECHNOLOGIES LABS", 1024, 132); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  // Gold letters on the crown band (seen from far away) and again lower on the tower.
  const lettersMat = new THREE.MeshBasicMaterial({ map: letters, transparent: true, toneMapped: false });
  const crownSign = new THREE.Mesh(new THREE.PlaneGeometry(27.5, 3.4), lettersMat); crownSign.position.set(0, 68.5, 2.05); g.add(crownSign);
  const crownSide = new THREE.Mesh(new THREE.PlaneGeometry(19.5, 2.4), lettersMat); crownSide.position.set(14.05, 68.5, -8); crownSide.rotation.y = Math.PI / 2; g.add(crownSide);

  const sunGlow = new THREE.PointLight(0xfbbf24, 30, 30, 2); sunGlow.position.set(0, 68.5, 8); g.add(sunGlow);
  const boardCanvas = document.createElement("canvas"); boardCanvas.width = 1600; boardCanvas.height = 800;
  const board = new THREE.CanvasTexture(boardCanvas); board.colorSpace = THREE.SRGBColorSpace;
  const paintBoard = () => { const x = boardCanvas.getContext("2d");
    const gr = x.createLinearGradient(0, 0, 1600, 800); gr.addColorStop(0, "#061a2b"); gr.addColorStop(.6, "#0b3a52"); gr.addColorStop(1, "#0f766e"); x.fillStyle = gr; x.fillRect(0, 0, 1600, 800);
    for (let i = 0; i < 12; i++) { x.beginPath(); x.arc(1350, 160, 60 + i * 60, 0, Math.PI * 2); x.lineWidth = 2; x.strokeStyle = "rgba(45,212,191,.10)"; x.stroke(); }
    if (LOGO?.complete && LOGO.naturalWidth) x.drawImage(LOGO, 70, 60, 300, 300);
    x.fillStyle = "#fff"; x.font = "900 86px system-ui, sans-serif"; x.fillText("Resilience", 410, 160); x.fillText("Technologies Labs", 410, 260);
    x.font = "800 88px system-ui, sans-serif"; x.fillStyle = "#fde68a"; x.fillText("Build with us.", 410, 390);
    x.font = "500 48px system-ui, sans-serif"; x.fillStyle = "#e0f2fe"; x.fillText("Web · Apps · AI · Video · Engineering", 80, 500);
    x.fillStyle = "rgba(255,255,255,.12)"; x.fillRect(70, 560, 1460, 110);
    x.font = "700 46px system-ui, sans-serif"; x.fillStyle = "#ffffff"; x.fillText("Registered with SECP  ·  PSEB  ·  D-U-N-S", 110, 630);
    drawFlag(x, 1290, 575, 200, 80);
    x.font = "600 44px system-ui, sans-serif"; x.fillStyle = "#2dd4bf"; x.fillText("sustainablesolution360.com  ·  Islamabad, Pakistan", 80, 750);
    board.needsUpdate = true; };
  paintBoard(); if (LOGO && !LOGO.complete) LOGO.addEventListener("load", paintBoard, { once: true });
  // A big LED screen fixed on the tower front, like real headquarters.
  const bb = new THREE.Mesh(new THREE.PlaneGeometry(20, 10), new THREE.MeshBasicMaterial({ map: board, toneMapped: false }));
  bb.position.set(0, 26, 1.45); g.add(bb);
  const bbFrame = new THREE.Mesh(new THREE.BoxGeometry(20.8, 10.8, .3), new THREE.MeshStandardMaterial({ color: 0x0b0f14, metalness: .7, roughness: .3 })); bbFrame.position.set(0, 26, 1.25); g.add(bbFrame);
  const car = (color) => {
    const c = new THREE.Group(), paint = new THREE.MeshPhysicalMaterial({ color, metalness: .7, roughness: .25, clearcoat: 1, clearcoatRoughness: .05 });
    const glassM = new THREE.MeshPhysicalMaterial({ color: 0x0b1220, metalness: .2, roughness: .05, transmission: .3, transparent: true, opacity: .85 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, .75, 1.9), paint); body.position.y = .65; c.add(body);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.1, .45, 1.86), paint); nose.position.set(1.9, .55, 0); c.add(nose);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.3, .7, 1.7), glassM); cabin.position.set(-.25, 1.35, 0); c.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2, .08, 1.66), paint); roof.position.set(-.3, 1.72, 0); c.add(roof);
    const tire = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: .8 }), rim = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: .9, roughness: .2 });
    for (const [x, z] of [[1.4, .95], [1.4, -.95], [-1.4, .95], [-1.4, -.95]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(.38, .38, .28, 20), tire); w.rotation.x = Math.PI / 2; w.position.set(x, .38, z); c.add(w);
      const h = new THREE.Mesh(new THREE.CylinderGeometry(.22, .22, .3, 12), rim); h.rotation.x = Math.PI / 2; h.position.set(x, .38, z); c.add(h);
    }
    const lamp = new THREE.MeshBasicMaterial({ color: 0xfff7d6 }), tail = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    for (const z of [.65, -.65]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.05, .14, .4), lamp); l.position.set(2.46, .62, z); c.add(l); const r = new THREE.Mesh(new THREE.BoxGeometry(.05, .14, .4), tail); r.position.set(-2.21, .7, z); c.add(r); }
    c.traverse((o) => { if (o.isMesh) o.castShadow = true; }); return c;
  };
  const colors = [0x111827, 0xe5e7eb, 0x1d4ed8, 0xb91c1c, 0x374151, 0xf8fafc, 0x0f766e, 0x7c2d12];
  colors.forEach((col, i) => { const c = car(col); c.position.set(-28 + i * 8, .3, 26); c.rotation.y = Math.PI / 2; g.add(c); });
  const movers = [];
  [[0xf59e0b, 40.5, 1], [0x6366f1, 43.5, -1], [0xe5e7eb, 40.5, 1]].forEach(([col, z, d], i) => { const c = car(col); c.position.set(-120 + i * 80, 0, z); c.rotation.y = d > 0 ? 0 : Math.PI; g.add(c); movers.push({ o: c, kind: "car", d, speed: 9 + i * 2 }); });
  // People walking around the plaza: proper bodies with swinging arms and legs.
  const shirts = [0x2563eb, 0xdc2626, 0x16a34a, 0xf59e0b, 0x7c3aed, 0x0f172a, 0xdb2777, 0x0891b2, 0xf8fafc, 0x78350f];
  const pantsC = [0x1f2937, 0x1e3a8a, 0x374151, 0x111827, 0x57534e];
  for (let i = 0; i < 18; i++) {
    const p = new THREE.Group(), sh = new THREE.MeshStandardMaterial({ color: shirts[i % shirts.length], roughness: .75 });
    const skin = new THREE.MeshStandardMaterial({ color: SKIN_EXT[i % SKIN_EXT.length], roughness: .7 }), pm = new THREE.MeshStandardMaterial({ color: pantsC[i % pantsC.length], roughness: .8 });
    const shoe = new THREE.MeshStandardMaterial({ color: 0x0b0b0b });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.2, .5, 6, 10), sh); torso.position.y = 1.28; torso.scale.set(1.15, 1, .75); p.add(torso);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(.06, .07, .1, 8), skin); neck.position.y = 1.62; p.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(.13, 16, 12), skin); head.position.y = 1.78; head.scale.set(.9, 1.1, .95); p.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(.137, 16, 10, 0, Math.PI * 2, 0, Math.PI * .55), new THREE.MeshStandardMaterial({ color: [0x1c1410, 0x3b2a1e, 0x0f0f0f][i % 3] })); hair.position.y = 1.8; p.add(hair);
    const limb = (len, r, mat, y, x) => { const piv = new THREE.Group(); piv.position.set(x, y, 0); const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 8), mat); m.position.y = -len / 2 - r; piv.add(m); p.add(piv); return piv; };
    const legL = limb(.7, .08, pm, .95, -.1), legR = limb(.7, .08, pm, .95, .1);
    for (const lg of [legL, legR]) { const f = new THREE.Mesh(new THREE.BoxGeometry(.12, .07, .26), shoe); f.position.set(0, -.92, .05); lg.add(f); }
    const armL = limb(.5, .06, sh, 1.52, -.27), armR = limb(.5, .06, sh, 1.52, .27);
    for (const ar of [armL, armR]) { const h = new THREE.Mesh(new THREE.SphereGeometry(.055, 8, 6), skin); h.position.y = -.68; ar.add(h); }
    p.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    // Each person walks a loop around the plaza (an ellipse) at their own pace.
    const rx = 14 + (i % 6) * 3, rz = 2 + (i % 3) * 1.4, cz = 13 + (i % 4) * 2;
    p.position.set(0, .3, cz); g.add(p);
    movers.push({ o: p, kind: "walk", rx, rz, cz, speed: (0.05 + (i % 5) * 0.012) * (i % 2 ? 1 : -1), phase: i * 0.9, legL, legR, armL, armR });
  }
  // The RTL logo turning slowly on the roof, and on the tower front.
  const logoTex = new THREE.TextureLoader().load("./rtl-logo.png"); logoTex.colorSpace = THREE.SRGBColorSpace;
  const logoMat = new THREE.MeshBasicMaterial({ map: logoTex, transparent: true, side: THREE.DoubleSide, toneMapped: false });
  const roofLogo = new THREE.Mesh(new THREE.CircleGeometry(4.5, 48), logoMat); roofLogo.position.set(0, 76, -8); g.add(roofLogo);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, 6), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: .8 })); mast.position.set(0, 72, -8); g.add(mast);
  const frontLogo = new THREE.Mesh(new THREE.CircleGeometry(3.6, 48), logoMat); frontLogo.position.set(0, 57.5, 1.3); g.add(frontLogo);
  movers.push({ o: roofLogo, kind: "spin" });
  // Pakistan flag on a pole by the entrance.
  const fc = document.createElement("canvas"); fc.width = 600; fc.height = 400; drawFlag(fc.getContext("2d"), 0, 0, 600, 400);
  const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace;
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(.12, .15, 14), new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: .8, roughness: .3 })); flagPole.position.set(14, 7, 14); g.add(flagPole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 3, 12, 1), new THREE.MeshStandardMaterial({ map: ft, side: THREE.DoubleSide, roughness: .8 })); flag.position.set(16.3, 12.4, 14); g.add(flag);
  movers.push({ o: flag, kind: "flag", base: flag.geometry.attributes.position.array.slice() });
  g.userData.movers = movers;
  return g;
}

function desk(color) {
  const g = new THREE.Group();
  const top = new THREE.MeshStandardMaterial({ color: 0xf1ede6, roughness: .35 }), oak = new THREE.MeshStandardMaterial({ color: 0xc89b6d, roughness: .55 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: .85, roughness: .3 }), alu = new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: .9, roughness: .25 });
  const add = (m, x, y, z) => { m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  add(new THREE.Mesh(new THREE.BoxGeometry(2.4, .05, 1.2), top), 0, .75, 0);
  add(new THREE.Mesh(new THREE.BoxGeometry(2.4, .02, 1.2), oak), 0, .72, 0);
  for (const x of [-1.12, 1.12]) { add(new THREE.Mesh(new THREE.BoxGeometry(.06, .72, .06), metal), x, .36, 0); add(new THREE.Mesh(new THREE.BoxGeometry(.08, .04, 1.1), metal), x, .02, 0); }
  add(new THREE.Mesh(new THREE.BoxGeometry(.45, .55, .55), oak), .85, .3, .2); // drawers
  const screen = codeTex(`#${new THREE.Color(color).getHexString()}`);
  const screenMat = new THREE.MeshStandardMaterial({ map: screen, emissiveMap: screen, emissive: 0xffffff, emissiveIntensity: .05, roughness: .2 });
  for (const [x, ry] of [[-.5, .25], [.42, -.25]]) {
    const mon = add(new THREE.Mesh(new THREE.BoxGeometry(.78, .46, .03), [metal, metal, metal, metal, metal, screenMat]), x, 1.18, -.25);
    mon.rotation.y = ry; // the screen (back face, -z) faces the person sitting behind the desk
    add(new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .34), alu), x, .94, -.27);
    add(new THREE.Mesh(new THREE.BoxGeometry(.22, .015, .16), alu), x, .78, -.27);
  }
  add(new THREE.Mesh(new THREE.BoxGeometry(.5, .018, .16), new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: .4 })), 0, .785, -.55);
  add(new THREE.Mesh(new THREE.BoxGeometry(.07, .02, .11), new THREE.MeshStandardMaterial({ color: 0xe5e7eb })), .4, .785, -.55);
  const cup = add(new THREE.Mesh(new THREE.CylinderGeometry(.05, .045, .11, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .3 })), -.95, .83, .1);
  // Ergonomic chair: five-star base, gas lift, seat and mesh back.
  const chair = new THREE.Group(); chair.position.z = -1.0;
  const fab = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: .8 });
  for (let i = 0; i < 5; i++) { const a = new THREE.Mesh(new THREE.BoxGeometry(.04, .03, .32), metal); a.rotation.y = i * Math.PI * 2 / 5; a.position.set(Math.sin(i * 1.2566) * .14, .06, Math.cos(i * 1.2566) * .14); chair.add(a);
    const w = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 6), metal); w.position.set(Math.sin(i * 1.2566) * .29, .035, Math.cos(i * 1.2566) * .29); chair.add(w); }
  const lift = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .36), alu); lift.position.y = .26; chair.add(lift);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(.52, .08, .5), fab); seat.position.y = .47; chair.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(.5, .62, .05), new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: .9, transparent: true, opacity: .92 })); back.position.set(0, .86, -.27); back.rotation.x = -.12; chair.add(back);
  chair.traverse((o) => { if (o.isMesh) { o.castShadow = true; } }); g.add(chair);
  return { g, screenMat };
}
const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0xd9a066], HAIR = [0x1c1410, 0x2b1d14, 0x3b2a1e, 0x0f0f0f, 0x4a3426];
function person(color, letter, seed = 0) {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: SKIN[seed % SKIN.length], roughness: .65 });
  const shirt = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0x1e293b), .25), roughness: .75 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: .8 }), shoe = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: .5 });
  const hairM = new THREE.MeshStandardMaterial({ color: HAIR[seed % HAIR.length], roughness: .9 });
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
  // Seated: thighs forward on the seat, shins down, torso upright, arms reaching to the keyboard.
  for (const x of [-.1, .1]) {
    add(new THREE.CapsuleGeometry(.075, .36, 4, 8), pants, x, .52, .17, Math.PI / 2);
    add(new THREE.CapsuleGeometry(.065, .36, 4, 8), pants, x, .27, .38);
    add(new THREE.BoxGeometry(.1, .07, .22), shoe, x, .04, .44);
  }
  const torso = add(new THREE.CapsuleGeometry(.17, .34, 6, 12), shirt, 0, .88, -.02);
  torso.scale.set(1.1, 1, .7);
  add(new THREE.CylinderGeometry(.06, .07, .1, 10), skin, 0, 1.16, -.02);
  const head = add(new THREE.SphereGeometry(.13, 20, 16), skin, 0, 1.31, 0);
  head.scale.set(.9, 1.08, .95);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(.137, 20, 12, 0, Math.PI * 2, 0, Math.PI * .55), hairM); hair.position.set(0, .015, -.01); head.add(hair);
  for (const x of [-.045, .045]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.014, 8, 6), new THREE.MeshBasicMaterial({ color: 0x111111 })); e.position.set(x, .02, .118); head.add(e); }
  const armsG = new THREE.Group(); g.add(armsG);
  for (const s2 of [-1, 1]) {
    const up = new THREE.Mesh(new THREE.CapsuleGeometry(.05, .24, 4, 8), shirt); up.position.set(s2 * .23, .94, .02); up.rotation.x = .5; up.castShadow = true; armsG.add(up);
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(.045, .26, 4, 8), skin); fore.position.set(s2 * .2, .8, .24); fore.rotation.x = Math.PI / 2 - .15; fore.castShadow = true; armsG.add(fore);
  }
  g.position.z = -.95; g.rotation.y = 0; g.userData = { body: torso, head, arms: armsG };
  return g;
}

// Floor plan: a corridor down the middle and a separate walled room (with a door) for each department on both
// sides; the CEO office is its own room. Name tags show only in the room you are in, so nothing looks crowded.
const ROOM_W = 13, ROOM_D = 11, CORR = 4;
const ROOM_X = [-21, -7, 7, 21];
function buildInterior(team, ceoName) {
  const g = new THREE.Group(), people = [], zones = {}, signs = [];
  const W = 4 * ROOM_W + 4, D = 2 * ROOM_D + CORR + 2;
  const base = new THREE.Mesh(new THREE.BoxGeometry(W, 0.2, D), new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: .6 }));
  base.position.y = -0.1; base.receiveShadow = true; g.add(base);
  const corridor = new THREE.Mesh(new THREE.BoxGeometry(W - 2, 0.02, CORR), new THREE.MeshStandardMaterial({ map: woodTex(), roughness: .35 }));
  corridor.position.y = 0.01; corridor.receiveShadow = true; g.add(corridor);
  const wallM = new THREE.MeshStandardMaterial({ color: 0xf3f4f6, roughness: .85 }), trim = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: .5 });
  const WALL_H = 2.6, T = .18;
  const wall = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, WALL_H, d), wallM); m.position.set(x, WALL_H / 2, z); m.castShadow = true; m.receiveShadow = true; g.add(m);
    const t = new THREE.Mesh(new THREE.BoxGeometry(w + .01, .06, d + .01), trim); t.position.set(x, WALL_H, z); g.add(t); };
  // Outer walls (low on the front so you can see in), window wall at the back.
  wall(W, T, 0, -D / 2); wall(T, D, -W / 2, 0); wall(T, D, W / 2, 0);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(W - 1, 1.6), new THREE.MeshStandardMaterial({ map: windowsTexture(40, 2, 21), emissiveMap: windowsTexture(40, 2, 21), emissive: 0xffffff, emissiveIntensity: .35 }));
  win.position.set(0, 1.5, -D / 2 + T / 2 + .01); g.add(win);

  const depts = DEPTS.map((d) => ({ ...d, members: team.filter((a) => a.dept === d.id) })).filter((d) => d.members.length);
  const slots = [...depts.slice(0, 7).map((d) => ({ kind: "dept", d })), { kind: "ceo" }];
  slots.forEach((slot, i) => {
    const north = i < 4, cx = ROOM_X[i % 4], cz = north ? -(CORR / 2 + ROOM_D / 2) : CORR / 2 + ROOM_D / 2;
    const dir = north ? 1 : -1; // people face the corridor (and the camera looking in from it)
    const color = slot.kind === "ceo" ? 0xf59e0b : DEPT_COLOR[slot.d.id] || 0x94a3b8, hex = `#${new THREE.Color(color).getHexString()}`;
    const fl = new THREE.Mesh(new THREE.BoxGeometry(ROOM_W - T, 0.02, ROOM_D - T), new THREE.MeshStandardMaterial({ map: carpetTex(slot.kind === "ceo" ? "#3b302a" : `#${new THREE.Color(color).lerp(new THREE.Color(0x334155), .7).getHexString()}`), roughness: 1 }));
    fl.position.set(cx, 0.015, cz); fl.receiveShadow = true; g.add(fl);
    // Side walls between rooms, and the corridor wall with a door gap and a glass panel.
    wall(T, ROOM_D, cx - ROOM_W / 2, cz); wall(T, ROOM_D, cx + ROOM_W / 2, cz);
    const cwz = cz + dir * ROOM_D / 2;
    wall(ROOM_W / 2 - 1.2, T, cx - ROOM_W / 4 - .6, cwz);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(ROOM_W / 2 - 1.2, WALL_H, .06), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: .9, transparent: true, opacity: .3, roughness: .05 }));
    glass.position.set(cx + ROOM_W / 4 + .6, WALL_H / 2, cwz); g.add(glass);
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.4, .2, T + .04), trim); doorFrame.position.set(cx, 2.2, cwz); g.add(doorFrame);
    const title = slot.kind === "ceo" ? "CEO Office" : slot.d.title;
    const plate = textSprite(title, { border: hex, size: 40 }); plate.position.set(cx, 3.05, cwz + dir * .3); g.add(plate); signs.push(plate);
    const id = slot.kind === "ceo" ? "ceo" : slot.d.id;
    zones[id] = { x: cx, z: cz, dir, title };
    if (slot.kind === "ceo") {
      const { g: cdesk, screenMat } = desk(0xf59e0b); cdesk.scale.set(1.25, 1, 1.15); cdesk.position.set(cx, 0, cz - dir * 1.5); cdesk.rotation.y = north ? 0 : Math.PI; g.add(cdesk);
      screenMat.emissiveIntensity = 1; const me = person(0x111827, "S", 1); cdesk.add(me);
      const meTag = textSprite(`${ceoName} · CEO`, { border: "#f59e0b", size: 40 }); meTag.position.set(0, 1.85, -.95); cdesk.add(meTag); meTag.userData.room = "ceo";
      const leather = new THREE.MeshStandardMaterial({ color: 0x3f2a1d, roughness: .45 }), sofa = new THREE.Group();
      [[0, .25, 0, 3.2, .4, 1], [0, .65, -.4, 3.2, .6, .25], [-1.55, .45, 0, .2, .5, 1], [1.55, .45, 0, .2, .5, 1]].forEach(([x, y, z, w, h, d]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), leather); m.position.set(x, y, z); m.castShadow = true; sofa.add(m); });
      sofa.position.set(cx - 5, 0, cz - dir * 3.4); sofa.rotation.y = Math.PI / 2; g.add(sofa);
      // The big wall screen in front of your desk: shows the live conversation and the team's work.
      const sc = document.createElement("canvas"); sc.width = 1280; sc.height = 720;
      const stex = new THREE.CanvasTexture(sc); stex.colorSpace = THREE.SRGBColorSpace;
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.04), new THREE.MeshBasicMaterial({ map: stex, toneMapped: false }));
      const sz = cz + dir * 3.4; scr.position.set(cx, 2.15, sz); scr.rotation.y = dir === -1 ? 0 : Math.PI; g.add(scr);
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.2, .08), new THREE.MeshStandardMaterial({ color: 0x0b0f14, metalness: .6, roughness: .3 }));
      bezel.position.set(cx, 2.15, sz - dir * -.05); bezel.rotation.y = scr.rotation.y; g.add(bezel);
      const stand = new THREE.Mesh(new THREE.BoxGeometry(.25, .6, .25), new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: .7 })); stand.position.set(cx, .3, sz); g.add(stand);
      const glow = new THREE.PointLight(0x38bdf8, 6, 7, 2); glow.position.set(cx, 2, sz - dir * 1); g.add(glow);
      g.userData.ceoScreen = { canvas: sc, ctx: sc.getContext("2d"), tex: stex };
      zones["ceo-desk"] = { x: cx, z: cz, dir, title: "My desk", eye: [cx, 1.6, cz - dir * 1.5 - dir * 1.5], look: [cx, 2.1, sz] };
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(3, 2.2, .4), new THREE.MeshStandardMaterial({ color: 0x5b4636, roughness: .6 })); shelf.position.set(cx + 3.8, 1.1, cz - dir * (ROOM_D / 2 - .4)); shelf.castShadow = true; g.add(shelf);
      for (let k = 0; k < 9; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(.12, .4, .3), new THREE.MeshStandardMaterial({ color: [0x1d4ed8, 0xb91c1c, 0x047857, 0xf59e0b][k % 4] })); b.position.set(cx + 2.7 + k * .27, 1.55 - (k > 4 ? .7 : 0), cz - dir * (ROOM_D / 2 - .7)); g.add(b); }
      signs.push(meTag); people.push({ id: "ceo-me", group: cdesk, p: me, screenMat, tag: meTag, x: cx, z: cz, dir, dept: "ceo", ceo: true });
    } else {
      slot.d.members.forEach((a, k) => {
        const col = k % 3, row = Math.floor(k / 3), rows = Math.ceil(slot.d.members.length / 3);
        const x = cx - 4 + col * 4, z = cz - dir * (rows - 1) * 1.6 + dir * row * 3.2;
        const { g: dg, screenMat } = desk(new THREE.Color(a.color).getHex());
        dg.position.set(x, 0, z); dg.rotation.y = north ? 0 : Math.PI; g.add(dg);
        const p = person(new THREE.Color(a.color).getHex(), a.name[0], k + i * 3); dg.add(p);
        const tag = textSprite(a.name, { border: a.color, size: 38 }); tag.position.set(0, 1.85, -.95); dg.add(tag);
        p.traverse((o) => { o.userData.agentId = a.id; }); tag.userData.agentId = a.id;
        people.push({ id: a.id, name: a.name, group: dg, p, screenMat, tag, x, z, dir, dept: slot.d.id });
      });
    }
    // A plant in the room's corner.
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(.3, .25, .5), new THREE.MeshStandardMaterial({ color: 0x78350f })); pot.position.set(cx + ROOM_W / 2 - .7, .25, cz - dir * (ROOM_D / 2 - .7)); g.add(pot);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(.6, 12, 10), new THREE.MeshStandardMaterial({ color: 0x16a34a })); leaf.position.set(pot.position.x, 1, pot.position.z); leaf.castShadow = true; g.add(leaf);
  });
  zones.floor = { x: 0, z: 0, title: "Whole floor" };
  return { g, people, zones, signs, ceoScreen: g.userData.ceoScreen };
}

// What the big screen in the CEO office shows: an animated assistant, the live conversation and who is working.
function wrap(g, text, maxW) { const words = String(text).split(/\s+/), lines = []; let line = "";
  for (const w of words) { const t = line ? `${line} ${w}` : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line); return lines; }
function drawScreen(scr, st, t) {
  const { ctx: g, canvas: c, tex } = scr, W = c.width, H = c.height;
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#04121d"); bg.addColorStop(1, "#0b2a3d"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // Animated assistant: a glowing orb with eyes that blink and a mouth that moves while it speaks.
  const cx = 230, cy = 300, r = 120 + Math.sin(t * 2) * 4, talking = st.phase === "speaking", listening = st.phase === "listening", thinking = st.phase === "thinking";
  for (let i = 4; i > 0; i--) { g.beginPath(); g.arc(cx, cy, r + i * 18 + (listening ? Math.sin(t * 6 + i) * 8 : 0), 0, Math.PI * 2); g.fillStyle = `rgba(45,212,191,${0.05 * i})`; g.fill(); }
  const og = g.createRadialGradient(cx - 40, cy - 40, 10, cx, cy, r); og.addColorStop(0, "#a7f3d0"); og.addColorStop(.5, "#2dd4bf"); og.addColorStop(1, "#0e7490");
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = og; g.fill();
  const blink = (t % 4) < .12 ? 2 : 16; g.fillStyle = "#062a33";
  g.beginPath(); g.ellipse(cx - 40, cy - 20, 12, blink, 0, 0, Math.PI * 2); g.fill(); g.beginPath(); g.ellipse(cx + 40, cy - 20, 12, blink, 0, 0, Math.PI * 2); g.fill();
  const mouth = talking ? 10 + Math.abs(Math.sin(t * 14)) * 22 : thinking ? 6 : 4;
  g.beginPath(); g.ellipse(cx, cy + 45, 34, mouth, 0, 0, Math.PI * 2); g.fill();
  if (thinking) for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(cx - 30 + i * 30, cy + 175, 9, 0, Math.PI * 2); g.fillStyle = `rgba(255,255,255,${.3 + .7 * Math.abs(Math.sin(t * 4 + i))})`; g.fill(); }
  g.fillStyle = "#e6f1f8"; g.font = "700 34px system-ui, sans-serif"; g.textAlign = "center";
  g.fillText(st.who || "Your team", cx, cy + 230); g.font = "26px system-ui, sans-serif"; g.fillStyle = "#94a3b8";
  g.fillText(listening ? "Listening…" : thinking ? "Thinking…" : talking ? "Speaking…" : "Tap Talk to speak", cx, cy + 268); g.textAlign = "left";
  // Live conversation
  if (LOGO?.complete && LOGO.naturalWidth) g.drawImage(LOGO, 1170, 20, 90, 90);
  g.fillStyle = "#2dd4bf"; g.font = "800 30px system-ui, sans-serif"; g.fillText("RTL COMMAND CENTER — LIVE", 470, 60);
  let y = 110; g.font = "26px system-ui, sans-serif";
  const msgs = (st.log || []).slice(-6);
  if (!msgs.length) { g.fillStyle = "#94a3b8"; g.fillText("Your conversation with the team shows here.", 470, y); y += 40; }
  for (const m of msgs) {
    g.fillStyle = m.me ? "#7dd3fc" : "#fde68a"; g.font = "700 22px system-ui, sans-serif"; g.fillText(m.me ? "You" : (m.who || "Team"), 470, y); y += 30;
    g.fillStyle = "#e6f1f8"; g.font = "24px system-ui, sans-serif";
    for (const line of wrap(g, m.text, 760).slice(0, 3)) { g.fillText(line, 470, y); y += 30; }
    y += 10; if (y > 520) break;
  }
  // Who is working
  g.fillStyle = "#0f2f42"; g.fillRect(450, 560, 800, 140); g.fillStyle = "#2dd4bf"; g.font = "700 24px system-ui, sans-serif"; g.fillText("WORKING NOW", 470, 595);
  g.fillStyle = "#e6f1f8"; g.font = "22px system-ui, sans-serif";
  const run = (st.queue || []).filter((q) => q.status === "Running").slice(0, 3);
  if (!run.length) g.fillText("Nobody is working right now", 470, 630);
  run.forEach((q, i) => g.fillText(`• ${String(q.text).slice(0, 70)}`, 470, 630 + i * 28));
  tex.needsUpdate = true;
}

export default function Building3D({ team, queue, awake, onTalk, onOpenChat, agentOf = (q) => q.agent || q.section, mode = "inside", ceoName = "Shahnawaz" }) {
  const box = useRef(null), api = useRef(null);
  const [here, setHere] = useState("ceo"), [ready, setReady] = useState(false), [webgl, setWebgl] = useState(true);
  const stateRef = useRef({ queue, awake, agentOf, log: [], speaking: false }); Object.assign(stateRef.current, { queue, awake, agentOf });

  useEffect(() => {
    const el = box.current; if (!el) return;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }); } catch { setWebgl(false); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6)); renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); const sky = skyTex(); scene.background = sky; scene.fog = new THREE.Fog(0x0b2340, 140, 360);
    const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 600);
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x3b2f2a, 0.7));
    const sun = new THREE.DirectionalLight(0xfff4e0, 2.2); sun.position.set(25, 45, 30); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 32, bottom: -32, near: 1, far: 140 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = .03;
    scene.add(sun);

    const outside = buildExterior(); scene.add(outside);
    const inside = buildInterior(team, ceoName); inside.g.position.set(0, 0, 0); inside.g.visible = false; scene.add(inside.g);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 4; controls.maxDistance = 180;

    let fly = null; const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const flyTo = (pos, target, ms = 1400, done) => {
      if (reduce) { camera.position.copy(pos); controls.target.copy(target); done?.(); return; }
      fly = { from: camera.position.clone(), to: pos, tFrom: controls.target.clone(), tTo: target, start: performance.now(), ms, done };
    };
    const view = (id) => {
      const z = inside.zones[id] || inside.people.find((p) => p.id === id);
      if (!z) return false;
      const isPerson = !inside.zones[id], room = isPerson ? z.dept : id;
      let pos, target;
      if (id === "floor") { pos = new THREE.Vector3(0, 46, 34); target = new THREE.Vector3(0, 0, 0); }
      else if (z.eye) { pos = new THREE.Vector3(...z.eye); target = new THREE.Vector3(...z.look); }
      else if (isPerson) { target = new THREE.Vector3(z.x, 1.1, z.z - z.dir * .9); pos = new THREE.Vector3(z.x + 1.6, 3.4, z.z + z.dir * 4.2); }
      else { target = new THREE.Vector3(z.x, 0.6, z.z); pos = new THREE.Vector3(z.x, 10.5, z.z + z.dir * 11.5); }
      // Name tags only in the room you are looking at; door signs stay.
      for (const p of inside.people) p.tag.visible = id === "floor" || id === "ceo-desk" ? false : p.dept === room;
      inside.g.visible = true; outside.visible = false; scene.fog.near = 60; scene.background = new THREE.Color(0x0b1d2a);
      flyTo(pos, target); setHere(id); return true;
    };
    const showOutside = () => { scene.background = sky; outside.visible = true; inside.g.visible = false; camera.position.set(0, 30, 125); controls.target.set(0, 30, 0); controls.autoRotate = !reduce; controls.autoRotateSpeed = 0.35; };
    const enter = () => {
      controls.autoRotate = false;
      flyTo(new THREE.Vector3(0, 4, 22), new THREE.Vector3(0, 3, 0), reduce ? 0 : 1600, () => {
        el.classList.add("hq-flash"); setTimeout(() => el.classList.remove("hq-flash"), 700);
        inside.g.visible = true; outside.visible = false; scene.background = new THREE.Color(0x0b1d2a);
        camera.position.set(14, 8, 30); controls.target.set(14, 1, 9); view("ceo");
      });
    };
    api.current = { view, enter };

    const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    resize(); const ro = new ResizeObserver(resize); ro.observe(el);
    showOutside(); setReady(true);
    if (mode === "inside") setTimeout(enter, reduce ? 0 : 500);

    // Click a person to talk to them.
    const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let downAt = null;
    const onDown = (e) => { downAt = [e.clientX, e.clientY]; };
    const onUp = (e) => {
      if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6 || !inside.g.visible) return;
      const r = renderer.domElement.getBoundingClientRect(); ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ptr, camera);
        const hit = ray.intersectObjects(inside.people.filter((p) => !p.ceo).flatMap((p) => [p.p, p.tag]), true).find((h) => h.object.userData.agentId);
      if (hit) onTalk?.(hit.object.userData.agentId);
    };
    renderer.domElement.addEventListener("pointerdown", onDown); renderer.domElement.addEventListener("pointerup", onUp);
    const onGoto = (e) => view(e.detail);
    window.addEventListener("cc-goto", onGoto);
    const onLog = (e) => Object.assign(stateRef.current, { log: e.detail.log, phase: e.detail.phase, who: e.detail.who });
    window.addEventListener("cc-log", onLog);
    let lastScreen = 0;

    let raf, last = performance.now(); const clock = new THREE.Clock();
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      const t = clock.getElapsedTime();
      if (fly) {
        const k = Math.min(1, (now - fly.start) / fly.ms), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        camera.position.lerpVectors(fly.from, fly.to, e); controls.target.lerpVectors(fly.tFrom, fly.tTo, e);
        if (k >= 1) { const d = fly.done; fly = null; d?.(); }
      }
      if (outside.visible) for (const m of outside.userData.movers || []) {
        if (m.kind === "spin") { m.o.rotation.y = t * 0.6; continue; }
        if (m.kind === "flag") { const a = m.o.geometry.attributes.position; for (let k = 0; k < a.count; k++) { const bx = m.base[k * 3]; a.array[k * 3 + 2] = Math.sin(bx * 1.6 + t * 4) * 0.18 * ((bx + 2.25) / 4.5); } a.needsUpdate = true; continue; }
        if (m.kind === "car") { m.o.position.x += m.d * m.speed * 0.016; if (m.o.position.x > 150) m.o.position.x = -150; if (m.o.position.x < -150) m.o.position.x = 150; }
        else if (m.kind === "walk") {
          const a = t * m.speed + m.phase, x = Math.cos(a) * m.rx, z = m.cz + Math.sin(a) * m.rz;
          const dx = -Math.sin(a) * m.rx * Math.sign(m.speed), dz = Math.cos(a) * m.rz * Math.sign(m.speed);
          m.o.position.set(x, .3 + Math.abs(Math.sin(t * 7 + m.phase)) * .03, z); m.o.rotation.y = Math.atan2(dx, dz);
          const sw = Math.sin(t * 7 + m.phase) * .55; m.legL.rotation.x = sw; m.legR.rotation.x = -sw; m.armL.rotation.x = -sw * .8; m.armR.rotation.x = sw * .8;
        }
      }
      if (inside.g.visible && inside.ceoScreen && now - lastScreen > 110) { lastScreen = now; drawScreen(inside.ceoScreen, stateRef.current, t); }
      if (inside.g.visible && now - last > 33) {
        last = now;
        const { queue: q, awake: aw } = stateRef.current;
        for (const p of inside.people) {
          if (p.ceo) continue;
          const of = stateRef.current.agentOf;
          const working = q.some((j) => j.status === "Running" && of(j) === p.id);
          const ready2 = !working && (aw.includes(p.id) || q.some((j) => j.status === "Waiting for PC runner" && of(j) === p.id));
          const { head, arms, body } = p.p.userData;
          p.screenMat.emissiveIntensity = working ? 1.1 + Math.sin(t * 6 + p.x) * 0.1 : ready2 ? 0.5 : 0.03;
          arms.position.y = working ? Math.abs(Math.sin(t * 14 + p.z)) * 0.015 : 0;
          head.position.y = working ? 1.31 + Math.sin(t * 3 + p.x) * 0.01 : ready2 ? 1.31 : 1.27;
          head.rotation.z = working ? 0 : ready2 ? Math.sin(t + p.x) * 0.15 : 0.3; head.rotation.x = working ? 0.18 : ready2 ? 0 : 0.45;
          
          p.tag.material.opacity = working ? 1 : ready2 ? 0.95 : 0.6;
        }
      }
      controls.update(); renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener("cc-goto", onGoto); window.removeEventListener("cc-log", onLog);
      renderer.domElement.removeEventListener("pointerdown", onDown); renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      scene.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach((x) => { x.map?.dispose?.(); x.dispose?.(); }); });
      pmrem.dispose(); scene.environment?.dispose?.(); renderer.dispose(); renderer.domElement.remove();
    };
  }, [team.length, mode]);

  if (!webgl) return <div className="hq-fallback card"><p>3D needs WebGL, which this browser has turned off. Everything else works as usual.</p></div>;
  const depts = DEPTS.filter((d) => team.some((a) => a.dept === d.id));
  const working = team.filter((a) => queue.some((q) => q.status === "Running" && agentOf(q) === a.id));
  const inLine = queue.filter((q) => q.status === "Waiting for PC runner").length;
  return (
    <div className={`hq hq-${mode}`}>
      <div className="hq-view" ref={box} aria-label="RTL headquarters in 3D. Drag to look around, scroll to zoom, click a person to talk to them." />
      {mode === "inside" && ready && <>
        <div className="hq-hud">
          <b>RTL Headquarters</b>
          <small>{working.length ? `${working.length} working now: ${working.map((a) => a.name).join(", ")}` : "Nobody is working right now"}{inLine ? ` · ${inLine} job${inLine > 1 ? "s" : ""} in line` : ""} · drag to look around · click a person to talk</small>
        </div>
        <nav className="hq-nav" aria-label="Go to">
          <button className={here === "ceo" ? "on" : ""} onClick={() => api.current?.view("ceo")}>👔 My office</button>
          <button className={here === "ceo-desk" ? "on" : ""} onClick={() => api.current?.view("ceo-desk")}>🖥 Sit at my desk</button>
          {onOpenChat && <button onClick={onOpenChat}>💬 Talk / type</button>}
          <button className={here === "floor" ? "on" : ""} onClick={() => api.current?.view("floor")}>🏢 Whole floor</button>
          {depts.map((d) => <button key={d.id} className={here === d.id ? "on" : ""} onClick={() => api.current?.view(d.id)}>{d.title}</button>)}
          <select aria-label="Go to a team member" value="" onChange={(e) => e.target.value && api.current?.view(e.target.value)}>
            <option value="">Go to a person…</option>
            {team.map((a) => <option key={a.id} value={a.id}>{a.name} — {a.role}</option>)}
          </select>
        </nav>
      </>}
    </div>
  );
}

