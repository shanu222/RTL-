// Background upload queue. Lives outside React, so uploads keep running while you move between pages.
// Files are still encrypted in the browser (files.js); finished files are attached to the latest copy of
// their record through the handler App registers, one at a time so vault saves never overwrite each other.
import { uploadFile, deleteFile, chunkCount } from "./files.js";

const PARALLEL_FILES = 2;
let jobs = [];
const listeners = new Set();
let mutateHandler = null; // (recId, fn) => Promise<boolean>, set by App: applies fn to the latest record and saves
let chain = Promise.resolve();

const emit = () => { jobs = [...jobs]; listeners.forEach((fn) => fn(jobs)); };
const patch = (job, p) => { Object.assign(job, p); emit(); };

export const subscribe = (fn) => { listeners.add(fn); fn(jobs); return () => listeners.delete(fn); };
export const getJobs = () => jobs;
export const activeCount = () => jobs.filter((j) => j.state === "queued" || j.state === "uploading" || j.state === "saving").length;
export const setMutateHandler = (fn) => { mutateHandler = fn; };
// Record changes from uploads and file deletes run one after another, each on the newest copy of the record.
export function mutate(recId, fn) {
  const step = chain.then(() => (mutateHandler ? mutateHandler(recId, fn) : false));
  chain = step.catch(() => {});
  return step;
}

export function enqueue(recId, recName, files) {
  for (const file of files) {
    jobs.push({ key: crypto.randomUUID(), id: crypto.randomUUID(), recId, recName, file, name: file.name, size: file.size,
      state: "queued", pct: 0, error: "", cancelled: false });
  }
  emit(); pump();
}

function pump() {
  const running = jobs.filter((j) => j.state === "uploading" || j.state === "saving").length;
  const waiting = jobs.filter((j) => j.state === "queued");
  for (const job of waiting.slice(0, Math.max(0, PARALLEL_FILES - running))) run(job);
}

async function run(job) {
  patch(job, { state: "uploading" });
  const cleanup = () => deleteFile({ id: job.id, chunks: chunkCount(job.size) }).catch(() => {});
  try {
    const meta = await uploadFile(job.file, (p) => patch(job, { pct: p }), { id: job.id, isCancelled: () => job.cancelled });
    if (job.cancelled) throw new Error("Upload cancelled.");
    patch(job, { state: "saving", pct: 1 });
    const ok = await mutate(job.recId, (rec) => ({ ...rec, attachments: [...(rec.attachments || []), meta], updatedAt: new Date().toISOString() }));
    if (!ok) { await cleanup(); throw new Error("Couldn't save it to the record (the record was deleted or the vault is locked)."); }
    patch(job, { state: "done", file: null });
  } catch (e) {
    if (job.cancelled) { await cleanup(); patch(job, { state: "cancelled", file: null }); }
    else { await cleanup(); patch(job, { state: "error", error: e.message || "Upload failed.", file: null }); }
  } finally { pump(); }
}

export function cancel(key) {
  const job = jobs.find((j) => j.key === key);
  if (!job) return;
  if (job.state === "queued") patch(job, { state: "cancelled", cancelled: true, file: null });
  else if (job.state === "uploading") patch(job, { cancelled: true });
}
export const cancelAll = () => jobs.forEach((j) => cancel(j.key));
export function clearFinished() { jobs = jobs.filter((j) => j.state === "queued" || j.state === "uploading" || j.state === "saving"); emit(); }
