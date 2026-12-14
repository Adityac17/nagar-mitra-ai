#!/usr/bin/env python3
"""Inline data, prompts, core and baked results into src/app.html -> dist/index.html and ./index.html"""
import json, glob, os, re
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
rd = lambda *p: open(os.path.join(ROOT, *p), encoding="utf-8").read()
def js_safe(s):  # keep inline scripts from closing early
    return re.sub(r"</(script)", r"<\\/\1", s, flags=re.I).replace("<!--", "<\\!--")
def json_safe(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
baked = {}
for f in sorted(glob.glob(os.path.join(ROOT, "results", "*.json"))):
    try:
        baked[os.path.basename(f)[:-5]] = json.load(open(f, encoding="utf-8"))
    except Exception as e:
        print("skip", f, e)
tpl = rd("src", "app.html")
subs = {
    "/*__DATA__*/": "var DATA=" + json_safe(json.loads(rd("data", "data.json"))) + ";",
    "/*__BAKED__*/": "var BAKED=" + json_safe(baked) + ";",
    "/*__PROMPTS__*/": js_safe(rd("src", "prompts.js")),
    "/*__CORE__*/": js_safe(rd("src", "core.js")),
}
for k, v in subs.items():
    assert tpl.count(k) == 1, k
    tpl = tpl.replace(k, v.replace("\\", "\\\\") if False else v)  # plain replace, no regex escapes
os.makedirs(os.path.join(ROOT, "dist"), exist_ok=True)
for out in (os.path.join(ROOT, "dist", "index.html"), os.path.join(ROOT, "index.html")):
    open(out, "w", encoding="utf-8").write(tpl)
print("built", len(tpl), "bytes;", len(baked), "result files baked")
