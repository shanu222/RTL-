import { roleOf, leadOnly } from "../lead.mjs"; import assert from "node:assert";
const N = Date.now(), t = (m) => new Date(N - m * 60000).toISOString(), A = { id: "a" }, B = { id: "b" }, C = { id: "c", cloud: true };
const on = (lead, ages, x = {}) => ({ runner: { id: lead, cloud: lead === "c", lastSeen: t(ages[lead]) }, runners: Object.fromEntries(Object.entries(ages).map(([k, v]) => [k, { at: t(v) }])), ...x });
const R = (c) => [A, B, C].map((m) => roleOf(c, m, N)).join(" ");
assert.equal(R({}), "lead lead lead");
assert.equal(R(on("a", { a: 1, b: 1 })), "lead wait wait");
assert.equal(R(on("a", { a: 1, b: 1 }, { sharePcs: true })), "lead help wait");            // both PCs work
assert.equal(R(on("a", { a: 9, b: 1 }, { sharePcs: true })), "lead lead lead");            // the leading PC went off
assert.equal(R(on("a", { a: 1, b: 1 }, { preferRunner: "pc:b" })), "wait lead wait");      // he picked the other PC
assert.equal(R(on("b", { a: 1, b: 1 }, { preferRunner: "pc:b" })), "wait lead wait");
assert.equal(R(on("a", { a: 1, b: 1 }, { preferRunner: "pc:b", sharePcs: true })), "help lead wait");
assert.equal(R(on("a", { a: 1, b: 30 }, { preferRunner: "pc:b" })), "lead lead wait");     // the picked PC is off: a goes on (b leads once it is back)
assert.equal(R(on("a", { a: 1, c: 1 }, { preferRunner: "cloud" })), "lead wait lead");     // the cloud takes over when asked
assert.equal(R(on("c", { a: 1, c: 1 }, { preferRunner: "cloud" })), "wait wait lead");
assert.equal(R(on("c", { a: 1, c: 1 })), "lead lead lead");                                // a PC takes over from the cloud
assert.ok(leadOnly({ id: "social" })); assert.ok(!leadOnly({ id: "backend", dept: "build", role: "Backend Developer" })); console.log("lead ok");
