import assert from "node:assert/strict"; import crypto from "node:crypto";
import { expenseTotals, moneyRows } from "../rb/desks.js"; import { makeRecordings, groups, openPiece } from "../recordings.mjs";
const now = new Date("2027-01-20T18:00:00+05:00"), d = (day, h = 12) => `2027-01-${String(day).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00+05:00`; let n = 0;
const x = (o) => ({ id: `e${++n}`, currency: "PKR", dir: "out", category: "Other", by: "mail", src: "bank@hbl", ...o }), T = (l, off) => expenseTotals(l, now, off);
// Salary into HBL, 3000 moved to Meezan (both banks write), Anthropic paid from Meezan (bank in PKR + receipt in USD)
let l = [x({ amount: 156000, dir: "in", kind: "income", bank: "HBL", date: d(1) }),
  x({ amount: 3000, kind: "own_transfer", bank: "HBL", date: d(5) }), x({ amount: 3000, dir: "in", kind: "own_transfer", bank: "Meezan", src: "no-reply@meezan", date: d(5) }),
  x({ amount: 2850, kind: "purchase", bank: "Meezan", merchant: "ANTHROPIC CLAUDE", src: "no-reply@meezan", date: d(5, 14) }), x({ amount: 10, currency: "USD", kind: "purchase", merchant: "Anthropic, PBC", src: "invoice@stripe", date: d(5, 15) })];
let t = T(l); assert.deepEqual(t.month, { PKR: 2850 }); assert.deepEqual(t.income, { PKR: 156000 }); assert.deepEqual(t.moved, { PKR: 3000 });
// The mail didn't say whose account it was: same money out and in at two banks is still a move; then on to JazzCash, then a purchase
l = [x({ amount: 2000, kind: "person", bank: "HBL", date: d(6) }), x({ amount: 2000, dir: "in", kind: "income", bank: "Easypaisa", date: d(6, 13) }), x({ amount: 2000, kind: "own_transfer", bank: "Easypaisa", date: d(6, 14) }), x({ amount: 2000, kind: "purchase", bank: "JazzCash", merchant: "Canva", date: d(6, 15) })];
t = T(l); assert.deepEqual(t.month, { PKR: 2000 }); assert.deepEqual(t.income, {});
// Money really sent to somebody, a fee, a refund
t = T([x({ amount: 5000, kind: "person", bank: "HBL", merchant: "Ali", date: d(7) }), x({ amount: 20, kind: "fee", date: d(7) }), x({ amount: 500, dir: "in", kind: "refund", date: d(8) })]); assert.deepEqual(t.month, { PKR: 4520 });
// Cash: 10000 taken out, 500 petrol and 1500 food said by voice: 10000 in total; without cash they count by themselves
t = T([x({ amount: 10000, kind: "cash", category: "Cash withdrawal", date: d(9) }), x({ amount: 500, by: "me", src: undefined, merchant: "Petrol", category: "Transport", date: d(10) }), x({ amount: 1500, by: "rec", src: undefined, category: "Food", date: d(10) })]); assert.deepEqual(t.month, { PKR: 10000 }); assert.equal(t.cats.Food, 1500); assert.equal(t.cats["Cash withdrawal"], 8000);
// He says it and the bank writes it: once. Two equal payments in two mails of the same bank: two.
assert.deepEqual(T([x({ amount: 700, by: "me", src: undefined, date: d(11, 10) }), x({ amount: 700, kind: "purchase", merchant: "PSO", date: d(11, 11) })]).month, { PKR: 700 });
assert.deepEqual(T([x({ amount: 700, kind: "purchase", merchant: "PSO", date: d(11, 11) }), x({ amount: 700, kind: "purchase", merchant: "PSO", date: d(11, 20) })]).month, { PKR: 1400 });
// Somebody else's inbox or account doesn't count; his own choice wins
l = [x({ amount: 900, mine: false, holder: "Other", date: d(12) }), x({ amount: 800, account: "b@x", date: d(12) }), x({ amount: 300, kind: "own_transfer", force: true, date: d(12) }), x({ amount: 50, force: false, date: d(12) })]; assert.deepEqual(T(l, ["b@x"]).month, { PKR: 300 });
assert.deepEqual(T([x({ amount: 100, category: "Transfer", date: d(3) }), x({ amount: 40, category: "Food", date: d(3) })]).month, { PKR: 40 }); // entries from before
// Recordings
const P = (min, id) => ({ id, at: Date.now() - min * 60000, secs: 300, dev: "d" }); assert.deepEqual(groups([P(200, "a"), P(195, "b"), P(100, "c")]).map((g) => g.length), [2, 1]);
const key = crypto.randomBytes(32), seal = (b, id) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv); c.setAAD(Buffer.from(`rtl-rec/v1:${id}`)); return Buffer.concat([iv, c.update(b), c.final(), c.getAuthTag()]); };
assert.equal(openPiece(seal(Buffer.from("hi"), "a"), key.toString("base64"), "a").toString(), "hi"); assert.throws(() => openPiece(seal(Buffer.from("hi"), "a"), key.toString("base64"), "b"));
let store = [P(200, "a"), P(195, "b"), P(3, "live")]; const book = { settings: { commandCenter: { recKeys: { d: { key: key.toString("base64") } } } } }, said = []; const c = () => book.settings.commandCenter;
const run = makeRecordings({ cc: c, mutate: async (f) => f(book), log: () => {}, alert: async (a) => said.push(a), uploadFile: async (f) => ({ id: "f", name: f.name }), rawFetch: async (p) => ({ arrayBuffer: async () => seal(Buffer.from("sound"), p.split("/")[3]) }),
  api: async (p, o) => { if (o?.method === "DELETE") { store = store.filter((y) => y.id !== p.split("/").pop()); return {}; } return { list: store }; }, fetchImpl: async () => ({ ok: true, json: async () => ({ text: "500 petrol dala" }) }), ai: async () => '{"summary":"Office day.","todo":["Call Ali"],"health":["Walked 30 minutes"],"spending":[{"amount":500,"merchant":"Petrol","category":"Transport"}]}' });
await run(); assert.equal(said[0].title, "Recordings are waiting"); assert.equal(store.length, 3); assert.match(c().recWait.why, /OpenAI key/); // no key: nothing lost
c().openai = { apiKey: "sk-x" }; const run2 = makeRecordings({ cc: c, mutate: async (f) => f(book), log: console.log, alert: async (a) => said.push(a), uploadFile: async (f) => ({ id: "f", name: f.name }), rawFetch: async (p) => ({ arrayBuffer: async () => seal(Buffer.from("sound"), p.split("/")[3]) }), api: async (p, o) => { if (o?.method === "DELETE") { store = store.filter((y) => y.id !== p.split("/").pop()); return {}; } return { list: store }; }, fetchImpl: async () => ({ ok: true, json: async () => ({ text: "500 petrol dala" }) }), ai: async () => '{"summary":"Office day.","todo":["Call Ali"],"health":["Walked 30 minutes"],"spending":[{"amount":500,"merchant":"Petrol","category":"Transport"}]}' });
await run2(); assert.equal(store.length, 1); assert.equal(c().desk.diary.length, 1); assert.match(c().desk.diary[0].note, /Walked 30 minutes/); assert.equal(c().expenses[0].amount, 500); assert.equal(c().recWait.n, 1); console.log("money and recordings ok");
