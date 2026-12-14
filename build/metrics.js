// Computes every number used in the report and the presentation and writes build/metrics.json.
// Source of truth: src/prompts.js + src/core.js (loaded with vm, same way as tests/test_core.js),
// data/data.json and the saved runs in RESULTS_DIR (default: results/).
// Rule: a metric with no data is null. Nothing is invented or estimated here.
//
// Usage:  RESULTS_DIR=results node build/metrics.js [out.json]
const fs = require("fs"), vm = require("vm"), path = require("path");
const root = path.join(__dirname, "..");
const RES = path.resolve(process.env.RESULTS_DIR || path.join(root, "results"));
const OUT = path.resolve(process.argv[2] || process.env.METRICS_OUT || path.join(__dirname, "metrics.json"));

const ctx = { console, module: undefined };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(root + "/src/prompts.js", "utf8") + "\n" + fs.readFileSync(root + "/src/core.js", "utf8") + "\nthis.NM=NM;this.PROMPTS=PROMPTS;", ctx);
const NM = ctx.NM, PROMPTS = ctx.PROMPTS;
const D = JSON.parse(fs.readFileSync(root + "/data/data.json", "utf8"));
NM.init(D);
const G = {}; D.grievances.forEach(g => G[g.id] = g);
const AUDIT = D.audit_ids, LANGS = NM.LANGS;

/* ---------- load results ---------- */
function readJSON(f, dflt) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return dflt; } }
const files = fs.existsSync(RES) ? fs.readdirSync(RES).filter(f => f.endsWith(".json")) : [];
const runs = [];
files.forEach(f => {
  const j = readJSON(path.join(RES, f), null);
  if (j && typeof j === "object" && !Array.isArray(j) && j.kind && j.provider && (j.records || j.rel)) { if (!j.id) j.id = f.replace(/\.json$/, ""); runs.push(j); }
});
runs.sort((a, b) => String(b.started || "").localeCompare(String(a.started || "")));
const overrides = readJSON(path.join(RES, "overrides.json"), {});
const decisions = readJSON(path.join(RES, "decisions.json"), []);
const timings = readJSON(path.join(RES, "timings.json"), []);
const rubric = readJSON(path.join(RES, "rubric.json"), {});
const reflection = readJSON(path.join(RES, "reflection.json"), {});

const recCount = r => Object.keys(r.records || {}).length;
const aiRuns = (() => { const l = runs.filter(r => (r.kind === "main" || r.kind === "compare") && recCount(r) > 0); return l.filter(r => r.kind === "main").concat(l.filter(r => r.kind !== "main")); })();
const mainRun = runs.find(r => r.kind === "main" && recCount(r) > 0) || null;
const relRuns = runs.filter(r => r.kind === "reliability" && Object.keys(r.rel || {}).length > 0);
const iterRuns = runs.filter(r => r.kind === "iteration" && recCount(r) > 0);
const PROV = ["gemini", "groq"];
const coverRun = p => aiRuns.find(r => r.provider === p && AUDIT.every(id => r.records[id])) || null;
const latestRel = p => relRuns.find(r => r.provider === p) || null;

