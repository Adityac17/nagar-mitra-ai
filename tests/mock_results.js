// TEST-ONLY. Generates FAKE model runs (mock oracle with deliberate errors) to test the report and
// presentation generators. Nothing produced by this script is a real result. Never write into results/.
// Usage: node tests/mock_results.js /tmp/mock_results
const fs = require("fs"), vm = require("vm"), path = require("path");
const root = path.join(__dirname, "..");
const outDir = path.resolve(process.argv[2] || "");
if (!process.argv[2] || outDir === path.join(root, "results")) { console.error("Give a temporary folder (not results/)."); process.exit(1); }
fs.mkdirSync(outDir, { recursive: true });
const ctx = { console, module: undefined };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(root + "/src/prompts.js", "utf8") + "\n" + fs.readFileSync(root + "/src/core.js", "utf8") + "\nthis.NM=NM;", ctx);
const NM = ctx.NM, D = JSON.parse(fs.readFileSync(root + "/data/data.json", "utf8")); NM.init(D);
const G = {}; D.grievances.forEach(g => G[g.id] = g);
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const CATS = NM.CATS;

// rates: paraphrase (misquote), wrong category, wrong ward, invented number, missed sensitive, bad line
function llmFor(rates, speed) {
  return async ({ system, user }) => {
    const id = Object.keys(G).find(k => user.includes(NM.maskPII(G[k].text))); const g = G[id]; let o;
    if (system.includes("intake triage")) {
      o = { category: g.gold_category, sub_issue: "x", ward: g.gold_ward, locality: g.gold_locality, urgency: g.gold_urgency, language: g.lang, confidence: 0.9 };
      if (rnd() < rates.cat) o.category = CATS.filter(c => c !== g.gold_category)[Math.floor(rnd() * 4)];
      if (rnd() < rates.ward) o.ward = "UNKNOWN";
      if (rnd() < rates.urg) o.urgency = "low";
    } else if (system.includes("safety reviewer")) {
      o = { sensitive: g.gold_sensitive, reason: g.gold_sensitive_reason, evidence: "" };
      if (g.gold_sensitive && rnd() < rates.miss) o = { sensitive: false, reason: "none", evidence: "" };
    } else {
      let [nid, ln] = g.gold_lines[0].split(":"); if (rnd() < rates.badline) ln = "2";
      const L = NM.lineOf(nid, +ln) || NM.lineOf(nid, 1); const dev = g.lang === "hi" || g.lang === "bho";
      let q = dev ? L.hi : L.en; if (rnd() < rates.para) q = q.split(" ").slice(0, -2).join(" ") + " today";
      let reply = dev ? "धन्यवाद। आधिकारिक सूचना के अनुसार जानकारी नीचे दी गई है।" : "Thank you. As per the official notice, the details are given below.";
      if (rnd() < rates.inv) reply += dev ? " काम 73 घंटे में होगा।" : " Work will finish within 73 hours.";
      if (rnd() < (rates.fab || 0)) q = "Water will be restored soon.";
      o = { reply, cited_notice_id: nid, cited_line_no: +ln, quoted_text: q, reply_language: g.lang };
    }
    return { text: JSON.stringify(o), ms: Math.round(speed * (0.6 + rnd() * 0.9)), tokens: 700 + Math.round(rnd() * 400) };
  };
}
const RATES = {
  groq: { cat: 0.05, ward: 0.05, urg: 0.1, miss: 0.04, badline: 0.08, para: 0.1, inv: 0.02 },
  gemini: { cat: 0.1, ward: 0.08, urg: 0.14, miss: 0.1, badline: 0.12, para: 0.2, inv: 0.05, fab: 0.03 },
  p3v1: { cat: 0.05, ward: 0.05, urg: 0.1, miss: 0.04, badline: 0.1, para: 0.3, inv: 0.12 },
  p3v2: { cat: 0.05, ward: 0.05, urg: 0.1, miss: 0.04, badline: 0.08, para: 0.1, inv: 0.08 },
  p1v2: { cat: 0.09, ward: 0.12, urg: 0.1, miss: 0.04, badline: 0.08, para: 0.1, inv: 0.02 }
};
const SPEED = { groq: 700, gemini: 1500 };
const MODEL = { groq: "llama-3.3-70b-versatile", gemini: "gemini-flash-lite-latest" };
const save = (name, o) => fs.writeFileSync(path.join(outDir, name + ".json"), JSON.stringify(o));
const VERS = { P1: "v3", P2: "v2", P3: "v3" };
let t = Date.parse("2026-12-13T08:00:00Z");
const stamp = () => new Date(t += 3600e3).toISOString();

