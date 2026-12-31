// Voice-overs from a script: a studio voice (OpenAI) or Shahnawaz's own cloned voice (ElevenLabs), with the keys he
// saved on the Connect page. Long scripts are cut at sentence ends and joined. Only his own voice is ever cloned.
import fs from "node:fs";

export function splitScript(text, max = 2500) {
  const parts = []; let cur = "";
  for (const s of String(text).trim().split(/(?<=[.!?۔؟।\n])\s+/)) {
    for (let rest = s; rest;) { const bit = rest.slice(0, max); rest = rest.slice(max); if ((cur + " " + bit).length > max && cur) { parts.push(cur); cur = ""; } cur = cur ? `${cur} ${bit}` : bit; }
  }
  if (cur) parts.push(cur); return parts;
}
export async function voiceOver({ text, out, mine, voice, style, openaiKey, eleven, fetchImpl = fetch }) {
  const chunks = [];
  if (mine && !(eleven?.apiKey && eleven?.voiceId)) throw new Error("His own voice isn't set up yet: Connect → My voice (ElevenLabs key + a voice sample).");
  if (!mine && !openaiKey) throw new Error("No OpenAI key saved. Use a free tool in the browser instead (Google AI Studio speech with his Google account) or ask him to add the key on the Connect page.");
  const parts = splitScript(text, mine ? 2500 : 3500);
  for (const p of parts) {
    const r = mine
      ? await fetchImpl(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(eleven.voiceId)}?output_format=mp3_44100_128`, { method: "POST", headers: { "xi-api-key": eleven.apiKey, "content-type": "application/json" }, body: JSON.stringify({ text: p, model_id: eleven.model || "eleven_v3" }) })
      : await fetchImpl("https://api.openai.com/v1/audio/speech", { method: "POST", headers: { authorization: `Bearer ${openaiKey}`, "content-type": "application/json" }, body: JSON.stringify({ model: "gpt-4o-mini-tts", voice: voice || "onyx", input: p, instructions: style || "Professional, warm narrator. Natural Pakistani Urdu pronunciation when the text is Urdu.", response_format: "mp3" }) });
    if (!r.ok) throw new Error(`${mine ? "ElevenLabs" : "OpenAI"} said ${r.status}: ${(await r.text()).slice(0, 200)}`);
    chunks.push(Buffer.from(await r.arrayBuffer()));
  }
  fs.writeFileSync(out, Buffer.concat(chunks)); // mp3 frames can be joined as they are
  return { out, parts: parts.length };
}
export async function cloneVoice({ apiKey, name, files, fetchImpl = fetch }) {
  const fd = new FormData(); fd.append("name", name); fd.append("description", "Shahnawaz's own voice, recorded by him for RTL videos");
  for (const f of files) fd.append("files", new Blob([f.data], { type: f.type || "audio/mpeg" }), f.name);
  const r = await fetchImpl("https://api.elevenlabs.io/v1/voices/add", { method: "POST", headers: { "xi-api-key": apiKey }, body: fd }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`ElevenLabs said ${r.status}: ${String(j.detail?.message || j.detail || "").slice(0, 200)}`);
  return j.voice_id;
}