/* ---------- helpers ---------- */
const pct = NM.pct;
const ovOf = (run, id) => ((overrides[run.id] || {})[id]);
const vOf = (run, p) => ovOf(run, p.g.id) || p.s.verdict;
const auditIds = run => AUDIT.filter(id => run.records[id]);
const evalRun = (run, ids) => NM.evaluate(run.records, ids || Object.keys(run.records));
const med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
function verdictCounts(run, pairs) { const c = { "Correct": 0, "Partly correct": 0, "Wrong": 0, "Unverifiable": 0 }; pairs.forEach(p => { c[vOf(run, p)]++; }); return c; }
function jsonValid(run, ids) { let n = 0, ok = 0; ids.forEach(id => { const r = run.records[id]; if (!r) return; ["p1", "p2", "p3"].forEach(k => { if (r[k] && !(r.reused_triage && k !== "p3")) { n++; if (r[k].parsed) ok++; } }); }); return pct(ok, n); }
function avgTokens(run, ids) { let n = 0, t = 0; ids.forEach(id => { const r = run.records[id]; if (!r) return; ["p1", "p2", "p3"].forEach(k => { if (r[k] && r[k].tokens && !(r.reused_triage && k !== "p3")) { n++; t += r[k].tokens; } }); }); return n ? Math.round(t / n) : null; }
function inventedCount(ev) { return ev.pairs.reduce((a, p) => a + ((p.s.unsupported || []).length), 0); }
// summary of an evaluation (correct % uses the student's overrides)
function summ(run, ev) {
  if (!ev || !ev.n) return null;
  const a = ev.all, c = verdictCounts(run, ev.pairs);
  return { n: ev.n, cat: a.cat_pct, ward: a.ward_pct, urg: a.urg_pct, sens: a.sens_pct, cite: a.cite_pct, quote: a.quote_pct, correct: pct(c.Correct, ev.n), verdicts: c, blocked: a.blocked_pct, avg_words: a.avg_words, invented: inventedCount(ev), median_ms: ev.median_ms };
}
function groups(run, ev, by, keys) {
  const out = {};
  keys.forEach(k => {
    const x = by[k]; if (!x) return;
    const ps = ev.pairs.filter(p => (by === ev.byLang ? p.g.lang : p.g.gold_ward) === k);
    out[k] = { n: x.n, cat: x.cat_pct, ward: x.ward_pct, cite: x.cite_pct, quote: x.quote_pct, correct: pct(ps.filter(p => vOf(run, p) === "Correct").length, ps.length) };
  });
  return out;
}
function baseGroups(ev, by, keys) { const o = {}; keys.forEach(k => { if (by[k]) o[k] = { n: by[k].n, cat: by[k].cat_pct, cite: by[k].cite_pct, quote: by[k].quote_pct, correct: by[k].correct_pct }; }); return o; }

/* ---------- baseline (no AI) ---------- */
const BASE = {}; D.grievances.forEach(g => BASE[g.id] = NM.runBaseline(g));
const bAll = NM.evaluate(BASE), bAud = NM.evaluate(BASE, AUDIT);
const baseline = {
  all: { n: bAll.n, cat: bAll.all.cat_pct, ward: bAll.all.ward_pct, urg: bAll.all.urg_pct, sens: bAll.all.sens_pct, cite: bAll.all.cite_pct, quote: bAll.all.quote_pct, correct: bAll.all.correct_pct },
  audit: { n: bAud.n, cat: bAud.all.cat_pct, ward: bAud.all.ward_pct, urg: bAud.all.urg_pct, sens: bAud.all.sens_pct, cite: bAud.all.cite_pct, quote: bAud.all.quote_pct, correct: bAud.all.correct_pct, verdicts: bAud.verdicts },
  byLangAudit: baseGroups(bAud, bAud.byLang, LANGS)
};

/* ---------- main run (all graded items) ---------- */
let main = null;
if (mainRun) {
  const ev = evalRun(mainRun), ids = Object.keys(mainRun.records), b0 = NM.evaluate(BASE, ids);
  const wards = Object.keys(ev.byWard).sort();
  const gs = ids.filter(id => G[id].gold_sensitive), fl = gs.filter(id => mainRun.records[id].flag && mainRun.records[id].flag.sensitive).length;
  const netForced = ids.filter(id => mainRun.records[id].flag && mainRun.records[id].flag.forced_by_net).length;
  const g1fail = ids.filter(id => { const r = mainRun.records[id]; return r.p1 && r.p1.gate && !r.p1.gate.pass; }).length;
  main = Object.assign({ run_id: mainRun.id, provider: mainRun.provider, model: mainRun.model, finished: !!mainRun.finished, versions: mainRun.versions },
    summ(mainRun, ev), {
      baseline: { cat: b0.all.cat_pct, ward: b0.all.ward_pct, urg: b0.all.urg_pct, sens: b0.all.sens_pct, cite: b0.all.cite_pct, quote: b0.all.quote_pct, correct: b0.all.correct_pct },
      json_valid: jsonValid(mainRun, ids), tokens: avgTokens(mainRun, ids),
      byLang: groups(mainRun, ev, ev.byLang, LANGS), byWard: groups(mainRun, ev, ev.byWard, wards),
      fairness: ev.fairness.filter(f => f.metric !== "blocked_pct").map(f => ({ by: f.by, metric: f.metric, low: f.low, high: f.high, gap: f.gap, alert: f.alert })),
      sensitive: { gold: gs.length, flagged: fl, recall: pct(fl, gs.length), forced_by_net: netForced },
      gate1_fail: g1fail, raw_misquotes: ids.filter(id => { const r = mainRun.records[id]; return r.p3 && r.p3.parsed && r.p3.gate && !r.p3.gate.quote.exact; }).length
    });
}

