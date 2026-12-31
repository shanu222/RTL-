import { useEffect } from "react";
// Less text at once, on every page: long explanations show one line and open with a tap; on Connect and Settings each
// section shows only its heading until it is opened. Works on the page as drawn, so new sections get it by themselves.
const isHead = (e) => e.matches("h3, b, .acc-head"), LONG = 85;
function tidy(root, sections) {
  for (const p of root.querySelectorAll("p.small")) {
    if (p.closest(".duet") || p.matches(".error, .bad-t, .ok-t") || p.querySelector("button, input, .badge")) continue;
    if (p.textContent.length > LONG) { if (!p.hasAttribute("data-more")) { p.setAttribute("data-more", "0"); p.tabIndex = 0; p.setAttribute("role", "button"); p.setAttribute("aria-expanded", "false"); } }
    else if (p.hasAttribute("data-more")) { p.removeAttribute("data-more"); p.removeAttribute("role"); p.removeAttribute("tabindex"); p.removeAttribute("aria-expanded"); }
  }
  if (!sections) return;
  for (const card of root.querySelectorAll(".card")) {
    let head = null;
    for (const e of card.children) {
      if (isHead(e)) { head = e; if (!e.hasAttribute("data-head")) { e.setAttribute("data-head", "0"); e.tabIndex = 0; e.setAttribute("role", "button"); e.setAttribute("aria-expanded", "false"); } continue; }
      const hide = head && head.getAttribute("data-head") === "0" && !e.matches(".primary.wide, .error, .bad-t");
      if (hide !== e.hasAttribute("data-hid")) hide ? e.setAttribute("data-hid", "") : e.removeAttribute("data-hid");
    }
  }
}
export function useTidy(ref, page, sections) {
  useEffect(() => {
    const root = ref.current; if (!root) return;
    let due = 0; const run = () => { due = 0; tidy(root, sections); }, soon = () => { due ||= requestAnimationFrame(run); };
    run(); const mo = new MutationObserver(soon); mo.observe(root, { childList: true, subtree: true, characterData: true });
    const flip = (e) => {
      if (e.type === "keydown" && !["Enter", " "].includes(e.key)) return;
      const t = e.target.closest("[data-head], [data-more]"); if (!t || !root.contains(t)) return;
      const inner = e.target.closest("a, button, input, select, textarea, label"); if ((inner && t.contains(inner)) || (e.type === "keydown" && e.target !== t)) return;
      if (e.type === "click" && String(getSelection())) return; // he is copying text
      if (e.type === "keydown") e.preventDefault();
      const a = t.hasAttribute("data-head") ? "data-head" : "data-more", on = t.getAttribute(a) === "0"; t.setAttribute(a, on ? "1" : "0"); t.setAttribute("aria-expanded", String(on)); tidy(root, sections);
    };
    root.addEventListener("click", flip); root.addEventListener("keydown", flip);
    return () => { mo.disconnect(); cancelAnimationFrame(due); root.removeEventListener("click", flip); root.removeEventListener("keydown", flip);
      for (const e of root.querySelectorAll("[data-hid], [data-head]")) { e.removeAttribute("data-hid"); e.removeAttribute("data-head"); } };
  }, [page, sections]);
}
