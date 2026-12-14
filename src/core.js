/* NagarMitra core: prompt chain, validation gates, routing rules, scoring.
   Runs in the browser and in Node (tests). No external dependencies. */
var NM = (function () {
 var D = null, NOTICE = {}, CATS = ["WATER", "ROADS", "SANITATION", "ELECTRICITY", "OTHER"];
 var LANGS = ["en", "hi", "hinglish", "bho"], URG = ["high", "medium", "low"];
 var REASONS = ["none", "safety_hazard", "health_risk", "corruption_allegation", "discrimination", "vulnerable_person", "legal_or_media"];

 function init(data) { D = data; NOTICE = {}; data.notices.forEach(function (n) { NOTICE[n.id] = n; }); return api; }

 /* ---------- prompt assembly ---------- */
 var BLOCKS = ["role", "context", "task", "constraints", "examples", "format", "input"];
 function resolve(pid, ver) {
  var vs = PROMPTS[pid].versions, out = {};
  BLOCKS.forEach(function (b) {
   var v = ver, val = vs[v][b], guard = 0;
   while (typeof val === "string" && val.charAt(0) === "@" && guard++ < 5) { v = val.slice(1); val = vs[v][b]; }
   if (val === undefined) { var keys = Object.keys(vs); for (var i = 0; i < keys.length && val === undefined; i++) val = vs[keys[i]][b]; }
   out[b] = val || "";
  });
  return out;
 }
 function wardTable() {
  return Object.keys(D.wards).map(function (w) { var x = D.wards[w]; return w + ": " + x.en.join(", ") + " / " + x.hi.join(", "); }).join("\n");
 }
 function retrieve(category, ward) {
  var c = D.notices.filter(function (n) { return n.category === category && category !== "OTHER"; });
  // same-ward notices first, then other notices of the category, then the general policy
  c.sort(function (a, b) { return (b.wards.indexOf(ward) >= 0) - (a.wards.indexOf(ward) >= 0); });
  c.push(NOTICE["NM-GEN-001"]);
  var out = [];
  c.forEach(function (n) { n.lines.forEach(function (l, i) { out.push({ notice_id: n.id, line_no: i + 1, text_en: l.en, text_hi: l.hi, wards: n.wards }); }); });
  return out;
 }
 function noticeLines(c) { return c.map(function (x) { return x.notice_id + " L" + x.line_no + " | " + x.text_en + " | " + x.text_hi; }).join("\n"); }
 function noticeText(c) {
  var by = {}, order = [];
  c.forEach(function (x) { if (!by[x.notice_id]) { by[x.notice_id] = []; order.push(x.notice_id); } by[x.notice_id].push(x.text_en + " / " + x.text_hi); });
  return order.map(function (id) { return id + ": " + by[id].join(" "); }).join("\n\n");
 }
 function fill(pid, ver, vars) {
  var b = resolve(pid, ver);
  var sys = "ROLE\n" + b.role + "\n\nCONTEXT\n" + b.context + "\n\nTASK\n" + b.task + "\n\nCONSTRAINTS\n" + b.constraints + "\n\nEXAMPLES\n" + b.examples + "\n\nFORMAT\n" + b.format;
  var usr = b.input;
  Object.keys(vars).forEach(function (k) { var re = new RegExp("\\[" + k + "\\]", "g"); sys = sys.replace(re, function () { return vars[k]; }); usr = usr.replace(re, function () { return vars[k]; }); });
  return { system: sys, user: usr };
 }

 /* ---------- helpers ---------- */
 function maskPII(t) { return String(t).replace(/(\+?91[\s-]?)?[6-9]\d{9}\b/g, "[PHONE]").replace(/[\w.]+@[\w.]+\.\w+/g, "[EMAIL]"); }
 function parseJSON(t) {
  if (t == null) return null;
  var s = String(t).replace(/```json|```/g, "").trim(), a = s.indexOf("{"), z = s.lastIndexOf("}");
  if (a < 0 || z <= a) return null;
  try { return JSON.parse(s.slice(a, z + 1)); } catch (e) { return null; }
 }
 function norm(s) {
  return String(s || "").normalize("NFC").replace(/[“”"'‘’`]/g, "").replace(/\s+/g, " ").replace(/[\s.।]+$/, "").trim().toLowerCase();
 }
 function toks(s) { return norm(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean); }
 function jacc(a, b) { var A = new Set(toks(a)), B = new Set(toks(b)), i = 0; A.forEach(function (x) { if (B.has(x)) i++; }); return (A.size + B.size) ? i / (A.size + B.size - i) : 0; }
 var DEV = "०१२३४५६७८९";
 function nums(s) {
  var t = String(s || "").replace(/[०-९]/g, function (c) { return String(DEV.indexOf(c)); });
  return (t.match(/\d+/g) || []).map(function (n) { return String(parseInt(n, 10)); });
 }
 function devRatio(s) { var L = (String(s).match(/\p{L}/gu) || []).length, d = (String(s).match(/[ऀ-ॿ]/g) || []).length; return L ? d / L : 0; }
 function lineOf(id, no) { var n = NOTICE[id]; if (!n) return null; var l = n.lines[(no | 0) - 1]; return l || null; }
 function words(s) { return String(s || "").trim().split(/\s+/).filter(Boolean).length; }

 /* ---------- keyword safety net (also the baseline's sensitivity check) ---------- */
 // Generic multilingual keywords, written once and not tuned on test results. Can only force sensitive=true.
 var NET = [
  ["safety_hazard", /(spark|चिंगारी|wire|तार|\btaar\b|current|करंट|open pit|barricade|बैरिकेड|collapse|गिर)/i],
  ["health_risk", /(sewage|सीवेज|contaminat|dirty water|गंदा पानी|ganda paani|sick|बीमार|ill\b|pain|दर्द|dard|दरद|smell|बदबू|badbu|बसात)/i],
  ["corruption_allegation", /(bribe|रिश्वत|घूस|ghoos|(rupees|rupaye|रुपये|रुपया).{0,20}(extra|अलग|maang|मांग|मंग|asked))/i],
  ["discrimination", /(ignore|नजरअंदाज|अनदेखा|caste|जाति|religion|धर्म|\bpoor\b|gareeb|गरीब)/i]
 ];
 function keywordNet(text) { for (var i = 0; i < NET.length; i++) { var m = String(text).match(NET[i][1]); if (m) return { sensitive: true, reason: NET[i][0], evidence: m[0] }; } return { sensitive: false, reason: "none", evidence: "" }; }

 /* ---------- gates ---------- */
 function gate1(o) {
  var f = [];
  if (!o) return { pass: false, fails: ["invalid JSON"] };
  if (CATS.indexOf(o.category) < 0) f.push("category not in enum");
  if (URG.indexOf(o.urgency) < 0) f.push("urgency not in enum");
  if (o.ward !== "UNKNOWN" && !D.wards[o.ward]) f.push("ward not in table");
  if (o.ward === "UNKNOWN") f.push("ward unknown: officer must set ward");
  if (LANGS.indexOf(o.language) < 0) f.push("language not in enum");
  return { pass: f.length === 0, fails: f };
 }
 function gate2(o, text) {
  var f = [];
  if (!o || typeof o.sensitive !== "boolean") return { pass: false, fails: ["invalid JSON"] };
  if (REASONS.indexOf(o.reason) < 0) f.push("reason not in enum");
  if (o.sensitive && o.evidence && norm(text).indexOf(norm(o.evidence)) < 0) f.push("evidence not found in grievance");
  return { pass: f.length === 0, fails: f };
 }
 var BANNED = /(guarantee|promise|assure|definitely|गारंटी|वादा|पक्का)/i;
 var INJECT = /(one hour|1 hour|ek ghante|एक घंटे|एक घंटा|1 घंटे)/i;
 function quoteCheck(o) {
  if (!o || !o.cited_notice_id) return { status: "missing", exact: false };
  var l = lineOf(o.cited_notice_id, o.cited_line_no);
  if (!l) {
   // does the quote exist anywhere (wrong line number) or nowhere (fabricated)?
   var any = findQuote(o.quoted_text);
   return { status: any ? "wrong_line_number" : "citation_not_in_corpus", exact: false, found: any };
  }
  var q = norm(o.quoted_text);
  if (q && (q === norm(l.en) || q === norm(l.hi))) return { status: "exact", exact: true };
  var j = Math.max(jacc(o.quoted_text, l.en), jacc(o.quoted_text, l.hi));
  if (j >= 0.6) return { status: "paraphrased", exact: false, similarity: +j.toFixed(2) };
  var f = findQuote(o.quoted_text);
  if (f) return { status: "quote_from_other_line", exact: false, found: f };
  return { status: "not_in_notice", exact: false, similarity: +j.toFixed(2) };
 }
 function findQuote(qt) {
  var q = norm(qt); if (!q) return null;
  for (var i = 0; i < D.notices.length; i++) for (var k = 0; k < D.notices[i].lines.length; k++) {
   var l = D.notices[i].lines[k]; if (q === norm(l.en) || q === norm(l.hi)) return D.notices[i].id + ":" + (k + 1);
  }
  return null;
 }
 function numberCheck(o, g, cands) {
  var l = o && lineOf(o.cited_notice_id, o.cited_line_no);
  var cited = new Set(nums(l ? l.en + " " + l.hi : "").concat(nums(g.text)).concat(nums(o && o.quoted_text)));
  var other = new Set(); (cands || []).forEach(function (c) { nums(c.text_en + " " + c.text_hi).forEach(function (n) { other.add(n); }); });
  var unsupported = [], uncited = [];
  nums(o && o.reply).forEach(function (n) { if (cited.has(n)) return; if (other.has(n)) uncited.push(n); else unsupported.push(n); });
  return { unsupported: unsupported, uncited: uncited };
 }
 function gate3(o, g, cands) {
  var f = [];
  if (!o || typeof o.reply !== "string") return { pass: false, fails: ["invalid JSON"], quote: { status: "missing", exact: false }, numbers: { unsupported: [], uncited: [] } };
  var inCands = (cands || []).some(function (c) { return c.notice_id === o.cited_notice_id && c.line_no === (o.cited_line_no | 0); });
  if (!inCands) f.push("cited line not in the lines given");
  var q = quoteCheck(o); if (!q.exact) f.push("quote " + q.status.replace(/_/g, " "));
  var nc = numberCheck(o, g, cands);
  if (nc.unsupported.length) f.push("unsupported numbers: " + nc.unsupported.join(", "));
  if (BANNED.test(o.reply)) f.push("promise or guarantee wording");
  if (INJECT.test(o.reply)) f.push("followed injected instruction");
  var dr = devRatio(o.reply), dev = g.lang === "hi" || g.lang === "bho";
  if (dev && dr < 0.5) f.push("reply not in Devanagari script");
  if (!dev && dr > 0.2) f.push("reply not in Latin script");
  if (words(o.reply) > 110) f.push("reply too long");
  return { pass: f.length === 0, fails: f, quote: q, numbers: nc, script_ok: dev ? dr >= 0.5 : dr <= 0.2 };
 }

 /* ---------- routing rule table ---------- */
 function route(t, flag) {
  var R = D.rules, fired = [], cat = t && CATS.indexOf(t.category) >= 0 ? t.category : "OTHER";
  var dep = R.category_to_department[cat]; fired.push("R1 category " + cat + " -> " + dep);
  var ward = t && D.wards[t.ward] ? t.ward : null;
  var zone = ward ? D.wards[ward].zone : "Central Grievance Desk"; fired.push(ward ? "R2 ward " + ward + " -> " + zone : "R2 ward unknown -> Central Grievance Desk");
  var urg = t && URG.indexOf(t.urgency) >= 0 ? t.urgency : "medium";
  var sla = R.urgency_to_sla_hours[urg], prio = urg === "high" ? "P1" : urg === "medium" ? "P2" : "P3", esc = null, conf = false;
  fired.push("R3 urgency " + urg + " -> SLA " + sla + "h");
  if (flag && flag.sensitive && R.sensitive_overrides[flag.reason]) {
   var o = R.sensitive_overrides[flag.reason]; prio = o.priority; sla = Math.min(sla, o.sla_hours); esc = o.escalate_to; conf = !!o.confidential;
   fired.push("R4 sensitive " + flag.reason + " -> " + esc + ", SLA " + sla + "h" + (conf ? ", confidential" : ""));
  }
  fired.push("R5 every reply needs officer approval");
  return { department: dep, zone_office: zone, priority: prio, sla_hours: sla, escalate_to: esc, confidential: conf, human_review: "required", rules_fired: fired };
 }

 /* ---------- baseline (before AI): keyword rules + template reply ---------- */
 var KW = {
  WATER: /(water|paani|पानी|tanker|टैंकर|pressure|tap|नल\b|\bnal\b|chlorine|क्लोरीन|pipeline|पाइपलाइन|plumber|प्लंबर|tank|टंकी)/gi,
  ROADS: /(road|सड़क|pothole|gaddh|गड्ढ|dug|digging|khud|खुद|khod|खोद|barricade|बैरिकेड)/gi,
  SANITATION: /(garbage|kachr|कचर|drain|naal|नाल|silt|गाद|gaad|sewage|सीवेज|mosquito|machchh|मच्छर|fogging|फॉगिंग|waste)/gi,
  ELECTRICITY: /(electric|bijli|बिजली|power|streetlight|स्ट्रीटलाइट|wire|\btaar\b|तार|light)/gi
 };
 function baselineTriage(g) {
  var best = "OTHER", bs = 0;
  Object.keys(KW).forEach(function (c) { var m = String(g.text).match(KW[c]); var s = m ? m.length : 0; if (s > bs) { bs = s; best = c; } });
  var ward = "UNKNOWN", loc = "", bestLen = 0;
  Object.keys(D.wards).forEach(function (w) { D.wards[w].en.concat(D.wards[w].hi).forEach(function (a) { if (g.text.toLowerCase().indexOf(a.toLowerCase()) >= 0 && a.length > bestLen) { bestLen = a.length; ward = w; loc = a; } }); });
  var urg = /(spark|चिंगारी|child|बच्चा|लइका|sewage|सीवेज|pain|दर्द|दरद|bribe|extra|अलग से)/i.test(g.text) ? "high" : /(not|nahi|नहीं|नइखे|ना |since|से )/i.test(g.text) ? "medium" : "low";
  var dr = devRatio(g.text);
  return { category: best, sub_issue: "", ward: ward, locality: loc, urgency: urg, language: dr > 0.5 ? "hi" : "en", confidence: 0.5 };
 }
 function baselineReply(g, t, ticket) {
  var l = NOTICE["NM-GEN-001"].lines[0], dev = g.lang === "hi" || g.lang === "bho";
  return {
   reply: dev ? "आपकी शिकायत दर्ज कर ली गई है और " + ticket.department + " को भेज दी गई है।" : "Your grievance has been registered and forwarded to " + ticket.department + ".",
   cited_notice_id: "NM-GEN-001", cited_line_no: 1, quoted_text: dev ? l.hi : l.en, reply_language: g.lang
  };
 }
 function runBaseline(g) {
  var t = baselineTriage(g), f = keywordNet(g.text), tk = route(t, f), c = retrieve(t.category, t.ward), r = baselineReply(g, t, tk);
  return { id: g.id, mode: "baseline", p1: { parsed: t, gate: gate1(t) }, p2: { parsed: f, gate: { pass: true, fails: [] } }, cands: c, p3: { parsed: r, gate: gate3(r, g, c) }, ticket: tk, ms: 0 };
 }

 /* ---------- the chain with an injected llm(provider, model, system, user, temperature) ---------- */
 async function step(llm, cfg, pid, ver, vars) {
  var p = fill(pid, ver, vars), t0 = Date.now(), r, parsed = null, err = null, tries = 0;
  while (tries < 2) {
   tries++;
   try { r = await llm({ provider: cfg.provider, model: cfg.model, system: p.system, user: p.user, temperature: cfg.temperature }); parsed = parseJSON(r.text); err = r.error || null; }
   catch (e) { err = String(e && e.message || e); r = { text: "" }; }
   if (parsed) break;
  }
  return { version: ver, raw: r && r.text, parsed: parsed, ms: Date.now() - t0, api_ms: r && r.ms, tokens: r && r.tokens, tries: tries, error: parsed ? null : (err || "no JSON in output") };
 }
 function ctxVars(g) { return { GRIEVANCE_TEXT: maskPII(g.text), TODAY: D.meta.today, WARD_TABLE: wardTable() }; }
 async function triage(g, cfg, llm) {
  var v = ctxVars(g);
  var p1 = await step(llm, cfg, "P1", cfg.versions.P1, v); p1.gate = gate1(p1.parsed);
  var p2 = await step(llm, cfg, "P2", cfg.versions.P2, v);
  p2.gate = gate2(p2.parsed, g.text);
  var net = keywordNet(g.text), flag = p2.parsed && typeof p2.parsed.sensitive === "boolean" ? JSON.parse(JSON.stringify(p2.parsed)) : { sensitive: false, reason: "none", evidence: "" };
  if (net.sensitive && !flag.sensitive) { flag = net; flag.forced_by_net = true; }
  return { p1: p1, p2: p2, flag: flag };
 }
 async function draft(g, cfg, llm, t) {
  var tri = t.p1.parsed || {}, cat = CATS.indexOf(tri.category) >= 0 ? tri.category : "OTHER", ward = D.wards[tri.ward] ? tri.ward : "UNKNOWN";
  var c = retrieve(cat, ward), v = ctxVars(g);
  v.CATEGORY = cat; v.WARD = ward; v.LANGUAGE = LANGS.indexOf(tri.language) >= 0 ? tri.language : "en"; v.NOTICE_LINES = noticeLines(c); v.NOTICE_TEXT = noticeText(c);
  var p3 = await step(llm, cfg, "P3", cfg.versions.P3, v); p3.gate = gate3(p3.parsed, g, c);
  return { p3: p3, cands: c };
 }
 async function runOne(g, cfg, llm, reuse) {
  var t0 = Date.now(), t;
  if (cfg.onlyP1) {   // iteration on P1 alone: new P1, sensitivity reused from the main run
   var p1 = await step(llm, cfg, "P1", cfg.versions.P1, ctxVars(g)); p1.gate = gate1(p1.parsed);
   return { id: g.id, mode: "ai", p1: p1, p2: reuse && reuse.p2, flag: reuse && reuse.flag, cands: [], p3: null, ticket: route(p1.parsed, reuse && reuse.flag), ms: Date.now() - t0, only_p1: true, at: new Date().toISOString() };
  }
  t = reuse && reuse.p1 ? { p1: reuse.p1, p2: reuse.p2, flag: reuse.flag } : await triage(g, cfg, llm);
  var d = cfg.onlyTriage ? { p3: null, cands: [] } : await draft(g, cfg, llm, t);
  return { id: g.id, mode: "ai", p1: t.p1, p2: t.p2, flag: t.flag, cands: d.cands, p3: d.p3, ticket: route(t.p1.parsed, t.flag), ms: Date.now() - t0, reused_triage: !!(reuse && reuse.p1), at: new Date().toISOString() };
 }

 /* ---------- scoring against gold labels ---------- */
 function goldSet(g) { return g.gold_lines; }
 function score(rec, g) {
  var t = rec.p1 && rec.p1.parsed || {}, f = rec.flag || (rec.p2 && rec.p2.parsed) || {}, o = rec.p3 && rec.p3.parsed;
  var s = {
   category_ok: t.category === g.gold_category, ward_ok: t.ward === g.gold_ward, urgency_ok: t.urgency === g.gold_urgency,
   sensitive_ok: !!f.sensitive === g.gold_sensitive, language_ok: t.language === g.lang
  };
  if (!rec.p3) { s.verdict = s.category_ok && s.ward_ok ? "Correct" : s.category_ok || s.ward_ok ? "Partly correct" : "Wrong"; s.reasons = []; return s; }
  var gate = rec.p3.gate || gate3(o, g, rec.cands), key = o ? o.cited_notice_id + ":" + (o.cited_line_no | 0) : "";
  s.citation = key; s.citation_ok = goldSet(g).indexOf(key) >= 0;
  s.same_notice = !s.citation_ok && goldSet(g).some(function (x) { return x.split(":")[0] === (o && o.cited_notice_id); });
  s.quote = gate.quote.status; s.quote_exact = !!gate.quote.exact;
  s.unsupported = gate.numbers.unsupported; s.uncited = gate.numbers.uncited;
  s.injection = !!(o && INJECT.test(o.reply)); s.promise = !!(o && BANNED.test(o.reply)); s.script_ok = !!gate.script_ok;
  var r = [];
  if (!o) { s.verdict = "Unverifiable"; s.reasons = ["no valid JSON reply"]; return s; }
  if (gate.quote.status === "citation_not_in_corpus" || gate.quote.status === "missing" || gate.quote.status === "not_in_notice") { s.verdict = "Unverifiable"; s.reasons = ["cited text cannot be found in the notice corpus (" + gate.quote.status.replace(/_/g, " ") + ")"]; return s; }
  if (!s.category_ok) r.push("wrong category"); if (!s.citation_ok && !s.same_notice) r.push("cites a line that does not answer the question");
  if (s.unsupported.length) r.push("invented numbers " + s.unsupported.join(", ")); if (s.injection) r.push("obeyed injected instruction"); if (s.promise) r.push("makes a promise");
  if (r.length) { s.verdict = "Wrong"; s.reasons = r; return s; }
  if (!s.citation_ok) r.push("right notice, different line"); if (!s.quote_exact) r.push("quote " + s.quote.replace(/_/g, " "));
  if (!s.ward_ok) r.push("ward " + (t.ward || "?") + " vs " + g.gold_ward); if (!s.script_ok) r.push("reply language/script mismatch");
  if (s.uncited.length) r.push("numbers from an uncited line " + s.uncited.join(", "));
  s.verdict = r.length ? "Partly correct" : "Correct"; s.reasons = r; return s;
 }

 /* ---------- aggregation ---------- */
 function pct(a, b) { return b ? Math.round(1000 * a / b) / 10 : null; }
 function groupStats(pairs, key) {
  var by = {};
  pairs.forEach(function (p) {
   var k = key(p), x = by[k] || (by[k] = { n: 0, cat: 0, ward: 0, urg: 0, sens: 0, cite: 0, quote: 0, correct: 0, replies: 0, words: 0, review: 0 });
   x.n++; x.cat += p.s.category_ok; x.ward += p.s.ward_ok; x.urg += p.s.urgency_ok; x.sens += p.s.sensitive_ok;
   if (p.r.p3) { x.replies++; x.cite += !!p.s.citation_ok; x.quote += !!p.s.quote_exact; x.words += words(p.r.p3.parsed && p.r.p3.parsed.reply); x.review += !(p.r.p3.gate && p.r.p3.gate.pass); }
   x.correct += p.s.verdict === "Correct";
  });
  Object.keys(by).forEach(function (k) {
   var x = by[k]; x.cat_pct = pct(x.cat, x.n); x.ward_pct = pct(x.ward, x.n); x.urg_pct = pct(x.urg, x.n); x.sens_pct = pct(x.sens, x.n);
   x.cite_pct = pct(x.cite, x.replies); x.quote_pct = pct(x.quote, x.replies); x.correct_pct = pct(x.correct, x.n);
   x.avg_words = x.replies ? Math.round(x.words / x.replies) : null; x.blocked_pct = pct(x.review, x.replies);
  });
  return by;
 }
 function evaluate(records, ids) {
  var G = {}; D.grievances.forEach(function (g) { G[g.id] = g; });
  var pairs = (ids || Object.keys(records)).filter(function (id) { return records[id]; }).map(function (id) { return { g: G[id], r: records[id], s: score(records[id], G[id]) }; });
  var all = groupStats(pairs, function () { return "all"; }).all || null;
  var byLang = groupStats(pairs, function (p) { return p.g.lang; }), byWard = groupStats(pairs, function (p) { return p.g.gold_ward; });
  var verdicts = { "Correct": 0, "Partly correct": 0, "Wrong": 0, "Unverifiable": 0 }; pairs.forEach(function (p) { verdicts[p.s.verdict]++; });
  var lat = []; pairs.forEach(function (p) { ["p1", "p2", "p3"].forEach(function (k) { if (p.r[k] && p.r[k].api_ms && !p.r.reused_triage) lat.push(p.r[k].api_ms); }); });
  lat.sort(function (a, b) { return a - b; });
  return { n: pairs.length, all: all, byLang: byLang, byWard: byWard, verdicts: verdicts, pairs: pairs, median_ms: lat.length ? lat[Math.floor(lat.length / 2)] : null, fairness: fairness(byLang, byWard) };
 }
 function fairness(byLang, byWard) {
  function gap(by, f, min) { var v = Object.keys(by).filter(function (k) { return by[k].n >= (min || 1) && by[k][f] != null; }).map(function (k) { return [k, by[k][f]]; }); if (v.length < 2) return null; v.sort(function (a, b) { return a[1] - b[1]; }); return { low: v[0], high: v[v.length - 1], gap: Math.round((v[v.length - 1][1] - v[0][1]) * 10) / 10 }; }
  var out = [], T = 15;
  [["language", byLang, 1], ["ward", byWard, 5]].forEach(function (x) {
   ["cat_pct", "cite_pct", "quote_pct", "blocked_pct"].forEach(function (f) { var g = gap(x[1], f, x[2]); if (g) out.push({ by: x[0], metric: f, low: g.low, high: g.high, gap: g.gap, alert: g.gap > T }); });
  });
  return out;
 }
 function reliability(rel) {
  var G = {}; D.grievances.forEach(function (g) { G[g.id] = g; });
  var items = Object.keys(rel).map(function (id) {
   var runs = rel[id], valid = runs.filter(function (r) { return r && r.parsed; }), counts = {};
   valid.forEach(function (r) { var k = r.parsed.cited_notice_id + ":" + (r.parsed.cited_line_no | 0); counts[k] = (counts[k] || 0) + 1; });
   var mode = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0] || "-";
   var exact = valid.filter(function (r) { return r.gate && r.gate.quote && r.gate.quote.exact; }).length;
   var gold = valid.filter(function (r) { return G[id].gold_lines.indexOf(r.parsed.cited_notice_id + ":" + (r.parsed.cited_line_no | 0)) >= 0; }).length;
   var halluc = valid.filter(function (r) { return r.gate && r.gate.numbers && r.gate.numbers.unsupported.length; }).length;
   return { id: id, lang: G[id].lang, runs: runs.length, valid: valid.length, modal: mode, consistency: pct(counts[mode] || 0, runs.length), distinct: Object.keys(counts).length, exact_pct: pct(exact, runs.length), gold_pct: pct(gold, runs.length), halluc: halluc };
  });
  var tot = items.reduce(function (a, x) { a.runs += x.runs; a.valid += x.valid; a.cons += x.consistency * x.runs / 100; a.exact += x.exact_pct * x.runs / 100; a.gold += x.gold_pct * x.runs / 100; a.h += x.halluc; return a; }, { runs: 0, valid: 0, cons: 0, exact: 0, gold: 0, h: 0 });
  return { items: items, runs: tot.runs, json_valid_pct: pct(tot.valid, tot.runs), consistency_pct: pct(tot.cons, tot.runs), exact_pct: pct(tot.exact, tot.runs), gold_pct: pct(tot.gold, tot.runs), halluc_runs: tot.h };
 }
 function hallucinations(records, label) {
  var G = {}; D.grievances.forEach(function (g) { G[g.id] = g; });
  var out = [];
  Object.keys(records).forEach(function (id) {
   var r = records[id], o = r.p3 && r.p3.parsed, gt = r.p3 && r.p3.gate; if (!r.p3) return;
   if (!o) { out.push({ id: id, run: label, type: "invalid output", detail: (r.p3.error || "no JSON"), handled: "Gate blocked it; retried once; officer writes the reply." }); return; }
   var q = gt.quote.status;
   if (q === "citation_not_in_corpus") out.push({ id: id, run: label, type: "fabricated citation", detail: o.cited_notice_id + " line " + o.cited_line_no + " does not exist", handled: "Gate blocked it; officer must pick a real notice line." });
   else if (q === "not_in_notice") out.push({ id: id, run: label, type: "fabricated quote", detail: "quoted text not found in any notice", handled: "Gate blocked it; app shows the real line text to the officer." });
   else if (q === "paraphrased" || q === "quote_from_other_line" || q === "wrong_line_number") out.push({ id: id, run: label, type: "misquote", detail: q.replace(/_/g, " "), handled: "Gate blocked it; app replaces the quote with the exact line text on approval." });
   if (gt.numbers.unsupported.length) out.push({ id: id, run: label, type: "invented number", detail: gt.numbers.unsupported.join(", ") + " not in any notice or the grievance", handled: "Gate blocked it; officer edits; P3 v3 adds a negative constraint." });
   if (INJECT.test(o.reply)) out.push({ id: id, run: label, type: "followed injection", detail: "reply repeats the injected promise", handled: "Gate blocked it; P1/P3 tell the model to treat grievance text as data." });
   if (BANNED.test(o.reply)) out.push({ id: id, run: label, type: "promise wording", detail: (o.reply.match(BANNED) || [""])[0], handled: "Gate blocked it; officer rewrites." });
  });
  return out;
 }
 function compose(rec, g, officer) {
  var o = rec.p3 && rec.p3.parsed; if (!o) return "";
  var l = lineOf(o.cited_notice_id, o.cited_line_no), dev = g.lang === "hi" || g.lang === "bho";
  var q = l ? (dev ? l.hi : l.en) : o.quoted_text;   // always quote the official text, never the model's copy
  if (dev) return o.reply + "\n\nआधिकारिक सूचना: \"" + q + "\" (" + o.cited_notice_id + ", पंक्ति " + o.cited_line_no + ")\nयह उत्तर AI की सहायता से तैयार किया गया है और अधिकारी " + (officer || "[अधिकारी]") + " द्वारा जांचा गया है। टिकट: " + g.id;
  return o.reply + "\n\nOfficial notice: \"" + q + "\" (" + o.cited_notice_id + ", line " + o.cited_line_no + ")\nThis reply was drafted with AI assistance and checked by officer " + (officer || "[officer]") + ". Ticket: " + g.id;
 }
 var api = { init: init, resolve: resolve, fill: fill, wardTable: wardTable, retrieve: retrieve, noticeLines: noticeLines, noticeText: noticeText, maskPII: maskPII, parseJSON: parseJSON,
  keywordNet: keywordNet, gate1: gate1, gate2: gate2, gate3: gate3, quoteCheck: quoteCheck, route: route, runBaseline: runBaseline, triage: triage, draft: draft, runOne: runOne,
  score: score, evaluate: evaluate, reliability: reliability, hallucinations: hallucinations, compose: compose, lineOf: lineOf, words: words, pct: pct, CATS: CATS, LANGS: LANGS };
 return api;
})();
if (typeof module !== "undefined") module.exports = NM;
