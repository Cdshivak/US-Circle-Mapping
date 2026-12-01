const C = require("./core.js");
const rows = require("./data/zips.json");
const idx = C.buildIndex(rows);
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FAIL:", m); } else console.log("ok  :", m); };

function run(q, r) {
  const p = C.parseLocationQuery(q);
  if (!p) return { err: "parse" };
  const res = C.resolveCenter(idx, p);
  if (!res.ok) return { err: res.error };
  const n = C.findNearby(idx, res.center, r);
  return { center: res.center, ...n, text: C.formatOutput(res.center, r, n.results, n.totalFound) };
}

let t = run("Austin, TX", 20);
console.log(t.text);
ok(t.results.length >= 5 && t.results.length <= 10, "Austin 20mi gives 5-10");
ok(t.results.some(x => x.name === "Round Rock"), "Austin includes Round Rock");
ok(!t.results.some(x => x.name === "Austin"), "origin excluded");

t = run("New york, NY", 15); console.log(t.text);
ok(t.results.some(x => x.state === "NJ"), "NYC 15mi reaches NJ");
t = run("newyork ny", 15); ok(!t.err && t.center.city === "New York", "'newyork ny' typo handled");
t = run("Jersey City, NJ", 10); console.log(t.text);
ok(t.results.some(x => x.name === "New York"), "Jersey City reaches New York");
t = run("Los Angeles, CA", 40); console.log(t.text);
ok(t.results.some(x => /Santa Monica|Pasadena|Burbank|Glendale/.test(x.name)), "LA neighbors found");
t = run("Washington, DC", 10); console.log(t.text);
ok(t.results.some(x => x.name === "Arlington" || x.name === "Alexandria"), "DC reaches VA (old prefix window missed this)");
t = run("78701", 20); ok(t.center.label === "Austin, TX", "ZIP lookup 78701");
t = run("78701-1234", 20); ok(!t.err, "ZIP+4 accepted");
t = run("Dallas, TX", 25); console.log(t.text);
t = run("Springfield", 10); console.log(t.err); ok(/multiple states/.test(t.err), "ambiguous city gives clear error");
t = run("Austin", 10); ok(t.center && t.center.state === "TX", "bare major city resolved");
t = run("St. Louis, MO", 15); ok(!t.err, "St. Louis normalization");
t = run("Saint Louis MO", 15); ok(!t.err, "Saint Louis normalization");
t = run("Nowhereville, TX", 10); ok(/not found/.test(t.err), "unknown city -> not found");
t = run("00000", 10); ok(/not found/.test(t.err), "unknown ZIP -> not found");
t = run("Austin, ZZ", 10); ok(t.err, "bad state rejected");
t = run("Salt Lake City, UT", 10); ok(!t.err, "multi-word city, 2-letter-ish words parse");
t = run("Winnemucca, NV", 5); console.log(t.text); ok(t.totalFound < 5 && /Only \d+ found/.test(t.text), "sparse area warns honestly");
t = run("Honolulu, HI", 20); ok(!t.err && t.results.length > 0, "Hawaii works");
t = run("Anchorage, AK", 30); ok(!t.err, "Alaska works");
let s0=Date.now(); run("Chicago, IL", 100); ok(Date.now()-s0 < 300, `100mi search fast (${Date.now()-s0}ms)`);
ok(Math.abs(C.haversineMiles(30.27,-97.74,32.78,-96.80)-182)<5, "haversine Austin-Dallas ~182mi");

// ---- suggestions ----
let sg = C.suggest(idx, "aus"); console.log(sg.map(x=>x.label).join(" | "));
ok(sg.length>0 && sg[0].label==="Austin, TX", "suggest 'aus' ranks Austin, TX first");
sg = C.suggest(idx, "new y"); ok(sg.some(x=>x.label==="New York, NY"), "suggest 'new y' includes New York, NY");
sg = C.suggest(idx, "austin, t"); ok(sg.length>0 && sg.every(x=>x.label.includes(", T")), "suggest respects state prefix after comma");
sg = C.suggest(idx, "austin tx"); ok(sg.some(x=>x.label==="Austin, TX"), "suggest handles 'austin tx' without comma");
sg = C.suggest(idx, "787"); ok(sg.length===8 && sg[0].value.startsWith("787"), "suggest ZIP prefix");
ok(C.suggest(idx, "").length===0 && C.suggest(idx,"zzzzzz").length===0, "suggest empty/no-match -> []");
ok(C.suggest(idx, "springf").length<=8, "suggest capped at limit");

// ---- fuzzy ----
function fz(q){const p=C.parseLocationQuery(q);return C.closestCities(idx,p.city,p.state,4);}
let f = fz("Austn, TX"); console.log(JSON.stringify(f));
ok(f[0] && f[0].name==="Austin" && f[0].distance===1, "Austn -> Austin (d=1)");
f = fz("Dalas, TX"); ok(f[0] && f[0].name==="Dallas" && f[0].distance===1, "Dalas -> Dallas");
f = fz("Housten, TX"); ok(f[0] && f[0].name==="Houston", "Housten -> Houston");
f = fz("Chicgo, IL"); ok(f[0] && f[0].name==="Chicago", "Chicgo -> Chicago");
f = fz("San Fransisco, CA"); console.log(JSON.stringify(f)); ok(f[0] && f[0].name==="San Francisco", "San Fransisco -> San Francisco");
f = fz("Austin, CA"); console.log(JSON.stringify(f)); ok(f.some(x=>x.name==="Austin"&&x.state==="TX"), "wrong state: Austin, CA suggests Austin, TX");
f = fz("Xqzvbnm, TX"); ok(f.length===0, "gibberish -> no suggestions");
f = fz("Ab, TX"); ok(f.length===0, "too-short input -> no suggestions");
ok(C.editDistance("kitten","sitting",5)===3, "editDistance kitten/sitting=3");
let s=Date.now(); fz("Phoneix, AZ"); fz("Zzzzzzzz"); ok(Date.now()-s<400, `fuzzy fast (${Date.now()-s}ms)`);
f = fz("Phoneix, AZ"); ok(f[0] && f[0].name==="Phoenix", "Phoneix (transposition) -> Phoenix");
{ const r=run("Austin, TX",20); const o=C.formatOrString(r.center,r.results); console.log(o);
  ok(o.startsWith('"Austin, TX" OR "') && o.split(" OR ").length===r.results.length+1 && !/OR $/.test(o), "OR string format"); }
console.log(fail ? `\n${fail} FAILED` : "\nALL PASSED"); process.exit(fail?1:0);