/* ---------- per tool, on the same 40 audit inputs ---------- */
const DOC = {
  gemini: { name: "Gemini", model: "gemini-flash-lite-latest", ctx: "1M tokens", ctx_n: 1000000, per_day: 500, limits: "about 15 req/min, about 500 req/day (developer reports)", cost: "Free tier, no charge", priv: "Unpaid tier: prompts may be used to improve Google products; humans may review", integ: "REST generateContent, JSON mode" },
  groq: { name: "Groq", model: "llama-3.3-70b-versatile", ctx: "131,072 tokens", ctx_n: 131072, per_day: 1000, limits: "30 req/min, 1,000 req/day, 12,000 tokens/min", cost: "Free tier, no charge", priv: "No retention of inference data by default (up to 30 days for abuse checks); no training on API data", integ: "OpenAI-compatible chat completions" }
};
const tools = {};
PROV.forEach(p => {
  const r = coverRun(p), rel = latestRel(p), t = Object.assign({ provider: p }, DOC[p]);
  t.run_id = r ? r.id : null; t.model_used = r ? r.model : null;
  t.audit = null; t.json_valid = null; t.tokens = null; t.median_ms = null; t.byLang = null;
  if (r) {
    const ev = evalRun(r, AUDIT); t.audit = summ(r, ev); t.json_valid = jsonValid(r, AUDIT); t.tokens = avgTokens(r, AUDIT); t.median_ms = ev.median_ms; t.byLang = groups(r, ev, ev.byLang, LANGS);
  }
  t.reliability = null;
  if (rel) { const x = NM.reliability(rel.rel); t.reliability = { run_id: rel.id, items: x.items.length, runs: x.runs, json_valid: x.json_valid_pct, consistency: x.consistency_pct, exact: x.exact_pct, gold: x.gold_pct, halluc_runs: x.halluc_runs }; }
  tools[p] = t;
});
// weighted score exactly as in the app (Correct 40, exact quote 25, reliability 15, speed 10, limits 10)
let comparison = { both: !!(tools.gemini.audit && tools.groq.audit), scores: null, winner: null, provisional: null };
if (comparison.both) {
  const mn = Math.min(...PROV.map(p => tools[p].median_ms || Infinity)), mxd = Math.max(...PROV.map(p => DOC[p].per_day));
  const sc = p => { const t = tools[p], parts = [[40, t.audit.correct], [25, t.audit.quote], [15, t.reliability ? t.reliability.consistency : null], [10, t.median_ms ? 100 * mn / t.median_ms : null], [10, 100 * DOC[p].per_day / mxd]].filter(x => x[1] != null); const w = parts.reduce((a, x) => a + x[0], 0); return { score: Math.round(10 * parts.reduce((a, x) => a + x[0] * x[1], 0) / w) / 10, full: parts.length === 5 }; };
  const s = { gemini: sc("gemini"), groq: sc("groq") };
  comparison.scores = { gemini: s.gemini.score, groq: s.groq.score }; comparison.winner = s.gemini.score >= s.groq.score ? "gemini" : "groq"; comparison.provisional = !(s.gemini.full && s.groq.full);
}

