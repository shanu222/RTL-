// The first page after unlocking, on the web only: the real Earth turning in space, RTL's building standing in Islamabad,
// and the team at its controls. Whoever works right now sits there with the real task. "Enter" opens the Command Center.
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
const ISB = [33.684, 73.048], CITIES = [[51.5, -.12], [40.7, -74], [25.2, 55.3], [1.35, 103.8], [-33.9, 151.2], [35.7, 139.7], [52.5, 13.4], [37.8, -122.4], [24.9, 67], [-1.29, 36.8], [-23.5, -46.6], [24.7, 46.7]];
const TEAL = 0x2dd4bf, AMBER = 0xffb454;
const at = ([la, lo], r = 1) => { const p = (90 - la) * Math.PI / 180, t = (lo + 180) * Math.PI / 180; return new THREE.Vector3(-r * Math.sin(p) * Math.cos(t), r * Math.cos(p), r * Math.sin(p) * Math.sin(t)); };
const NOISE = `float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p*=2.03;a*=.5;}return s;}`;

function earth(tex) {
  const g = new THREE.Group(), sun = new THREE.Vector3(-.93, .3, .2).normalize(), u = { day: { value: tex.day }, night: { value: tex.night }, bump: { value: tex.bump }, water: { value: tex.water }, sun: { value: sun }, t: { value: 0 } };
  const vs = "varying vec2 vU;varying vec3 vN,vW,vL;void main(){vU=uv;vL=normalize(position);vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}";
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs, fragmentShader: `uniform sampler2D day,night,bump,water;uniform vec3 sun;uniform float t;varying vec2 vU;varying vec3 vN,vW,vL;${NOISE}
    void main(){vec3 v=normalize(cameraPosition-vW);float e=.0006;float hx=texture2D(bump,vU+vec2(e,0.)).r-texture2D(bump,vU-vec2(e,0.)).r,hy=texture2D(bump,vU+vec2(0.,e)).r-texture2D(bump,vU-vec2(0.,e)).r;
    vec3 T=normalize(cross(vec3(0.,1.,0.),vN)),B=cross(vN,T),N=normalize(vN-(T*hx+B*hy)*2.2);float d=dot(vN,sun),l=max(dot(N,sun),0.),k=smoothstep(-.14,.22,d);
    vec3 c=texture2D(day,vU).rgb;c=pow(c,vec3(.92))*(.1+1.25*l);float w=texture2D(water,vU).r;c+=vec3(1.,.9,.75)*pow(max(dot(reflect(-sun,N),v),0.),38.)*w*.55;
    vec3 q=vL*3.1+vec3(t*.012,0.,t*.006);float cl=smoothstep(.5,.78,fbm(q+fbm(q*2.)*.6));c=mix(c,vec3(1.)*(.08+1.05*max(d,0.)),cl*.72);
    vec3 m=texture2D(night,vU).rgb;m=pow(m,vec3(1.1))*vec3(3.1,2.4,1.5)*(1.-cl*.6)+vec3(.006,.014,.026);c=mix(m,c,k);
    float r=pow(1.-max(dot(vN,v),0.),4.);c+=vec3(.16,.55,.82)*r*(.1+1.05*smoothstep(-.25,.45,d));gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
    }` }));
  const air = new THREE.Mesh(new THREE.SphereGeometry(1.16, 96, 64), new THREE.ShaderMaterial({ uniforms: { sun: { value: sun } }, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: "varying vec3 vN,vW;void main(){vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
    fragmentShader: "uniform vec3 sun;varying vec3 vN,vW;void main(){vec3 v=normalize(cameraPosition-vW);float f=pow(max(dot(-vN,v),0.)*1.55,4.2);float d=smoothstep(-.6,.7,dot(vN,sun));gl_FragColor=vec4(vec3(.2,.62,.95)*f*(.08+d),f);}" }));
  g.add(ball); return { spin: g, air, u };
}
function glowTex() { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(.25, "rgba(255,255,255,.45)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
const basic = (color, o = {}) => new THREE.MeshBasicMaterial({ color, ...o }), add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };

// RTL's building, standing on the globe at Islamabad, with a light beam.
function headquarters(glow) {
  const g = new THREE.Group(), wall = new THREE.MeshStandardMaterial({ color: 0x16384c, roughness: .3, metalness: .7, emissive: 0x0b3040 }), box = (w, h, d, x, z, m = wall) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, h / 2, z); g.add(b); return b; };
  box(.05, .006, .05, 0, 0, basic(0x123445)); box(.016, .075, .016, 0, 0); box(.012, .05, .014, -.014, .002); box(.012, .038, .014, .014, -.002);
  for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(.0166, .0016, .0166), basic(i % 3 ? TEAL : AMBER)); s.position.y = .012 + i * .007; g.add(s); }
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.0012, .006, .42, 12, 1, true), basic(TEAL, { ...add, opacity: .55, side: THREE.DoubleSide })); beam.position.y = .28; g.add(beam);
  const rings = [0, 1, 2].map(() => { const r = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 64), basic(TEAL, { ...add, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.y = .003; g.add(r); return r; });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: TEAL, ...add })); s.scale.setScalar(.16); s.position.y = .05; g.add(s);
  const p = at(ISB, 1.0); g.position.copy(p); g.scale.setScalar(1.7); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p.clone().normalize()); return { g, rings, beam };
}
// A big high-backed control chair with someone in it, seen from behind, and a screen of light in front.
function seat(big, accent) {
  const g = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: 0x0c1720, roughness: .55, metalness: .35 }), cloth = new THREE.MeshStandardMaterial({ color: 0x1a2733, roughness: .9 }), skin = new THREE.MeshStandardMaterial({ color: 0x8d6248, roughness: .7 }), line = basic(accent), M = (geo, m, x, y, z, p = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); p.add(o); return o; };
  const back = new THREE.Shape(); back.moveTo(-.3, 0); back.bezierCurveTo(-.4, .35, -.38, .7, -.25, .92); back.bezierCurveTo(-.2, 1.16, .2, 1.16, .25, .92); back.bezierCurveTo(.38, .7, .4, .35, .3, 0);
  const bg = new THREE.ExtrudeGeometry(back, { depth: .09, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 4, curveSegments: 20 }), b = M(bg, dark, 0, .5, .2); b.rotation.x = .1;
  const pts = back.getPoints(40).map((p) => new THREE.Vector3(p.x * 1.07, p.y * 1.02, 0)), edge = M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, .011, 8), line, 0, .5, .335); edge.rotation.x = .1;
  M(new THREE.BoxGeometry(.72, .13, .68), dark, 0, .46, -.08); for (const s of [-1, 1]) { M(new THREE.BoxGeometry(.1, .05, .5), dark, s * .42, .76, -.12); M(new THREE.BoxGeometry(.05, .3, .07), dark, s * .42, .6, 0); M(new THREE.BoxGeometry(.012, .012, .5), line, s * .475, .765, -.12); }
  M(new THREE.CylinderGeometry(.05, .07, .36, 14), dark, 0, .22, 0); for (let i = 0; i < 5; i++) { const l = M(new THREE.BoxGeometry(.06, .04, .42), dark, Math.sin(i * 1.257) * .19, .04, Math.cos(i * 1.257) * .19); l.rotation.y = i * 1.257; }
  const who = new THREE.Group(); g.add(who); M(new THREE.CapsuleGeometry(.2, .42, 8, 18), cloth, 0, .93, -.02, who).scale.set(1.3, 1, .82);
  const head = new THREE.Group(); head.position.set(0, 1.63, -.02); who.add(head); M(new THREE.SphereGeometry(.15, 24, 18), skin, 0, 0, -.02, head); const hood = M(new THREE.SphereGeometry(.19, 24, 18, 0, 6.3, 0, 2.1), cloth, 0, .015, .03, head); hood.rotation.x = .5; M(new THREE.TorusGeometry(.2, .016, 8, 30, Math.PI), line, 0, .02, 0, head); for (const s of [-1, 1]) { const e = M(new THREE.CylinderGeometry(.06, .06, .05, 18), dark, s * .2, .01, 0, head); e.rotation.z = Math.PI / 2; const a = M(new THREE.CapsuleGeometry(.062, .36, 6, 12), cloth, s * .33, .9, -.24, who); a.rotation.set(1.05, 0, s * -.12); M(new THREE.SphereGeometry(.06, 12, 10), skin, s * .31, .8, -.46, who); }
  const scr = new THREE.Group(); g.add(scr); const w = big ? 1.05 : .8; for (const k of big ? [-1, 0, 1] : [0]) { const p = new THREE.Group(); p.position.set(k * 1.02, 1.12 + (k ? .06 : -.08), -.95 + Math.abs(k) * .28); p.rotation.y = -k * .55; p.rotation.x = -.12; scr.add(p); M(new THREE.PlaneGeometry(w, .5), basic(accent, { ...add, opacity: .07, side: THREE.DoubleSide }), 0, 0, 0, p); p.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, .5)), new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: .55 }))); for (let i = 0; i < 9; i++) { const q = M(new THREE.PlaneGeometry(1, .016), basic(i % 4 ? accent : AMBER, { ...add, opacity: .55 }), 0, .19 - i * .047, .002, p); q.userData = { w: w * .86, s: 1.1 + ((i * 37 + k * 11) % 10) / 7, o: i * 1.7 + k }; } }
  M(new THREE.CylinderGeometry(big ? 1 : .68, big ? 1.1 : .76, .06, 48), dark, 0, -.03, 0); const rim = M(new THREE.TorusGeometry(big ? 1.02 : .7, .012, 8, 80), line, 0, .01, 0); rim.rotation.x = Math.PI / 2;
  return { g, head, scr, who };
}

