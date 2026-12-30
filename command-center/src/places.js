import { DEPTS } from "./team.js";

// "Take me to the web department", "Bilal ke paas le chalo", "ویب ڈیپارٹمنٹ دکھاؤ" → a place in the building, or null.
const PLACE_WORDS = { web: /web|ویب|वेब/i, app: /\bapp|android|ایپ|ऐप/i, maint: /maint|fix|security|مینٹیننس/i, video: /video|ویڈیو|वीडियो|studio/i,
  marketing: /market|social|مارکیٹنگ|मार्केटिंग/i, company: /company|legal|secp|کمپنی|कंपनी/i, office: /office|ndma|آفس|ऑफिस/i, ceo: /my office|ceo|میرے آفس|मेरे ऑफिस|اپنے آفس/i };
export function placeFrom(text, team, findAgent) {
  if (!/take me|go to|show me|move to|le cha|lay cha|لے چل|لے جا|دکھا|चल|ले चल|दिखा|jao|chalo/i.test(text)) return null;
  if (PLACE_WORDS.ceo.test(text)) return { id: "ceo", label: "your office" };
  const f = findAgent?.(text, team); if (f) return { id: f.agent.id, label: f.agent.name };
  for (const d of DEPTS) if (PLACE_WORDS[d.id]?.test(text)) return { id: d.id, label: d.title };
  return null;
}