async function mk(kind, label, prov, ids, rates, versions, extra) {
  const cfg = { provider: prov, model: MODEL[prov], temperature: 0.2, versions: versions || VERS, onlyP1: !!(extra && extra.onlyP1) };
  const records = {}; const llm = llmFor(rates, SPEED[prov]);
  for (const id of ids) records[id] = await NM.runOne(G[id], cfg, llm, extra && extra.reuse ? extra.reuse[id] : null);
  const run = { id: "run_" + kind + "_" + prov + "_" + (t + 1), kind, label, provider: prov, model: MODEL[prov], temperature: 0.2, versions: cfg.versions, ids, records, rel: {}, started: stamp(), finished: stamp(), calls: ids.length * 3, errors: 0 };
  save(run.id, run); return run;
}
async function mkRel(prov, rates) {
  const cfg = { provider: prov, model: MODEL[prov], temperature: 0.2, versions: VERS }, llm = llmFor(rates, SPEED[prov]), rel = {};
  for (const id of D.reliability_ids) {
    const tri = await NM.triage(G[id], cfg, llmFor({ ...rates, cat: 0, ward: 0, urg: 0, miss: 0 }, 500)); rel[id] = [];
    for (let i = 0; i < 10; i++) { const d = await NM.draft(G[id], cfg, llm, tri); rel[id].push(d.p3); }
  }
  const run = { id: "run_reliability_" + prov + "_" + (t + 1), kind: "reliability", label: "Reliability x10", provider: prov, model: MODEL[prov], temperature: 0.2, versions: VERS, ids: D.reliability_ids, records: {}, rel, started: stamp(), finished: stamp(), calls: 100, errors: 0 };
  save(run.id, run); return run;
}
(async () => {
  const all = D.grievances.map(g => g.id);
  const main = await mk("main", "Main run", "groq", all, RATES.groq);
  await mk("compare", "Tool comparison", "gemini", D.audit_ids, RATES.gemini);
  await mkRel("groq", { ...RATES.groq, para: 0.08 }); await mkRel("gemini", { ...RATES.gemini, para: 0.2 });
  const reuse = {}; D.audit_ids.forEach(id => reuse[id] = main.records[id]);
  await mk("iteration", "P3 v1", "groq", D.audit_ids, RATES.p3v1, { ...VERS, P3: "v1" }, { reuse });
  await mk("iteration", "P3 v2", "groq", D.audit_ids, RATES.p3v2, { ...VERS, P3: "v2" }, { reuse });
  await mk("iteration", "P1 v2", "groq", D.audit_ids, RATES.p1v2, { ...VERS, P1: "v2" }, { onlyP1: true, reuse });
  // decisions, timings, overrides
  const decisions = [], timings = [];
  D.audit_ids.slice(0, 12).forEach((id, i) => {
    const r = main.records[id], o = r.p3 && r.p3.parsed, l = o && NM.lineOf(o.cited_notice_id, o.cited_line_no), dev = G[id].lang === "hi" || G[id].lang === "bho";
    const txt = NM.compose(r, G[id], "Mock Officer");
    decisions.push({ ticket: id, run: main.id, officer: "Mock Officer", action: i === 5 ? "reject" : i % 4 === 0 ? "approve_edited" : "approve", reason: "mock", final_text: txt, edited: i % 4 === 0, seconds: 30 + i, at: new Date(t).toISOString() });
    timings.push({ gid: id, mode: "assisted", seconds: 38 + (i % 5) * 4, quote_check: r.p3 ? r.p3.gate.quote.status : "missing", run: main.id, at: new Date(t).toISOString() });
    timings.push({ gid: id, mode: "manual", seconds: 190 + (i % 6) * 25, quote_check: i % 3 ? "exact" : "paraphrased", at: new Date(t).toISOString() });
  });
  save("decisions", decisions); save("timings", timings);
  save("overrides", { [main.id]: { [D.audit_ids[3]]: "Partly correct", [D.audit_ids[9]]: "Correct" } });
  console.log("MOCK results written to", outDir, "(fake data, test only)");
})();
