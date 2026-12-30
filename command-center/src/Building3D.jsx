import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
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

function buildExterior() {
  const g = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.CircleGeometry(160, 48), new THREE.MeshStandardMaterial({ color: 0x0c1f2c, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; g.add(ground);
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(70, 0.3, 40), new THREE.MeshStandardMaterial({ color: 0x1b3445, roughness: .8 }));
  plaza.position.set(0, 0.15, 12); g.add(plaza);
  // Main tower: glass with lit windows, a podium and a crown with the RTL sign.
  const front = windowsTexture(18, 30, 7), side = windowsTexture(12, 30, 3);
  const glass = (map) => new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: .55, metalness: .6, roughness: .25 });
  const tower = new THREE.Mesh(new THREE.BoxGeometry(26, 66, 18), [glass(side), glass(side), new THREE.MeshStandardMaterial({ color: 0x134e4a }), new THREE.MeshStandardMaterial({ color: 0x0b1d2a }), glass(front), glass(front)]);
  tower.position.set(0, 34, -8); g.add(tower);
  const fins = new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x0f766e, emissiveIntensity: .6, metalness: .8, roughness: .3 });
  for (const x of [-13.2, 13.2]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.6, 68, 0.6), fins); f.position.set(x, 35, 1.2); g.add(f); }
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
  const wood = new THREE.MeshStandardMaterial({ color: 0xd6b48a, roughness: .7 }), metal = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: .6, roughness: .4 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 1.2), wood); top.position.y = 0.76; g.add(top);
  for (const [x, z] of [[-1.1, -.5], [1.1, -.5], [-1.1, .5], [1.1, .5]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.06, .76, .06), metal); l.position.set(x, .38, z); g.add(l); }
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: color, emissiveIntensity: 0.05 });
  const mon = new THREE.Mesh(new THREE.BoxGeometry(.95, .58, .05), [metal, metal, metal, metal, screenMat, metal]);
  mon.position.set(-.45, 1.18, -.15); mon.rotation.y = 0.5; g.add(mon);
  const stand = new THREE.Mesh(new THREE.BoxGeometry(.08, .3, .08), metal); stand.position.set(-.45, .92, -.15); g.add(stand);
  const kb = new THREE.Mesh(new THREE.BoxGeometry(.6, .02, .2), metal); kb.position.set(.1, .81, .15); g.add(kb);
  const chair = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(.6, .1, .6), new THREE.MeshStandardMaterial({ color: 0x1f2937 })); seat.position.y = .48; chair.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(.6, .7, .08), new THREE.MeshStandardMaterial({ color: 0x1f2937 })); back.position.set(0, .85, -.3); chair.add(back);
  chair.position.z = -.95; g.add(chair);
  return { g, screenMat };
}
function person(color, letter) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.26, .45, 4, 10), new THREE.MeshStandardMaterial({ color, roughness: .6 }));
  body.position.y = .95; g.add(body);
  const skin = new THREE.MeshStandardMaterial({ color: 0xe8c39e, roughness: .7 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(.21, 16, 14), skin); head.position.y = 1.52; g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(.22, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2b211b }));
  hair.position.y = 1.55; g.add(hair);
  const arms = new THREE.Mesh(new THREE.BoxGeometry(.8, .1, .1), new THREE.MeshStandardMaterial({ color, roughness: .6 })); arms.position.set(0, 1.0, .25); g.add(arms);
  g.position.z = -.9; g.userData = { body, head, arms };
  return g;
}

