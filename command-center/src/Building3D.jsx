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
  sign.scale.multiplyScalar(1.6); sign.position.set(0, 68.5, 2.4); g.add(sign);
  const door = textSprite("RTL HQ", { color: "#ffffff", bg: "rgba(13,148,136,.9)", border: "#2dd4bf", size: 54 }); door.scale.multiplyScalar(2); door.position.set(0, 7.9, 12.6); g.add(door);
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
      sofa.position.set(cx - 3.6, 0, cz + dir * 2.6); sofa.rotation.y = north ? Math.PI : 0; g.add(sofa);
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
  return { g, people, zones, signs };
}

export default function Building3D({ team, queue, awake, onTalk, mode = "inside", ceoName = "Shahnawaz" }) {
  const box = useRef(null), api = useRef(null);
  const [here, setHere] = useState("ceo"), [ready, setReady] = useState(false), [webgl, setWebgl] = useState(true);
  const stateRef = useRef({ queue, awake }); stateRef.current = { queue, awake };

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
      else if (isPerson) { target = new THREE.Vector3(z.x, 1.1, z.z - z.dir * .9); pos = new THREE.Vector3(z.x + 1.6, 3.4, z.z + z.dir * 4.2); }
      else { target = new THREE.Vector3(z.x, 0.6, z.z); pos = new THREE.Vector3(z.x, 10.5, z.z + z.dir * 11.5); }
      // Name tags only in the room you are looking at; door signs stay.
      for (const p of inside.people) p.tag.visible = id === "floor" ? false : p.dept === room;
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
      if (inside.g.visible && now - last > 33) {
        last = now;
        const { queue: q, awake: aw } = stateRef.current;
        for (const p of inside.people) {
          if (p.ceo) continue;
          const working = q.some((j) => j.status === "Running" && (j.agent === p.id || j.section === p.id));
          const ready2 = !working && (aw.includes(p.id) || q.some((j) => j.status === "Waiting for PC runner" && (j.agent === p.id || j.section === p.id)));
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
      cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener("cc-goto", onGoto);
      renderer.domElement.removeEventListener("pointerdown", onDown); renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      scene.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach((x) => { x.map?.dispose?.(); x.dispose?.(); }); });
      pmrem.dispose(); scene.environment?.dispose?.(); renderer.dispose(); renderer.domElement.remove();
    };
  }, [team.length, mode]);

  if (!webgl) return <div className="hq-fallback card"><p>3D needs WebGL, which this browser has turned off. Everything else works as usual.</p></div>;
  const depts = DEPTS.filter((d) => team.some((a) => a.dept === d.id));
  const working = team.filter((a) => queue.some((q) => q.status === "Running" && (q.agent === a.id || q.section === a.id)));
  return (
    <div className={`hq hq-${mode}`}>
      <div className="hq-view" ref={box} aria-label="RTL headquarters in 3D. Drag to look around, scroll to zoom, click a person to talk to them." />
      {mode === "inside" && ready && <>
        <div className="hq-hud">
          <b>RTL Headquarters</b>
          <small>{working.length ? `${working.length} working now: ${working.map((a) => a.name).join(", ")}` : "Nobody is working right now"} · drag to look around · click a person to talk</small>
        </div>
        <nav className="hq-nav" aria-label="Go to">
          <button className={here === "ceo" ? "on" : ""} onClick={() => api.current?.view("ceo")}>👔 My office</button>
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

