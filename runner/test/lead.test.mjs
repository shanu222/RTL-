import { roleOf, leadOnly } from "../lead.mjs"; import { machines, bestFor, mayTake, whereIs, moveJob, laterJob, startNow, parseAt, findMachine, withLive, pickedOne, oldEntries, choiceProblem, nowLine } from "../rb/machines.js"; import { planTrouble, watched } from "../claude-plan.mjs"; import assert from "node:assert";
const N = Date.now(), t = (m) => new Date(N - m * 60000).toISOString(), A = { id: "a" }, B = { id: "b" }, C = { id: "c", cloud: true };
const on = (lead, ages, x = {}) => ({ runner: { id: lead, cloud: lead === "c", lastSeen: t(ages[lead]) }, runners: Object.fromEntries(Object.entries(ages).map(([k, v]) => [k, { at: t(v), host: k.toUpperCase(), cloud: k === "c" }])), sharePcs: false, cloudHelp: false, ...x });
const R = (c) => [A, B, C].map((m) => roleOf(c, m, N)).join(" ");
assert.equal(R({}), "lead lead lead");
assert.equal(R(on("a", { a: 1, b: 1 })), "lead wait wait");
assert.equal(R(on("a", { a: 1, b: 1 }, { sharePcs: true })), "lead help wait");            // both PCs work
assert.equal(R(on("a", { a: 9, b: 1 }, { sharePcs: true })), "lead lead lead");            // the leading PC went off
assert.equal(R(on("a", { a: 1, b: 1 }, { preferRunner: "pc:b" })), "wait lead wait");      // he picked the other PC
assert.equal(R(on("b", { a: 1, b: 1 }, { preferRunner: "pc:b" })), "wait lead wait");
assert.equal(R(on("a", { a: 1, b: 1 }, { preferRunner: "pc:b", sharePcs: true })), "wait lead wait");     // picked: only that one works
assert.equal(R(on("a", { a: 1, b: 30 }, { preferRunner: "pc:b" })), "lead lead wait");     // the picked PC is off: a goes on (b leads once it is back)
assert.equal(R(on("a", { a: 1, c: 1 }, { preferRunner: "cloud" })), "lead wait lead");     // the cloud takes over when asked
assert.equal(R(on("c", { a: 1, c: 1 }, { preferRunner: "cloud" })), "wait wait lead");
assert.equal(R(on("c", { a: 1, c: 1 })), "lead lead lead");                                // a PC takes over from the cloud
assert.ok(leadOnly({ id: "social" })); assert.ok(!leadOnly({ id: "backend", dept: "build", role: "Backend Developer" })); 
// Who takes the next task
const W = (id, x = {}) => ({ id, status: "Waiting for PC runner", createdAt: t(0), ...x }), run = (id, pc) => ({ id, status: "Running", pc });
const C2 = (queue, x = {}) => on("a", { a: 1, b: 1, c: 1 }, { sharePcs: true, cloudHelp: false, queue, ...x }), who = (c, q, o) => bestFor(c, q, { now: N, ...o })?.id || null;
assert.equal(who(C2([]), W("n")), "a");                                                    // all free: the main PC
assert.equal(who(C2([run("1", "a")]), W("n")), "b");                                       // a is busy: the other PC
assert.equal(who(C2([run("1", "a"), run("2", "b")]), W("n")), "a");                        // equal again; the cloud is not used without his yes
assert.equal(who(C2([run("1", "a"), run("2", "b")], { cloudHelp: true }), W("n")), "a");   // the PCs have room: they come first
assert.equal(who(C2([run("1", "a"), run("2", "b")], { cloudHelp: undefined, parallelJobs: 1 }), W("n")), "c"); // the PCs are full: the cloud server
assert.equal(who(C2([], { preferRunner: "cloud" }), W("n")), "c"); assert.equal(who(C2([], { preferRunner: "pc:b" }), W("n")), "b"); // he picked one for all work
assert.equal(who(C2([1, 2, 3, 4].map((i) => run(String(i), i % 2 ? "a" : "b"))), W("n")), null); // four at once is the limit
assert.equal(who(C2([run("1", "a")]), W("n"), { leadOnly: true }), "a");                   // posting stays on the main PC
const off = C2([]); off.runners.b.at = t(30); assert.equal(who(off, W("n", { on: "b" })), null); assert.match(whereIs(off, W("n", { on: "b" }), N), /Waits for B \(it is off\)/);
const hotA = C2([run("1", "b")]); hotA.runners.a.cpu = 80; hotA.runners.a.mem = 90; assert.equal(who(hotA, W("n")), "b"); // a slow computer counts as busier
const noLogin = C2([run("1", "a")]); noLogin.runners.b.ready = false; assert.equal(who(noLogin, W("n")), "a");
assert.ok(mayTake(C2([run("1", "a")]), "b", W("n"), { now: N })); assert.ok(!mayTake(C2([run("1", "a")]), "a", W("n"), { now: N }));
assert.ok(mayTake(C2([run("1", "a")]), "a", W("n", { createdAt: t(2) }), { now: N }));      // b didn't take it for a minute
assert.ok(!mayTake(C2([]), "c", W("n", { createdAt: t(9) }), { now: N }));                  // the paid cloud never takes one by itself
assert.equal(roleOf(C2([W("n", { on: "cloud" })]), C, N), "help"); assert.equal(who(C2([]), W("n", { on: "cloud" })), "c");
// Move, schedule, start now
let c = C2([run("1", "a"), W("2")]); c = { ...c, ...moveJob(c, "1", "b") }; assert.ok(c.queue[0].moveRequest && c.queue[0].on === "b"); assert.match(whereIs(c, c.queue[0], N), /Moving to B/);
const at = parseAt(new Date(N + 3600000 + 5 * 3600000).toISOString().slice(0, 16)); assert.ok(Math.abs(Date.parse(at) - N - 3600000) < 61000); // Pakistan time
c = { ...c, ...laterJob(c, "2", at) }; assert.equal(c.queue[1].notBefore, at); assert.match(whereIs(c, c.queue[1], N), /^Starts /); c = { ...c, ...startNow(c, "2") }; assert.equal(c.queue[1].notBefore, null);
c = { ...c, ...laterJob(c, "1", at) }; assert.equal(c.queue[0].pauseRequest, at); assert.equal(parseAt("2020-01-01T10:00"), null);
assert.equal(findMachine(c, "the cloud server"), "cloud"); assert.equal(findMachine(c, "any"), ""); assert.equal(findMachine(c, "nothing"), null); assert.equal(machines({}).length, 1);
// Which Claude can run where, and what the server sees right now
const K = C2([], { runners: { a: { at: t(0), host: "A", claude: "plan" }, c: { at: t(0), cloud: true, claude: "none" } } });
assert.match(choiceProblem(K, "cloud", "plan"), /plan token/); assert.match(choiceProblem(K, "cloud", "auto"), /No API key/); assert.equal(choiceProblem({ ...K, claudeToken: "x" }, "cloud", "plan"), ""); assert.equal(choiceProblem({ ...K, anthropicKey: "x" }, "cloud", "auto"), ""); assert.equal(choiceProblem(K, "pc:a", "plan"), ""); assert.match(choiceProblem(K, "auto", "api"), /No API key/);
const L = withLive(K, { a: 60000, c: 1000 }); assert.ok(!machines(L).find((m) => m.id === "a").on && machines(L).find((m) => m.id === "c").on); assert.equal(roleOf(withLive(on("a", { a: 1, b: 1 }), { a: 60000, b: 10 }), B), "lead");
assert.match(nowLine({ ...K, anthropicKey: "x", planOut: { until: new Date(Date.now() + 3600000).toISOString() } }), /API key until .*limit/);
const pt = planTrouble; assert.equal(pt({ type: "system", subtype: "api_retry", attempt: 1, error: "rate_limit", usage_limit: { resets_at: 9 } }).why, "limit"); assert.equal(pt({ type: "system", subtype: "api_retry", attempt: 1, error: "overloaded" }), null); assert.equal(pt({ type: "rate_limit_event", rate_limit_info: { status: "allowed_warning" } }), null); assert.equal(pt({ type: "result", subtype: "success", is_error: true, result: "You've hit your limit · resets 3pm" }).why, "limit"); assert.equal(pt({ type: "result", subtype: "success", is_error: false, result: "The app's usage limit page is done" }), null);
async function* hang() { yield { type: "system", subtype: "init" }; await new Promise((r) => setTimeout(r, 5000)); } const t0 = Date.now(); await assert.rejects(async () => { for await (const _ of watched(hang(), { answer: 1 })); }, /not answering/); assert.ok(Date.now() - t0 < 2000);
// One computer, one entry (his screenshot: Administrator twice, Cloud server three times)
const old = (m) => new Date(Date.now() - m * 60000).toISOString(), S = { runner: { id: "x2", host: "Administrator", lastSeen: old(0) }, runners: { x1: { host: "Administrator", at: old(300) }, x2: { host: "Administrator", at: old(0), mid: "M1" }, n: { host: "NEOC-TECH-106", at: old(200) }, c1: { cloud: true, at: old(0) }, c2: { cloud: true, at: old(90) }, c3: { cloud: true, at: old(900) } }, preferRunner: "pc:x1", queue: [] };
assert.deepEqual(machines(S).map((m) => `${m.name}:${m.on}`).sort(), ["Administrator:true", "Cloud server:true", "NEOC-TECH-106:false"]); assert.equal(pickedOne(S, machines(S)).id, "x2"); assert.deepEqual(oldEntries(S, "x2"), ["x1"]);
assert.equal(machines({ ...S, runners: { ...S.runners, x1: { host: "Administrator", at: old(1), mid: "M2" } } }).filter((m) => /Administrator \(/.test(m.name)).length, 2); // really two computers with one name
assert.equal(machines({ runners: { c2: { cloud: true, at: old(90) }, c3: { cloud: true, at: old(900) }, x1: { host: "A", at: old(300) }, x2: { host: "A", at: old(400) } } }).length, 2); // all off: still one each
console.log("lead ok"); process.exit(0);
