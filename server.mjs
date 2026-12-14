// NagarMitra local runner: serves the app and forwards model calls to Gemini / Groq.
// Keys are read from .env on YOUR computer and never sent to the browser.
// Run:  node server.mjs   then open http://localhost:8787
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const RESULTS = path.join(ROOT, "results");
fs.mkdirSync(RESULTS, { recursive: true });

// --- minimal .env loader (no dependencies) ---
const envFile = path.join(ROOT, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const KEYS = { gemini: process.env.GEMINI_API_KEY || "", groq: process.env.GROQ_API_KEY || "" };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callGemini({ model, system, user, temperature }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: { temperature, responseMimeType: "application/json" },
  };
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": KEYS.gemini }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { status: r.status, error: j.error?.message || r.statusText, retryAfter: 20 };
  const text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
  return { status: 200, text, tokens: j.usageMetadata?.totalTokenCount ?? null };
}

async function callGroq({ model, system, user, temperature }) {
  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${KEYS.groq}` },
    body: JSON.stringify({ model, temperature, response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { status: r.status, error: j.error?.message || r.statusText, retryAfter: Number(r.headers.get("retry-after")) || 15 };
  return { status: 200, text: j.choices?.[0]?.message?.content || "", tokens: j.usage?.total_tokens ?? null };
}

// one model call, with up to 4 waits on rate-limit (429) or server errors
async function llm(req) {
  const fn = req.provider === "gemini" ? callGemini : req.provider === "groq" ? callGroq : null;
  if (!fn) return { error: "unknown provider" };
  if (!KEYS[req.provider]) return { error: `No ${req.provider.toUpperCase()}_API_KEY in .env` };
  for (let i = 0; i < 5; i++) {
    const t0 = Date.now();
    let r;
    try { r = await fn(req); } catch (e) { r = { status: 0, error: String(e.message || e), retryAfter: 5 }; }
    if (r.status === 200) return { text: r.text, ms: Date.now() - t0, tokens: r.tokens };
    if (r.status === 429 || r.status >= 500 || r.status === 0) { await sleep(Math.min(60, r.retryAfter * (i + 1)) * 1000); continue; }
    return { error: `${r.status}: ${r.error}` };
  }
  return { error: "rate limited: gave up after 5 tries" };
}

const TYPES = { ".html": "text/html; charset=utf-8", ".json": "application/json", ".csv": "text/csv; charset=utf-8", ".js": "text/javascript", ".md": "text/markdown; charset=utf-8" };
function send(res, code, obj, type = "application/json") {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store" });
  res.end(typeof obj === "string" || Buffer.isBuffer(obj) ? obj : JSON.stringify(obj));
}
function readBody(req) { return new Promise((ok) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => ok(b)); }); }

http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (u.pathname === "/api/health") return send(res, 200, { ok: true, gemini: !!KEYS.gemini, groq: !!KEYS.groq });
    if (u.pathname === "/api/llm" && req.method === "POST") return send(res, 200, await llm(JSON.parse(await readBody(req))));
    if (u.pathname === "/api/results" && req.method === "GET") {
      const out = {};
      for (const f of fs.readdirSync(RESULTS).filter((f) => f.endsWith(".json"))) out[f.replace(/\.json$/, "")] = JSON.parse(fs.readFileSync(path.join(RESULTS, f), "utf8"));
      return send(res, 200, out);
    }
    const m = u.pathname.match(/^\/api\/results\/([\w.-]+)$/);
    if (m && req.method === "POST") { fs.writeFileSync(path.join(RESULTS, m[1] + ".json"), await readBody(req)); return send(res, 200, { saved: m[1] }); }
    // static files from the project folder (index.html, data/, docs/)
    const rel = u.pathname === "/" ? "index.html" : decodeURIComponent(u.pathname).replace(/^\/+/, "");
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || rel.startsWith(".env") || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, "Not found", "text/plain");
    return send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || "application/octet-stream");
  } catch (e) { return send(res, 500, { error: String(e.message || e) }); }
}).listen(PORT, "127.0.0.1", () => {
  console.log(`NagarMitra running at http://localhost:${PORT}`);
  console.log(`Gemini key: ${KEYS.gemini ? "found" : "missing"} | Groq key: ${KEYS.groq ? "found" : "missing"}  (edit .env to add)`);
});
