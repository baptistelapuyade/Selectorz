// Board-Render mit einfacher DC-Template-Logik (nur lokal, nie committen)
import { chromium } from "playwright";
import fs from "node:fs";
const [,, file, out, w, props = "{}", h = "1000", full = "1"] = process.argv;
let html = fs.readFileSync(file, "utf8").replace(/<script src="\.\/support\.js"><\/script>/, "");
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome" });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on("pageerror", (e) => console.log("ERR", e.message));
await p.setContent(html.replace(/<script type="text\/x-dc"[^>]*>[\s\S]*?<\/script>/, ""), { waitUntil: "load" });
const m = html.match(/<script type="text\/x-dc"[^>]*data-props='([^']*)'[^>]*>([\s\S]*?)<\/script>/) || html.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/);
const defs = m && m.length === 3 ? JSON.parse(m[1]) : {};
const src = m ? m[m.length - 1] : "class Component extends DCLogic { renderVals(){return {}} }";
await p.evaluate(({ src, defs, over }) => {
  const props = {};
  for (const [k, v] of Object.entries(defs)) if (v && typeof v === "object" && "default" in v) props[k] = v.default;
  Object.assign(props, over);
  class DCLogic { constructor(pr) { this.props = pr || {}; this.state = {}; } setState() {} }
  const C = new Function("DCLogic", src + "; return Component;")(DCLogic);
  const inst = new C(props);
  const vals = inst.renderVals();
  const ev = (expr, scope) => { try { return new Function(...Object.keys(scope), "return (" + expr + ");")(...Object.values(scope)); } catch { return undefined; } };
  const sub = (s, scope) => s.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, e) => { const v = ev(e, scope); return v == null || typeof v === "function" ? "" : String(v); });
  const one = (s, scope) => { const mm = s.match(/^\{\{\s*([^}]+?)\s*\}\}$/); return mm ? ev(mm[1], scope) : s; };
  const render = (node, scope) => {
    if (node.nodeType === 3) return [document.createTextNode(sub(node.textContent, scope))];
    if (node.nodeType !== 1) return [];
    const tag = node.tagName.toLowerCase();
    if (tag === "helmet") return [];
    if (tag === "dc-import") return [];
    if (tag === "sc-for") {
      const list = one(node.getAttribute("list"), scope) || [];
      const as = node.getAttribute("as");
      return list.flatMap((it) => [...node.childNodes].flatMap((c) => render(c, { ...scope, [as]: it })));
    }
    if (tag === "sc-if") {
      const v = one(node.getAttribute("value"), scope);
      return v ? [...node.childNodes].flatMap((c) => render(c, scope)) : [];
    }
    const el = document.createElement(node.tagName);
    for (const a of node.attributes) {
      if (/^on[A-Z]/.test(a.name) || /^on/i.test(a.name)) continue;
      el.setAttribute(a.name, sub(a.value, scope));
    }
    if (tag === "input" && el.getAttribute("value") != null) el.value = el.getAttribute("value");
    for (const c of node.childNodes) for (const r of render(c, scope)) el.appendChild(r);
    return [el];
  };
  const x = document.querySelector("x-dc");
  const helm = x.querySelector("helmet");
  if (helm) for (const c of [...helm.children]) document.head.appendChild(c.cloneNode(true));
  const outNodes = [...x.childNodes].flatMap((c) => render(c, { ...vals }));
  x.replaceWith(...outNodes);
}, { src, defs, over: JSON.parse(props) });
await p.waitForTimeout(1500);
await p.screenshot({ path: out, fullPage: full === "1" });
await b.close();
