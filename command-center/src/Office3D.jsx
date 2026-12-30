import { useEffect, useMemo, useRef, useState } from "react";
import { DEPTS } from "./team.js";

// The RTL office in 3D (pure CSS 3D, no libraries): one room per department, every team member at their own desk.
// Working = typing at a glowing screen, Ready = awake at the desk, Resting = dimmed. Drag to turn the office,
// tap a person to open their page. Respects reduced motion.

const DESK = { w: 64, d: 34, h: 26 }, GAP_X = 84, GAP_Y = 86, ROOM_PAD = 26, COLS = 3;

function Box({ x, y, w, d, h, cls = "", style }) {
  return (
    <div className={`b3 ${cls}`} style={{ left: x, top: y, width: w, height: d, "--h": `${h}px`, ...style }}>
      <i className="f-top" /><i className="f-front" style={{ width: w, height: h, top: d }} />
      <i className="f-back" style={{ width: w, height: h }} />
      <i className="f-left" style={{ width: h, height: d }} /><i className="f-right" style={{ width: h, height: d, left: w }} />
    </div>
  );
}

export default function Office3D({ team, queue, awake, onOpen }) {
  const wrap = useRef(null);
  const [rz, setRz] = useState(-38), [scale, setScale] = useState(1), [hover, setHover] = useState(null);
  const drag = useRef(null);

  // Lay out the rooms: departments in rows of 4, desks in rows of 3 inside each room.
  const layout = useMemo(() => {
    const depts = DEPTS.map((d) => ({ ...d, members: team.filter((a) => a.dept === d.id) })).filter((d) => d.members.length);
    const roomW = ROOM_PAD * 2 + COLS * GAP_X - (GAP_X - DESK.w);
    const rows = []; for (let i = 0; i < depts.length; i += 4) rows.push(depts.slice(i, i + 4));
    let y = 70; const rooms = [];
    for (const row of rows) {
      const rh = Math.max(...row.map((d) => Math.ceil(d.members.length / COLS))) * GAP_Y + ROOM_PAD * 2 + 22;
      row.forEach((d, i) => rooms.push({ ...d, x: 40 + i * (roomW + 34), y, w: roomW, d: rh }));
      y += rh + 40;
    }
    return { rooms, W: 40 + 4 * (roomW + 34) + 6, D: y + 10 };
  }, [team]);

  // Fit the office to the width of the screen.
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const fit = () => { const a = Math.abs(rz * Math.PI / 180), pw = layout.W * Math.cos(a) + layout.D * Math.sin(a);
      setScale(Math.min(1.2, Math.max(0.28, (el.clientWidth * 0.9) / pw))); };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, [layout.W, layout.D, rz]);

  const running = (a) => queue.find((q) => q.status === "Running" && (q.agent === a.id || q.section === a.id));
  const waiting = (a) => queue.filter((q) => q.status === "Waiting for PC runner" && (q.agent === a.id || q.section === a.id)).length;
  const stateOf = (a) => (running(a) ? "working" : awake.includes(a.id) || waiting(a) ? "awake" : "asleep");
  const nWork = team.filter((a) => running(a)).length;

  const down = (e) => { drag.current = { x: e.clientX, rz }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (!drag.current) return; setRz(Math.max(-75, Math.min(-5, drag.current.rz + (e.clientX - drag.current.x) * 0.25))); };
  const up = () => { drag.current = null; };
  const ang = Math.abs(rz * Math.PI / 180), H = (layout.W * Math.sin(ang) + layout.D * Math.cos(ang)) * Math.cos(58 * Math.PI / 180) * scale + 150;

  return (
    <section className="office" aria-label="The RTL office">
      <div className="office-head">
        <div><h3>RTL Office</h3><small>{nWork ? `${nWork} working now` : "Nobody is working right now"} · {team.length} team members · drag to turn, tap someone to open</small></div>
        <div className="office-legend"><span className="lg working">Working</span><span className="lg awake">Ready</span><span className="lg asleep">Resting</span>
          <button className="ghost xs" aria-label="Turn left" onClick={() => setRz((r) => Math.max(-75, r - 12))}>⟲</button>
          <button className="ghost xs" aria-label="Turn right" onClick={() => setRz((r) => Math.min(-5, r + 12))}>⟳</button></div>
      </div>
      <div className="office-view" ref={wrap} style={{ height: H }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="office-scale" style={{ transform: `scale(${scale})` }}>
          <div className="office-floor" style={{ width: layout.W, height: layout.D, "--rz": `${rz}deg` }}>
            {/* Back and side walls with windows */}
            <div className="wall back" style={{ width: layout.W }}><span className="sign">RESILIENCE TECHNOLOGIES LABS</span></div>
            <div className="wall side" style={{ height: layout.D }} />
            {layout.rooms.map((r) => (
              <div key={r.id} className={`room d-${r.id}`} style={{ left: r.x, top: r.y, width: r.w, height: r.d }}>
                <span className="room-label">{r.title}</span>
                <i className="glass g-back" /><i className="glass g-left" />
                {r.members.map((a, i) => {
                  const x = ROOM_PAD + (i % COLS) * GAP_X, y = ROOM_PAD + 8 + Math.floor(i / COLS) * GAP_Y, s = stateOf(a), job = running(a);
                  return (
                    <div key={a.id} className={`seat ${s}`} style={{ left: x, top: y, "--c": a.color }}>
                      <span className="chair" />
                      <Box x={0} y={14} w={DESK.w} d={DESK.d} h={DESK.h} cls="desk3" />
                      <Box x={DESK.w / 2 - 15} y={16} w={30} d={4} h={20} cls="mon3" style={{ "--z": `${DESK.h}px` }} />
                      <button className="who3" style={{ left: DESK.w / 2 - 18, top: 14 - 62 }} aria-label={`${a.name}, ${a.role}: ${s === "working" ? "working" : s === "awake" ? "ready" : "resting"}`}
                        onClick={(e) => { e.stopPropagation(); onOpen(a.id); }} onPointerDown={(e) => e.stopPropagation()}
                        onMouseEnter={() => setHover(a.id)} onMouseLeave={() => setHover((h) => (h === a.id ? null : h))}>
                        <span className="tag">{a.name}</span>
                        {s === "working" && <span className="bubble"><i /><i /><i /></span>}
                        {s === "asleep" && <span className="zz">z z</span>}
                        <span className="head3">{a.name[0]}</span><span className="body3" />
                        {hover === a.id && <span className="tip"><b>{a.name}</b> · {a.role}<br />{job ? `Working: ${String(job.text).slice(0, 70)}` : waiting(a) ? `${waiting(a)} job(s) in line` : s === "awake" ? "Ready for a job" : "Resting"}</span>}
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
            {[[12, 30], [layout.W - 30, 30], [12, layout.D - 40]].map(([x, y], i) => <div key={i} className="plant" style={{ left: x, top: y }}><i /></div>)}
          </div>
        </div>
      </div>
    </section>
  );
}

// Web intro: the RTL tower lights up floor by floor, then the office opens.
export function BuildingIntro({ onDone }) {
  useEffect(() => { const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; const t = setTimeout(onDone, reduce ? 300 : 3200); return () => clearTimeout(t); }, []);
  return (
    <div className="bintro" onClick={onDone} role="status" aria-label="Opening RTL Command Center">
      <div className="city">
        <div className="tower"><i className="t-front" /><i className="t-side" /><i className="t-top" /><span className="t-sign">RTL</span></div>
      </div>
      <h1 className="bintro-title">RTL Command Center</h1>
      <p className="bintro-sub">Opening the office…</p>
    </div>
  );
}