function buildInterior(team, ceoName) {
  const g = new THREE.Group(), people = [], zones = {};
  const floor = new THREE.Mesh(new THREE.BoxGeometry(68, 0.2, 50), new THREE.MeshStandardMaterial({ color: 0x9aa7b1, roughness: .85 }));
  floor.position.set(0, -0.1, 0); g.add(floor);
  const grid = new THREE.GridHelper(68, 34, 0x8a98a3, 0x8a98a3); grid.material.opacity = .25; grid.material.transparent = true; grid.position.y = 0.01; g.add(grid);
  // Outer glass walls with a city view feel; windows on the back wall.
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x9fd8f5, transparent: true, opacity: .18, metalness: .3, roughness: .1 });
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(68, 4, .2), new THREE.MeshStandardMaterial({ map: windowsTexture(40, 3, 21), emissiveMap: windowsTexture(40, 3, 21), emissive: 0xffffff, emissiveIntensity: .25 }));
  backWall.position.set(0, 2, -25); g.add(backWall);
  for (const x of [-34, 34]) { const w = new THREE.Mesh(new THREE.BoxGeometry(.2, 4, 50), wallMat); w.position.set(x, 2, 0); g.add(w); }
  const brand = textSprite("RESILIENCE TECHNOLOGIES LABS", { color: "#2dd4bf", bg: "rgba(7,21,33,.9)", size: 56 }); brand.position.set(0, 3.2, -24.6); brand.scale.multiplyScalar(1.2); g.add(brand);

  const depts = DEPTS.map((d) => ({ ...d, members: team.filter((a) => a.dept === d.id) })).filter((d) => d.members.length);
  depts.slice(0, 8).forEach((d, i) => {
    const [cx, cz] = ZONE_POS[i], color = DEPT_COLOR[d.id] || 0x94a3b8;
    const zone = new THREE.Mesh(new THREE.BoxGeometry(ZONE_W, 0.04, ZONE_D), new THREE.MeshStandardMaterial({ color, transparent: true, opacity: .14 }));
    zone.position.set(cx, 0.03, cz); g.add(zone);
    const glassMat = new THREE.MeshStandardMaterial({ color, transparent: true, opacity: .16, metalness: .2, roughness: .1 });
    const frame = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: .35 });
    for (const [w, d2, x, z] of [[ZONE_W, .08, 0, -ZONE_D / 2], [.08, ZONE_D, -ZONE_W / 2, 0], [.08, ZONE_D, ZONE_W / 2, 0]]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, d2), glassMat); p.position.set(cx + x, 1.1, cz + z); g.add(p);
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, .06, d2 + .02), frame); top.position.set(cx + x, 2.22, cz + z); g.add(top);
    }
    const label = floorText(d.title, `#${color.toString(16).padStart(6, "0")}`); label.position.set(cx - 2.6, 0.06, cz + ZONE_D / 2 - .8); g.add(label);
    const sign = textSprite(d.title, { border: `#${color.toString(16).padStart(6, "0")}`, size: 40 }); sign.position.set(cx, 3.1, cz - ZONE_D / 2 + .2); g.add(sign);
    zones[d.id] = { x: cx, z: cz, title: d.title };
    d.members.forEach((a, k) => {
      const col = k % 3, row = Math.floor(k / 3);
      const x = cx - 4.6 + col * 4.6, z = cz - 3.6 + row * 3.4;
      const { g: dg, screenMat } = desk(new THREE.Color(a.color).getHex());
      dg.position.set(x, 0, z); g.add(dg);
      const p = person(new THREE.Color(a.color).getHex(), a.name[0]); dg.add(p);
      const tag = textSprite(a.name, { border: a.color, size: 38 }); tag.position.set(0, 2.05, -.9); dg.add(tag);
      p.traverse((o) => { o.userData.agentId = a.id; }); tag.userData.agentId = a.id;
      people.push({ id: a.id, name: a.name, group: dg, p, screenMat, tag, x, z, dept: d.id });
    });
  });
  // The CEO's office: a glass room at the front with a larger desk.
  const ceo = { x: 0, z: 18 };
  const ceoFloor = new THREE.Mesh(new THREE.BoxGeometry(16, .05, 10), new THREE.MeshStandardMaterial({ color: 0x3b2f2a, roughness: .5 }));
  ceoFloor.position.set(ceo.x, .03, ceo.z); g.add(ceoFloor);
  const cg = new THREE.MeshStandardMaterial({ color: 0xfde68a, transparent: true, opacity: .14 }), cf = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: .4 });
  for (const [w, d2, x, z] of [[16, .08, 0, -5], [.08, 10, -8, 0], [.08, 10, 8, 0]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, 2.6, d2), cg); p.position.set(ceo.x + x, 1.3, ceo.z + z); g.add(p);
    const t = new THREE.Mesh(new THREE.BoxGeometry(w, .08, d2 + .02), cf); t.position.set(ceo.x + x, 2.62, ceo.z + z); g.add(t);
  }
  const { g: cdesk, screenMat: ceoScreen } = desk(0xf59e0b); cdesk.scale.set(1.35, 1, 1.25); cdesk.position.set(ceo.x, 0, ceo.z - 1); g.add(cdesk);
  const me = person(0x0f172a, "S"); me.position.z = -.9; cdesk.add(me); ceoScreen.emissiveIntensity = .9;
  const meTag = textSprite(`${ceoName} · CEO`, { border: "#f59e0b", size: 40 }); meTag.position.set(ceo.x, 2.4, ceo.z - 2.2); g.add(meTag);
  const ceoSign = textSprite("CEO OFFICE", { color: "#fde68a", border: "#f59e0b", size: 42 }); ceoSign.position.set(ceo.x, 3.2, ceo.z - 4.8); g.add(ceoSign);
  const sofa = new THREE.Mesh(new THREE.BoxGeometry(3.4, .6, 1), new THREE.MeshStandardMaterial({ color: 0x334155 })); sofa.position.set(ceo.x - 5, .3, ceo.z + 2.5); g.add(sofa);
  const plantMat = new THREE.MeshStandardMaterial({ color: 0x16a34a });
  for (const [x, z] of [[ceo.x + 6.8, ceo.z - 4], [-32, -23], [32, -23], [-32, 22], [32, 22]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(.35, .3, .6), new THREE.MeshStandardMaterial({ color: 0x78350f })); pot.position.set(x, .3, z); g.add(pot);
    const l = new THREE.Mesh(new THREE.SphereGeometry(.7, 12, 10), plantMat); l.position.set(x, 1.2, z); g.add(l);
  }
  zones.ceo = { x: ceo.x, z: ceo.z, title: "Your office" };
  return { g, people, zones, ceoScreen };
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
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x061420); scene.fog = new THREE.Fog(0x061420, 120, 320);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 600);
    scene.add(new THREE.HemisphereLight(0xcfe9ff, 0x1b2a35, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(30, 60, 40); scene.add(sun);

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
      const isPerson = !inside.zones[id];
      const target = new THREE.Vector3(z.x, isPerson ? 1.1 : 0.6, z.z + (isPerson ? -0.6 : id === "ceo" ? -1 : 0));
      const pos = isPerson ? new THREE.Vector3(z.x + 2.6, 3.6, z.z + 6.5) : id === "ceo" ? new THREE.Vector3(z.x + 5, 8, z.z + 11) : new THREE.Vector3(z.x, 13, z.z + 15);
      inside.g.visible = true; outside.visible = false; scene.fog.near = 60; scene.background.set(0x0b1d2a);
      flyTo(pos, target); setHere(id); return true;
    };
    const showOutside = () => { outside.visible = true; inside.g.visible = false; camera.position.set(0, 30, 125); controls.target.set(0, 30, 0); controls.autoRotate = !reduce; controls.autoRotateSpeed = 0.35; };
    const enter = () => {
      controls.autoRotate = false;
      flyTo(new THREE.Vector3(0, 4, 22), new THREE.Vector3(0, 3, 0), reduce ? 0 : 1600, () => {
        el.classList.add("hq-flash"); setTimeout(() => el.classList.remove("hq-flash"), 700);
        inside.g.visible = true; outside.visible = false; scene.background.set(0x0b1d2a);
        camera.position.set(0, 9, 40); controls.target.set(0, 1, 18); view("ceo");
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
      const hit = ray.intersectObjects(inside.people.flatMap((p) => [p.p, p.tag]), true).find((h) => h.object.userData.agentId);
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
          const working = q.some((j) => j.status === "Running" && (j.agent === p.id || j.section === p.id));
          const ready2 = !working && (aw.includes(p.id) || q.some((j) => j.status === "Waiting for PC runner" && (j.agent === p.id || j.section === p.id)));
          const { head, arms, body } = p.p.userData;
          p.screenMat.emissiveIntensity = working ? 0.85 + Math.sin(t * 6 + p.x) * 0.15 : ready2 ? 0.35 : 0.04;
          arms.position.y = working ? 1.0 + Math.abs(Math.sin(t * 14 + p.z)) * 0.03 : 1.0;
          head.position.y = working ? 1.52 + Math.sin(t * 3 + p.x) * 0.015 : ready2 ? 1.52 : 1.47;
          head.rotation.z = working ? 0 : ready2 ? Math.sin(t + p.x) * 0.15 : 0.35;
          body.material.emissive?.setHex(working ? 0x112233 : 0x000000);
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
      renderer.dispose(); renderer.domElement.remove();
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

