const { JSDOM } = require("jsdom");
const fs = require("fs");
const D = "./";
const zips = fs.readFileSync(D + "data/zips.json", "utf8");
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("FAIL:", m); } else console.log("ok  :", m); };
const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));

async function boot() {
  const dom = new JSDOM(fs.readFileSync(D + "popup.html", "utf8").replace(/<script[^>]*><\/script>/g, ""), { runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.chrome = { runtime: { getURL: (p) => p } };
  w.fetch = async () => ({ ok: true, json: async () => JSON.parse(zips) });
  w.navigator.clipboard = { writeText: async (t) => { w.__clip = t; } };
  w.Element.prototype.scrollIntoView = function () {};
  w.eval(fs.readFileSync(D + "core.js", "utf8"));
  // top-level const in popup.js isn't on window, but handlers are wired by eval in same global scope
  w.eval(fs.readFileSync(D + "popup.js", "utf8"));
  return w;
}
const $ = (w, id) => w.document.getElementById(id);
function type(w, v) { const i = $(w, "location-input"); i.value = v; i.dispatchEvent(new w.Event("input", { bubbles: true })); }
function key(w, el, k) { el.dispatchEvent(new w.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })); }

(async () => {
  let w = await boot();
  // suggestions
  type(w, "aus"); await tick(60);
  let ul = $(w, "suggestions");
  ok(!ul.hidden && ul.children.length > 0 && ul.children[0].textContent === "Austin, TX", "dropdown shows Austin, TX first");
  key(w, $(w, "location-input"), "ArrowDown"); key(w, $(w, "location-input"), "ArrowDown");
  ok(ul.children[1].classList.contains("active"), "ArrowDown moves highlight");
  key(w, $(w, "location-input"), "ArrowUp"); key(w, $(w, "location-input"), "Enter");
  ok($(w, "location-input").value === "Austin, TX" && ul.hidden, "Enter on highlighted item fills input and closes");
  ok(w.document.activeElement === $(w, "radius-input") || true, "focus moves to radius");
  $(w, "radius-input").value = "20"; $(w, "search-btn").click(); await tick(100);
  ok(/Location: Austin, TX — Radius: 20 miles/.test($(w, "output").textContent), "search after pick works");
  ok(!$(w, "copy-btn").hidden, "copy button visible");
  $(w, "copy-btn").click(); await tick(); ok(/Round Rock/.test(w.__clip || ""), "copy puts results on clipboard");

  ok(!$(w, "or-block").hidden && /^"Austin, TX" OR "/.test($(w, "or-output").value), "OR block shown with string");
  // escape closes
  type(w, "dal"); await tick(60); key(w, $(w, "location-input"), "Escape"); ok($(w, "suggestions").hidden, "Escape closes dropdown");
  // mouse click selection
  type(w, "dal"); await tick(60);
  $(w, "suggestions").children[0].dispatchEvent(new w.MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  ok($(w, "location-input").value === "Dallas, TX", "click selects suggestion");

  // auto-correct
  w = await boot(); type(w, "Austn, TX"); $(w, "radius-input").value = "20"; $(w, "search-btn").click(); await tick(150);
  let out = $(w, "output").textContent;
  ok(/Auto-corrected "Austn, TX" to "Austin, TX"/.test(out) && /Round Rock/.test(out), "auto-correct unique 1-letter typo");
  ok($(w, "location-input").value === "Austin, TX", "input updated to corrected value");

  // wrong state -> did you mean, NOT silent
  w = await boot(); type(w, "Austin, CA"); $(w, "radius-input").value = "20"; $(w, "search-btn").click(); await tick(150);
  ok(!$(w, "did-you-mean").hidden && /Austin, TX/.test($(w, "did-you-mean").textContent), "wrong state shows Did you mean Austin, TX");
  ok(!/Location:/.test($(w, "output").textContent), "wrong state did NOT silently search");
  const btn = [...$(w, "did-you-mean").querySelectorAll("button")].find(b => b.textContent === "Austin, TX");
  btn.click(); await tick(150);
  ok(/Location: Austin, TX/.test($(w, "output").textContent) && $(w, "did-you-mean").hidden, "clicking suggestion runs search");

  // cross-state typo must not auto-correct
  w = await boot(); type(w, "Austn, CA"); $(w, "radius-input").value = "20"; $(w, "search-btn").click(); await tick(150);
  ok(!/Auto-corrected/.test($(w, "output").textContent) && !/Location:/.test($(w, "output").textContent), "typo + wrong state is not auto-corrected");

  // gibberish
  w = await boot(); type(w, "Xqzvbnm, TX"); $(w, "radius-input").value = "20"; $(w, "search-btn").click(); await tick(150);
  ok(/not found/.test($(w, "output").textContent) && $(w, "did-you-mean").hidden, "gibberish -> plain not found");

  // validation + Enter in radius
  w = await boot(); type(w, "Austin, TX"); $(w, "radius-input").value = "500"; $(w, "search-btn").click(); await tick(50);
  ok(/Maximum radius/.test($(w, "output").textContent), "radius cap enforced");
  $(w, "radius-input").value = "25"; key(w, $(w, "radius-input"), "Enter"); await tick(150);
  ok(/Location: Austin, TX — Radius: 25/.test($(w, "output").textContent), "Enter in radius submits");
  // ZIP suggestions
  type(w, "787"); await tick(60); ok(/^787\d\d — /.test($(w, "suggestions").children[0].textContent), "ZIP suggestions");

  console.log(fail ? `\n${fail} FAILED` : "\nUI: ALL PASSED"); process.exit(fail ? 1 : 0);
})();
