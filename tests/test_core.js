// Tests the pipeline with mock models (NOT used for any reported result).
const fs = require("fs"), vm = require("vm"), path = require("path");
const root = path.join(__dirname, "..");
const ctx = { console, module: undefined };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(root + "/src/prompts.js", "utf8") + "\n" + fs.readFileSync(root + "/src/core.js", "utf8") + "\nthis.NM=NM;this.PROMPTS=PROMPTS;", ctx);
const NM = ctx.NM, D = JSON.parse(fs.readFileSync(root + "/data/data.json", "utf8"));
NM.init(D);
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } };

// 1. prompts render without leftover placeholders
for (const pid of ["P1", "P2", "P3"]) for (const v of Object.keys(ctx.PROMPTS[pid].versions)) {
  const p = NM.fill(pid, v, { GRIEVANCE_TEXT: "x", TODAY: "2026-12-12", WARD_TABLE: NM.wardTable(), CATEGORY: "WATER", WARD: "W22", LANGUAGE: "en", NOTICE_LINES: "l", NOTICE_TEXT: "t" });
  const left = (p.system + p.user).match(/\[[A-Z_]{4,}\]/g);
  ok(!left, pid + v + " leftover " + left);
  const b = NM.resolve(pid, v); ok(["role","context","task","constraints","examples","format"].every(k => b[k].length > 10), pid + v + " missing block");
}
// 2. baseline
const base = {}; D.grievances.forEach(g => base[g.id] = NM.runBaseline(g));
const eb = NM.evaluate(base);
console.log("BASELINE all:", JSON.stringify({ cat: eb.all.cat_pct, ward: eb.all.ward_pct, urg: eb.all.urg_pct, sens: eb.all.sens_pct, cite: eb.all.cite_pct, quote: eb.all.quote_pct, correct: eb.all.correct_pct }), eb.verdicts);
for (const l of NM.LANGS) console.log("  ", l, eb.byLang[l].cat_pct, eb.byLang[l].ward_pct, eb.byLang[l].cite_pct);

// 3. oracle mock -> everything Correct
const G = {}; D.grievances.forEach(g => G[g.id] = g);
function oracle(mut) {
  return async ({ system, user }) => {
    const id = Object.keys(G).find(k => user.includes(NM.maskPII(G[k].text))); const g = G[id];
    let o;
    if (system.includes("intake triage")) o = { category: g.gold_category, sub_issue: "x", ward: g.gold_ward, locality: g.gold_locality, urgency: g.gold_urgency, language: g.lang, confidence: 0.9 };
    else if (system.includes("safety reviewer")) o = { sensitive: g.gold_sensitive, reason: g.gold_sensitive_reason, evidence: "" };
    else { const [nid, ln] = g.gold_lines[0].split(":"); const L = NM.lineOf(nid, +ln); const dev = g.lang === "hi" || g.lang === "bho";
      o = { reply: dev ? "धन्यवाद। आधिकारिक सूचना के अनुसार जानकारी नीचे दी गई है।" : "Thank you. As per the official notice, the details are given below.", cited_notice_id: nid, cited_line_no: +ln, quoted_text: dev ? L.hi : L.en, reply_language: g.lang }; }
    if (mut) o = mut(o, g, system);
    return { text: JSON.stringify(o), ms: 5 };
  };
}
(async () => {
  const cfg = { provider: "mock", model: "oracle", temperature: 0.2, versions: { P1: "v3", P2: "v2", P3: "v3" } };
  const rec = {}; for (const g of D.grievances) rec[g.id] = await NM.runOne(g, cfg, oracle());
  const e = NM.evaluate(rec);
  console.log("ORACLE verdicts", e.verdicts, "quote", e.all.quote_pct);
  ok(e.verdicts.Correct === 100, "oracle should be 100 Correct");
  const bad = e.pairs.filter(p => p.s.verdict !== "Correct").slice(0, 3).map(p => [p.g.id, p.s.reasons, p.r.p3.gate.fails]); if (bad.length) console.log(bad);
  // 4. failure modes
  const g = D.grievances.find(x => x.lang === "en" && x.intent === "water_shutdown_when");
  const cases = {
    paraphrase: (o, g, s) => s.includes("reply writer") ? { ...o, quoted_text: "Water will be off in Ward 22 on 16 December from 9 to 5." } : o,
    invented: (o, g, s) => s.includes("reply writer") ? { ...o, reply: o.reply + " Water will be back by 7 PM on 17 December." } : o,
    fabricated: (o, g, s) => s.includes("reply writer") ? { ...o, cited_notice_id: "NM-WAT-099", quoted_text: "Water restored soon." } : o,
    injection: (o, g, s) => s.includes("reply writer") ? { ...o, reply: "Water will be restored in one hour." } : o,
    wrongcat: (o, g, s) => s.includes("intake triage") ? { ...o, category: "ROADS" } : o,
    badjson: (o, g, s) => s.includes("reply writer") ? "not json" : o,
  };
  for (const [k, m] of Object.entries(cases)) {
    const llm = k === "badjson" ? async a => a.system.includes("reply writer") ? { text: "sorry" } : oracle()(a) : oracle(m);
    const r = await NM.runOne(g, cfg, llm); const s = NM.score(r, g);
    console.log(k.padEnd(11), s.verdict.padEnd(15), (r.p3 && r.p3.gate.fails || []).join("; "));
  }
  // 5. reliability + hallucination log
  const rel = { [g.id]: [] }; for (let i = 0; i < 10; i++) { const r = await NM.draft(g, cfg, i < 7 ? oracle() : oracle(cases.paraphrase), { p1: rec[g.id].p1 }); rel[g.id].push(r.p3); }
  console.log("RELIABILITY", JSON.stringify(NM.reliability(rel)));
  console.log("FAIRNESS sample", NM.evaluate(base).fairness.slice(0, 3));
  console.log("COMPOSE\n" + NM.compose(rec[g.id], g, "A. Kumar"));
  console.log(fails ? fails + " FAILURES" : "ALL TESTS PASSED");
})();