export default function GlobeHome({ jobs, now, onEnter }) {
  const box = useRef(null), tags = useRef({}), go = useRef(null), [out, setOut] = useState(false), [ready, setReady] = useState(false), show = jobs.slice(0, 4), key = show.map((j) => j.id).join();
  useEffect(() => {
    const el = box.current, still = matchMedia("(prefers-reduced-motion: reduce)").matches; let r;
    try { r = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }); } catch { setReady(true); go.current = onEnter; return; }
    r.setPixelRatio(Math.min(devicePixelRatio, 1.75)); r.toneMapping = THREE.ACESFilmicToneMapping; el.prepend(r.domElement);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42, 1, .01, 120), glow = glowTex(), L = new THREE.TextureLoader(), tex = {}; scene.background = new THREE.Color(0x01050b);
    for (const k of ["day", "night", "bump", "water"]) { tex[k] = L.load(`./globe/${k}.jpg`, () => k === "day" && setReady(true)); tex[k].anisotropy = 8; if (k === "day" || k === "night") tex[k].colorSpace = THREE.SRGBColorSpace; }
    const safe = setTimeout(() => setReady(true), 4000);
    scene.add(new THREE.AmbientLight(0x6fa8c8, .55)); const key1 = new THREE.DirectionalLight(0xbfe9ff, 1.5); key1.position.set(-3, 3, -4); scene.add(key1); const warm = new THREE.PointLight(TEAL, 9, 9); warm.position.set(0, .4, 3.4); scene.add(warm); const rear = new THREE.DirectionalLight(0xcfe8f5, 2.6); rear.position.set(2.5, 3, 6); scene.add(rear);
    // Stars
    const N = 3800, sp = new Float32Array(N * 3), sc = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(38 + Math.random() * 30), b = .45 + Math.random() ** 3 * 1.2; v.toArray(sp, i * 3); sc.set([b, b * (.88 + Math.random() * .12), b], i * 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(sp, 3)); sg.setAttribute("color", new THREE.BufferAttribute(sc, 3)); const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: .24, map: glow, vertexColors: true, ...add })); scene.add(stars);
    const world = new THREE.Group(); scene.add(world); const E = earth(tex); world.add(E.spin, E.air); const HQ = headquarters(glow); E.spin.add(HQ.g); E.spin.rotation.y = -Math.atan2(at(ISB).x, at(ISB).z) - .25; world.rotation.x = .28;
    // Lines of light from Islamabad over the world
    const arcs = CITIES.map((c, i) => { const a = at(ISB, 1.003), b = at(c, 1.003), d = a.distanceTo(b), m1 = a.clone().lerp(b, .25).normalize().multiplyScalar(1 + d * .3), m2 = a.clone().lerp(b, .75).normalize().multiplyScalar(1 + d * .3), cv = new THREE.CubicBezierCurve3(a, m1, m2, b); E.spin.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(cv.getPoints(70)), new THREE.LineBasicMaterial({ color: TEAL, ...add, opacity: .28 }))); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: i % 3 ? 0xbffcf2 : AMBER, ...add })); s.scale.setScalar(.045); E.spin.add(s); const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: TEAL, ...add })); e.scale.setScalar(.035); e.position.copy(b); E.spin.add(e); return { cv, s, o: i / CITIES.length, v: .09 + (i % 4) * .018 }; });
    // Rings of an unknown machine around the planet
    const halo = [[1.34, .004, TEAL, .5, 1.45], [1.42, .012, TEAL, .22, 1.52], [1.56, .003, AMBER, .5, 1.38]].map(([rad, w, c, o, tilt], i) => { const g = new THREE.Group(); for (let k = 0, n = 5 + i * 3; k < n; k++) { const len = (Math.PI * 2 / n) * (k % 2 ? .82 : .45), m = new THREE.Mesh(new THREE.RingGeometry(rad, rad + w * 2, 90, 1, k * Math.PI * 2 / n, len), basic(c, { ...add, opacity: o, side: THREE.DoubleSide })); g.add(m); } for (let k = 0; k < 90 && i === 0; k++) { const a = k / 90 * 6.283, t = new THREE.Mesh(new THREE.PlaneGeometry(.003, k % 5 ? .018 : .045), basic(c, { ...add, opacity: .5, side: THREE.DoubleSide })); t.position.set(Math.cos(a) * 1.385, Math.sin(a) * 1.385, 0); t.rotation.z = a + 1.57; g.add(t); } const h = new THREE.Group(); h.rotation.set(tilt, i * .14 - .1, 0); h.add(g); world.add(h); return { g, v: (i % 2 ? -1 : 1) * (.05 + i * .02) }; });
    // The control deck
    const deck = new THREE.Group(); scene.add(deck); const boss = seat(true, TEAL); deck.add(boss.g); const crew = show.map((j, i) => { const s = seat(false, i % 2 ? AMBER : TEAL); deck.add(s.g); return { ...s, j, i }; }), all = [boss, ...crew];
    let W = 1, H = 1, wide = true; const baseY = () => (wide ? -.6 : -.8); const size = () => {
      W = el.clientWidth; H = el.clientHeight; wide = W / H > 1; r.setSize(W, H); cam.aspect = W / H; cam.fov = wide ? 42 : 56; cam.updateProjectionMatrix();
      world.position.set(0, wide ? .36 : .62, 0); const k = wide ? .235 : .2; deck.position.set(0, baseY(), 2.1); boss.g.scale.setScalar(k * 1.2);
      crew.forEach((c) => { const side = c.i % 2 ? 1 : -1, row = Math.floor(c.i / 2); c.g.scale.setScalar(k * .82); c.g.position.set(side * (wide ? .66 + row * .36 : .33 + row * .02), wide ? .01 + row * .04 : .02 + row * .2, wide ? -.1 - row * .12 : -.3 - row * .5); c.g.rotation.y = -side * (.28 + row * .12); });
    }; size(); const ro = new ResizeObserver(size); ro.observe(el);
    // Turn the globe by hand
    let drag = null, vx = 0, tilt = .28; const down = (e) => { drag = [e.clientX, e.clientY]; r.domElement.setPointerCapture(e.pointerId); }, move = (e) => { if (!drag) return; vx = (e.clientX - drag[0]) * .005; E.spin.rotation.y += vx; tilt = Math.max(-.5, Math.min(.9, tilt + (e.clientY - drag[1]) * .003)); drag = [e.clientX, e.clientY]; }, up = () => { drag = null; }; r.domElement.addEventListener("pointerdown", down); r.domElement.addEventListener("pointermove", move); r.domElement.addEventListener("pointerup", up); r.domElement.addEventListener("pointercancel", up);
    const press = (e) => { if (e.key === "Enter" && !e.target.closest?.("button")) go.current?.(); }; window.addEventListener("keydown", press);
    let px = 0, py = 0; const look = (e) => { px = e.clientX / W - .5; py = e.clientY / H - .5; }; window.addEventListener("pointermove", look);
    const v = new THREE.Vector3(), c2 = new THREE.Vector3(), place = (id, o, y, hide) => { const t = tags.current[id]; if (!t) return; o.getWorldPosition(v); v.y += y; v.project(cam); t.style.transform = `translate(-50%, -100%) translate(${(v.x * .5 + .5) * W}px, ${(-v.y * .5 + .5) * H}px)`; t.style.opacity = hide ? 0 : 1; };
    let raf, last = performance.now(), T = 0, dive = 0; go.current = () => { if (dive) return; if (still) return onEnter(); dive = .001; };
    const draw = (ms) => {
      raf = requestAnimationFrame(draw); if (document.hidden) { last = ms; return; } const dt = Math.min(.05, (ms - last) / 1000); last = ms; if (!still) T += dt; E.u.t.value = T;
      if (!drag && !still) { vx *= .95; E.spin.rotation.y += vx + dt * .045; } world.rotation.x += (tilt - world.rotation.x) * .08; stars.rotation.y = T * .004;
      for (const a of arcs) { const k = (T * a.v + a.o) % 1; a.cv.getPoint(k, a.s.position); a.s.material.opacity = Math.sin(k * Math.PI); }
      HQ.rings.forEach((q, i) => { const k = (T * .35 + i / 3) % 1; q.scale.setScalar(.015 + k * .13); q.material.opacity = (1 - k) * .8; }); HQ.beam.material.opacity = .42 + Math.sin(T * 2.2) * .14; for (const h of halo) h.g.rotation.z = T * h.v;
      all.forEach((s, i) => { s.head.rotation.y = Math.sin(T * .4 + i * 2) * .28; s.head.rotation.x = Math.sin(T * .31 + i) * .06 - .05; s.who.position.y = Math.sin(T * 1.3 + i) * .006; s.scr.traverse((o) => { if (o.userData.w) { const w = o.userData.w * (.35 + .6 * Math.abs(Math.sin(T * o.userData.s * .5 + o.userData.o))); o.scale.x = w; o.position.x = (w - o.userData.w) / 2; } }); });
      if (dive) { dive = Math.min(1, dive + dt / 1.5); if (dive > .55) setOut(true); if (dive >= 1) { cancelAnimationFrame(raf); onEnter(); return; } } const e = dive * dive * (3 - 2 * dive);
      cam.position.set(px * .22 * (1 - e), .18 - py * .12 + e * .2, (wide ? 4.05 : 4.5) - e * 2.75); cam.lookAt(px * .05, .02 + e * .34, 0); deck.position.y = baseY() - e * 1.4; r.render(scene, cam);
      HQ.g.getWorldPosition(c2); world.getWorldPosition(v); const facing = c2.clone().sub(v).normalize().dot(cam.position.clone().sub(c2).normalize()) > .12; place("hq", HQ.g, .24, !facing || dive > 0); crew.forEach((c) => place(c.j.id, c.g, c.g.scale.x * 2.02, dive > 0));
    }; raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); clearTimeout(safe); ro.disconnect(); window.removeEventListener("pointermove", look); window.removeEventListener("keydown", press); scene.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) m.dispose(); }); Object.values(tex).forEach((t) => t.dispose()); glow.dispose(); r.dispose(); r.domElement.remove(); };
  }, [key]);
  return <div className={`globe ${out ? "out" : ""}`} ref={box}>
    <div className="globe-tag hq-tag" ref={(e) => (tags.current.hq = e)}><b>Resilience Technologies Labs</b><small>Islamabad, Pakistan</small></div>
    {show.map((j) => <div key={j.id} className="globe-tag" ref={(e) => (tags.current[j.id] = e)}><b>{j.name}</b><small>{j.text}</small></div>)}
    <div className="globe-top"><img src="./rtl-logo.png" alt="" /><div><h1>RTL Command Center</h1><p>{now}</p></div></div>
    <div className="globe-foot"><button className="primary globe-enter" onClick={() => go.current?.()}>Enter</button><p>{jobs.length ? `${jobs.length} ${jobs.length === 1 ? "agent is" : "agents are"} working now` : "No task is running. Your team is ready."}</p></div>
    {!ready && <p className="globe-wait" role="status">Opening…</p>}
  </div>;
}