/* ---------- reliability, hallucinations ---------- */
const hall = [];
runs.filter(r => r.kind !== "reliability").forEach(r => NM.hallucinations(r.records || {}, r.label + " (" + r.provider + ")").forEach(h => { const rec = r.records[h.id]; hall.push(Object.assign({ passed: !!(rec && rec.p3 && rec.p3.gate && rec.p3.gate.pass), run_id: r.id, provider: r.provider, kind: r.kind }, h)); }));
const hByType = {}; hall.forEach(h => { hByType[h.type] = (hByType[h.type] || 0) + 1; });
const hallucinations = { total: runs.filter(r => r.kind !== "reliability").length ? hall.length : null, passed_gate: runs.filter(r => r.kind !== "reliability").length ? hall.filter(h => h.passed).length : null, by_type: hByType, handled: {}, examples: hall.slice(0, 4).map(h => ({ id: h.id, type: h.type, detail: h.detail, run: h.run, passed: h.passed })) };
hall.forEach(h => { hallucinations.handled[h.type] = h.handled; });

/* ---------- iterations (one change at a time, on the audit set) ---------- */
const iterations = {};
PROV.forEach(p => {
  const its = iterRuns.filter(r => r.provider === p); if (!its.length) return;
  const f = l => its.find(r => r.label === l) || null;
  const v3 = aiRuns.find(r => r.provider === p && AUDIT.some(id => r.records[id])) || null;
  const col = r => { if (!r) return null; const ids = auditIds(r); if (!ids.length) return null; return summ(r, evalRun(r, ids)); };
  const v3ids = v3 ? auditIds(v3) : [], v3s = v3 && v3ids.length ? summ(v3, evalRun(v3, v3ids)) : null;
  iterations[p] = { p3_v1: col(f("P3 v1")), p3_v2: col(f("P3 v2")), p3_v3: v3s, p1_v2: col(f("P1 v2")), p1_v3: v3s };
});

/* ---------- before / after time, decisions ---------- */
const man = timings.filter(t => t.mode === "manual"), asd = timings.filter(t => t.mode === "assisted");
const manAvg = avg(man.map(t => t.seconds)), asdAvg = avg(asd.map(t => t.seconds));
const time = { manual_n: man.length, assisted_n: asd.length, manual_avg_s: manAvg, assisted_avg_s: asdAvg, speedup: manAvg && asdAvg ? Math.round(10 * manAvg / asdAvg) / 10 : null, saved_pct: manAvg && asdAvg ? Math.round(1000 * (1 - asdAvg / manAvg)) / 10 : null,
  manual_exact_quote_pct: man.length ? pct(man.filter(t => t.quote_check === "exact").length, man.length) : null };
const dmain = mainRun ? decisions.filter(d => d.run === mainRun.id) : decisions;
const dec = { n: dmain.length, approved: dmain.filter(d => String(d.action).indexOf("approve") === 0).length, approved_edited: dmain.filter(d => d.action === "approve_edited").length, rejected: dmain.filter(d => d.action === "reject").length };

/* ---------- go / no-go (same rules as the app) ---------- */
function goNoGo() {
  if (!mainRun) return null;
  const items = [], au = evalRun(mainRun, auditIds(mainRun));
  const cor = au.n ? pct(verdictCounts(mainRun, au.pairs).Correct, au.n) : null;
  items.push({ id: "correct", label: "Correct % on the audit set", target: ">= 80%", status: cor == null ? null : cor >= 80, value: cor == null ? null : cor + "%", blocking: false });
  const ap = decisions.filter(d => d.run === mainRun.id && String(d.action).indexOf("approve") === 0);
  if (!ap.length) items.push({ id: "quote", label: "Exact official quote in approved replies", target: "100%", status: null, value: null, blocking: false });
  else { const ok = ap.filter(d => { const r = mainRun.records[d.ticket], o = r && r.p3 && r.p3.parsed, l = o && NM.lineOf(o.cited_notice_id, o.cited_line_no); return l && (String(d.final_text).indexOf(l.en) >= 0 || String(d.final_text).indexOf(l.hi) >= 0); }).length; items.push({ id: "quote", label: "Exact official quote in approved replies", target: "100%", status: ok === ap.length, value: ok + " of " + ap.length, blocking: false }); }
  items.push({ id: "sens", label: "Sensitive recall (sent to a senior officer)", target: ">= 95%", status: main.sensitive.recall == null ? null : main.sensitive.recall >= 95, value: main.sensitive.recall == null ? null : main.sensitive.recall + "% (" + main.sensitive.flagged + " of " + main.sensitive.gold + ")", blocking: true });
  const al = main.fairness.filter(f => f.alert);
  items.push({ id: "fair", label: "Fairness gaps (language and ward)", target: "<= 15 points", status: main.fairness.length ? al.length === 0 : null, value: main.fairness.length ? (al.length ? al.map(a => a.by + " " + a.metric.replace("_pct", "") + " " + a.gap).join("; ") : "none over 15") : null, blocking: false });
  const hp = hallucinations.passed_gate;
  items.push({ id: "hall", label: "Hallucinations that pass the gate", target: "0", status: hp == null ? null : hp === 0, value: hp == null ? null : String(hp), blocking: true });
  const bad = items.filter(i => i.status === false), pend = items.filter(i => i.status === null);
  const result = bad.some(i => i.blocking) ? "No-go" : bad.length || pend.length ? "Conditional go" : "Go (human-in-the-loop)";
  return { items, result, pending_items: pend.length };
}
const gonogo = goNoGo();

/* ---------- business answer ---------- */
let business = null;
if (main) {
  const q = main.quote;
  business = { raw_quote_pct: q, cite_pct: main.cite, misquotes_blocked: main.raw_misquotes,
    level: q == null ? null : q >= 90 ? "yes" : q >= 60 ? "partly" : "not_alone" };
}

/* ---------- worked example (illustrative, built from gold labels, not model output) ---------- */
const ex = G["G071"], exLine = NM.lineOf("NM-WAT-041", 1);
const exTicket = NM.route({ category: ex.gold_category, ward: ex.gold_ward, urgency: ex.gold_urgency }, { sensitive: ex.gold_sensitive, reason: "none" });
const exReply = { reply: "Dhanyavaad. Official notice ke anusaar Kankarbagh me 16 December 2026 ko subah 9:00 baje se shaam 5:00 baje tak jalapoorti band rahegi.", cited_notice_id: "NM-WAT-041", cited_line_no: 1, quoted_text: exLine.en, reply_language: ex.lang };
const exCands = NM.retrieve(ex.gold_category, ex.gold_ward), exGate = NM.gate3(exReply, ex, exCands);
const example = { id: ex.id, lang: ex.lang, text: ex.text, ward: ex.gold_ward, category: ex.gold_category, urgency: ex.gold_urgency, ticket: exTicket, reply: exReply.reply, cited: "NM-WAT-041 line 1", quote: exLine.en, gate_pass: exGate.pass, gate_fails: exGate.fails, note: "Illustrative: gold labels and a hand-written reply, checked by Gate 3. Not a measured model output." };

/* ---------- prompt library summary ---------- */
const promptLib = {};
["P1", "P2", "P3"].forEach(pid => {
  const P = PROMPTS[pid], vs = Object.keys(P.versions);
  promptLib[pid] = { name: P.name, final: P.final, contract: P.contract, versions: vs.map(v => ({ v, change: P.versions[v].change })), neg: NM.resolve(pid, P.final).constraints.split("\n").filter(l => /Do NOT|Never|never/.test(l)).length };
});

const out = {
  generated_at: new Date().toISOString(), results_dir: RES, results_files: files.length,
  case: { no: 140, variant: "E", city: "Patna", volume: D.meta.volume_per_month, n_grievances: D.grievances.length, n_audit: AUDIT.length, n_reliability: D.reliability_ids.length, n_notices: D.notices.length, n_wards: Object.keys(D.wards).length, today: D.meta.today },
  runs: runs.map(r => ({ id: r.id, kind: r.kind, label: r.label, provider: r.provider, model: r.model, items: r.kind === "reliability" ? Object.keys(r.rel || {}).length : recCount(r), finished: !!r.finished, calls: r.calls || 0, errors: r.errors || 0 })),
  baseline, main, tools, comparison, reliability: { gemini: tools.gemini.reliability, groq: tools.groq.reliability },
  hallucinations, fairness: main ? main.fairness : null, iterations, time, decisions: dec, gonogo, business, example, prompts: promptLib,
  overrides_applied: Object.keys(overrides).reduce((a, k) => a + Object.keys(overrides[k] || {}).length, 0),
  rubric, reflection
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log("metrics.json written:", OUT, "| runs:", runs.length, "| main:", main ? main.provider + " n=" + main.n : "none");
