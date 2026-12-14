#!/usr/bin/env python3
"""Builds the Case Study 140 presentation (PPTX) from build/metrics.json.

The student's previous deck (Case Study 75) is the template (build/assets/template.pptx): its slide
master, layouts ("ITM Cover", "ITM Content"), theme colours and logo are kept; the six slides are
emptied and rebuilt with the same visual patterns (title, bullets + numbered objectives + example card,
three cards + insight box, flow boxes + table + method card, chart + big-number cards + recommendation,
thank-you slide). Every slide has speaker notes.

Any null metric is shown as "pending" and listed in a warning at the end.
Env vars: METRICS (default build/metrics.json), OUT_DIR (default docs/), TEMPLATE_PPTX.
"""
import copy, json, os, sys
from pathlib import Path

from lxml import etree
from PIL import ImageFont
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION
from pptx.enum.dml import MSO_THEME_COLOR as TC
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Pt

ROOT = Path(__file__).resolve().parent.parent
METRICS = Path(os.environ.get("METRICS", ROOT / "build" / "metrics.json"))
OUT_DIR = Path(os.environ.get("OUT_DIR", ROOT / "docs"))
TEMPLATE = Path(os.environ.get("TEMPLATE_PPTX", ROOT / "build" / "assets" / "template.pptx"))
OUT = OUT_DIR / "NagarMitra_Case_Study_140_Presentation.pptx"
OUT_DIR.mkdir(parents=True, exist_ok=True)
M = json.loads(METRICS.read_text(encoding="utf-8"))

# ------------------------------------------------------------------ pending bookkeeping
PENDING = []
def pend(label):
    if label not in PENDING: PENDING.append(label)
    return "pending"
def pc(v, label, unit="%"):
    if v is None: return pend(label)
    return (f"{v:g}" if isinstance(v, (int, float)) else str(v)) + unit

main, tools, cmp_, case = M["main"], M["tools"], M["comparison"], M["case"]
MP = main["provider"] if main else None
win = cmp_["winner"]; lose = ("gemini" if win == "groq" else "groq") if win else None
WN = tools[win]["name"] if win else None
# the "headline" tool: winner if the comparison exists, otherwise the main-run tool
HP = win or MP
HN = tools[HP]["name"] if HP else None
aud_h = (tools[HP]["audit"] if HP else None) or {}

# ------------------------------------------------------------------ text fitting
_FD = next((p for p in (Path("/usr/share/fonts/truetype/liberation"), Path.home() / "Library/Fonts", Path("/Library/Fonts")) if (p / "LiberationSans-Regular.ttf").exists()), Path("/usr/share/fonts/truetype/liberation"))
FONT_R = str(_FD / "LiberationSans-Regular.ttf")
FONT_B = str(_FD / "LiberationSans-Bold.ttf")
_fc = {}
def _font(sz, bold):
    k = (round(sz * 4), bold)
    if k not in _fc: _fc[k] = ImageFont.truetype(FONT_B if bold else FONT_R, int(round(sz * 4)))
    return _fc[k]
def est_height(paras, width_emu, spc=1.18):
    """Estimated height (EMU) of paragraphs [(runs, opts)] wrapped to width_emu."""
    wpt = width_emu / 12700.0; total = 0.0
    for runs, o in paras:
        indent = o.get("indent", 0) / 12700.0; avail = max(10, wpt - indent)
        words = []                                   # (word, size, bold)
        for t, r in runs:
            for w in t.replace("\n", " \n ").split(" "):
                if w != "": words.append((w, r.get("sz", 14), r.get("b", False)))
        lines, cur, mx = 1, 0.0, max([r.get("sz", 14) for _, r in runs] + [8])
        for w, sz, b in words:
            if w == "\n": lines += 1; cur = 0; continue
            ww = _font(sz, b).getlength(w + " ") / 4.0
            if cur + ww > avail and cur > 0: lines += 1; cur = ww
            else: cur += ww
        total += lines * mx * spc + o.get("spc_after", 0)
    return total * 12700

WARN = []

# ------------------------------------------------------------------ builders
prs = Presentation(str(TEMPLATE))
SW, SH = prs.slide_width, prs.slide_height

def clear_slide(slide):
    """remove everything except the title/body/slide-number placeholders; drop the old chart and link parts."""
    for sh in list(slide.shapes):
        keep = sh.is_placeholder and (sh.placeholder_format.idx in (101, 102, 103) or sh.placeholder_format.type == 13)
        if not keep: sh._element.getparent().remove(sh._element)
    for rId, rel in list(slide.part.rels.items()):
        if rel.reltype.endswith("/hyperlink") or rel.reltype.endswith("/chart"):
            try: slide.part.drop_rel(rId)
            except Exception: pass

COLORS = {"accent1": TC.ACCENT_1, "accent2": TC.ACCENT_2, "accent3": TC.ACCENT_3, "accent4": TC.ACCENT_4, "tx1": TC.TEXT_1, "bg1": TC.BACKGROUND_1, "bg2": TC.BACKGROUND_2}
def set_color(font_or_fill, name):
    font_or_fill.theme_color = COLORS[name]

def shape(slide, name, kind, x, y, w, h, fill=None, line=None, adj=None, lw=12700):
    sp = slide.shapes.add_shape(kind, Emu(x), Emu(y), Emu(w), Emu(h)); sp.name = name
    st = sp._element.find(qn("p:style"))
    if st is not None: sp._element.remove(st)                 # no theme shadow / outline
    if fill: sp.fill.solid(); set_color(sp.fill.fore_color, fill)
    else: sp.fill.background()
    if line: sp.line.color.theme_color = COLORS[line]; sp.line.width = Emu(lw)
    else: sp.line.fill.background()
    if adj is not None and kind == MSO_SHAPE.ROUNDED_RECTANGLE: sp.adjustments[0] = adj / 100000.0
    sp.text_frame.text = ""
    return sp

def R(t, sz=14, b=False, i=False, color="tx1", font="Arial", u=False, hl=None, link=None):
    return (t, dict(sz=sz, b=b, i=i, color=color, font=font, u=u, hl=hl, link=link))
def para(*runs, **o): return (list(runs), o)

def tb(slide, name, x, y, w, h, paras, anchor="t", zero_ins=True, min_sz=11, shrink=True):
    """text box with explicit runs; shrinks fonts (down to min_sz) when the estimate says the text overflows."""
    box = slide.shapes.add_textbox(Emu(x), Emu(y), Emu(w), Emu(h)); box.name = name
    tf = box.text_frame; tf.word_wrap = True
    tf.vertical_anchor = {"t": MSO_ANCHOR.TOP, "ctr": MSO_ANCHOR.MIDDLE}[anchor]
    if zero_ins: tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    inner_w = w - (0 if zero_ins else 182880)
    scale = 1.0
    if shrink:
        while est_height(scale_paras(paras, scale), inner_w) > h * 1.0 and min(r[1].get("sz", 14) for p in paras for r in p[0]) * scale > min_sz:
            scale -= 0.04
        if scale < 1.0: WARN.append(f"shrunk text in '{name}' to {scale:.0%} to fit")
        if est_height(scale_paras(paras, scale), inner_w) > h * 1.0: WARN.append(f"TEXT MAY OVERFLOW in '{name}' (min size reached)")
    for pi, (runs, o) in enumerate(scale_paras(paras, scale)):
        p = tf.paragraphs[0] if pi == 0 else tf.add_paragraph()
        if o.get("align") == "ctr": p.alignment = PP_ALIGN.CENTER
        if o.get("bullet"):
            pPr = p._p.get_or_add_pPr(); pPr.set("marL", "342900"); pPr.set("indent", "-342900")
            bu = etree.SubElement(pPr, qn("a:buSzPct")); bu.set("val", "100000")
            bc = etree.SubElement(pPr, qn("a:buChar")); bc.set("char", "•")
        if o.get("spc_after"): p.space_after = Pt(o["spc_after"] / 1.0)
        for t, r in runs:
            run = p.add_run(); run.text = t; f = run.font
            f.size = Pt(round(r["sz"], 1)); f.bold = r["b"] or None; f.italic = r["i"] or None
            f.name = r["font"]; set_color(f.color, r["color"])
            rPr = run._r.get_or_add_rPr()
            for tag in ("a:ea", "a:cs"):
                e = etree.SubElement(rPr, qn(tag)); e.set("typeface", r["font"])
            if r["u"]: f.underline = True
            if r["hl"]:
                hlx = etree.SubElement(rPr, qn("a:highlight")); c = etree.SubElement(hlx, qn("a:schemeClr")); c.set("val", r["hl"])
                rPr.remove(hlx); rPr.insert(len(rPr.findall(qn("a:solidFill"))) + (1 if rPr.find(qn("a:ln")) is not None else 0), hlx)
            if r["link"]: run.hyperlink.address = r["link"]
    return box
def scale_paras(paras, k):
    if k == 1.0: return paras
    out = []
    for runs, o in paras: out.append(([(t, dict(r, sz=r["sz"] * k)) for t, r in runs], o))
    return out

def title(slide, text):
    for sh in slide.placeholders:
        if sh.placeholder_format.idx == 101:
            tf = sh.text_frame; tf.clear(); r = tf.paragraphs[0].add_run(); r.text = text
            r.font.size = Pt(34); r.font.bold = True; r.font.color.theme_color = TC.ACCENT_1
            tf.paragraphs[0].alignment = PP_ALIGN.LEFT
def notes(slide, text): slide.notes_slide.notes_text_frame.text = text

slides = list(prs.slides)
for s in slides: clear_slide(s)

# ================================================================== slide 1: cover
s = slides[0]
for sh in s.placeholders:
    idx = sh.placeholder_format.idx
    if idx == 102:
        sh.left, sh.top, sh.width, sh.height = Emu(731520), Emu(2286000), Emu(10728655), Emu(1371600)
        tf = sh.text_frame; tf.clear(); p0 = tf.paragraphs[0]; p0.alignment = PP_ALIGN.CENTER
        for k, part in enumerate(("NagarMitra:", "Grievance Routing with Cited Replies")):   # one title, balanced over two lines
            if k: p0.add_line_break()
            r = p0.add_run(); r.text = part; r.font.size = Pt(38); r.font.bold = True; r.font.color.theme_color = TC.BACKGROUND_1
    if idx == 103:
        sh.left, sh.width = Emu(731520), Emu(10728655)
        tf = sh.text_frame; tf.clear()
        def line(text, sz, bold=False, first=False):
            p = tf.paragraphs[0] if first else tf.add_paragraph(); p.alignment = PP_ALIGN.CENTER
            r = p.add_run(); r.text = text; r.font.size = Pt(sz); r.font.bold = bold or None; r.font.color.theme_color = TC.BACKGROUND_1
        line("AI & Prompt Engineering · Case Study No. 140 · Prompt chains, validation gates & tool comparison", 16, first=True)
        line(" ", 10)
        line("By Aditya Sunil Chouksey", 16, bold=True)
        line("Roll No. 150096725070 · B.Tech CSE 2025-29", 14)
notes(s, "Introduce yourself and the case study. NagarMitra helps a Patna municipal desk route citizen grievances and draft replies that quote the official notice text. "
         "The business question is whether replies can quote the notice correctly, and we compare Gemini and Groq free tiers against a no-AI baseline.")

# ================================================================== slide 2: problem statement
s = slides[1]; title(s, "Problem Statement")
tb(s, "scenario head", 548640, 1325880, 6035040, 411480, [para(R("The scenario", 20, b=True))], anchor="ctr")
tb(s, "scenario bullets", 548640, 1783080, 6035040, 1737360, [
    para(R(f"Patna's grievance desk gets about {case['volume']} grievances a month in English, Hindi, Hinglish and Bhojpuri.", 15), bullet=True, spc_after=6),
    para(R("Officers copy lines from official notices by hand, and a hurried copy can change a date or an hour.", 15), bullet=True, spc_after=6),
    para(R("Business question: can replies quote the official notice text correctly, and cite the line they used?", 15), bullet=True, spc_after=6)], anchor="t", zero_ins=False, min_sz=13)
tb(s, "objectives head", 548640, 3611880, 6035040, 411480, [para(R("Objectives", 20, b=True))], anchor="ctr")
objs = ["Route each grievance: category, ward, urgency, risky cases flagged", "Draft a reply that quotes and cites one notice line exactly", "Compare Gemini and Groq free tiers with a no-AI baseline"]
for i, t in enumerate(objs):
    y = 4114800 + i * 566928
    shape(s, f"obj {i+1} dot", MSO_SHAPE.OVAL, 548640, y, 420624, 420624, fill="accent1", line="accent1")
    tb(s, f"obj {i+1} num", 548640, y, 420624, 420624, [para(R(str(i + 1), 15, b=True, color="bg1"), align="ctr")], anchor="ctr", shrink=False)
    tb(s, f"obj {i+1} text", 1143000, y - 20000, 5486400, 460624, [para(R(t, 15))], anchor="ctr", min_sz=12)
ex = M["example"]
shape(s, "example card", MSO_SHAPE.ROUNDED_RECTANGLE, 6995160, 1325880, 4663440, 4434840, fill="bg2", line="bg2", adj=2474)
tb(s, "example head", 7269480, 1463040, 4206240, 411480, [para(R("One grievance, one cited reply", 18, b=True, color="accent1"))], anchor="ctr")
tb(s, "example input label", 7269480, 1920240, 4206240, 274320, [para(R(f"Grievance ({ex['lang'].capitalize()}, ward {ex['ward']}):", 13, color="accent2"))], anchor="ctr")
tb(s, "example text", 7269480, 2212848, 4206240, 800000, [para(R("Suna hai ", 14, font="Courier New"), R("Kankarbagh me next week paani band", 14, b=True, color="bg1", font="Courier New", hl="accent1"),
                                                           R(" rahega. Kis date ko aur kitne ghante ke liye?", 14, font="Courier New"))], anchor="t", min_sz=11)
tk = ex["ticket"]
tb(s, "example ticket", 7269480, 3063240, 4206240, 780000, [para(R("Routed ticket: ", 14, b=True), R(f"{ex['category'].capitalize()} · {tk['department']} · {tk['zone_office']} · priority {tk['priority']} · SLA {tk['sla_hours']} h · officer approves", 14))], anchor="t", min_sz=11)
tb(s, "example reply", 7269480, 3886200, 4206240, 1500000, [
    para(R("Reply cites " + ex["cited"] + ":", 14, b=True, color="accent1"), spc_after=3),
    para(R("“" + ex["quote"] + "”", 14, i=True), spc_after=3),
    para(R("Gate 3: exact quote, numbers supported, " + ("pass" if ex["gate_pass"] else "fail"), 14, b=True, color="accent4" if ex["gate_pass"] else "accent1"))], anchor="t", min_sz=11)
notes(s, "A Patna grievance desk gets about 900 grievances a month, in four language styles, and officers copy lines from notices by hand. "
         "Our three objectives are routing, cited replies, and a tool comparison. On the right is one example: a Hinglish question about a water shutdown becomes a routed ticket and a reply that quotes NM-WAT-041 line 1 exactly. "
         "This example uses gold labels and a hand-written reply that passes Gate 3; it is an illustration, not a measured model output.")

# ================================================================== slide 3: our solution
s = slides[2]; title(s, "Our Solution")
tb(s, "subtitle", 548640, 1143000, 10515600, 411480, [para(R("Three prompts in a chain; each one has a gate that checks its output before the next step", 16, color="accent2"))], anchor="ctr")
cards = [("P1: Classify and extract", "Reads English, Hindi, Hinglish or Bhojpuri and returns category, ward, locality and urgency as JSON.", "Gate 1: valid JSON + ward", "A bad triage retries once, then goes to an officer.", False),
         ("P2: Sensitivity flag + keyword net", "Flags live wires, sewage, bribes or discrimination so a senior officer sees them.", "The net only adds flags", "A model miss on a risky case is caught by a simple rule.", False),
         ("★ P3: Cited reply + Gate 3", "Writes a short reply that quotes one notice line and cites its notice id and line number.", "Gate 3: exact quote", "A blocked reply shows the officer the exact official line.", True)]
xs = [548640, 4389120, 8229600]
for (t, idea, g, note, hi), x in zip(cards, xs):
    cf, c1, c2 = ("accent1", "bg1", "bg1") if hi else ("bg2", "tx1", "accent1")
    shape(s, f"card {t[:2]}", MSO_SHAPE.ROUNDED_RECTANGLE, x, 1783080, 3520440, 2926080, fill=cf, line=cf, adj=3125)
    tb(s, f"card {t[:4]} title", x + 228600, 1965960, 3063240, 685800, [para(R(t, 17, b=True, color=c1))], min_sz=14)
    tb(s, f"card {t[:4]} idea", x + 228600, 2651760, 3063240, 777240, [para(R(idea, 14, color=c1))], min_sz=12)
    tb(s, f"card {t[:4]} gate", x + 228600, 3474720, 3063240, 365760, [para(R(g, 15, b=True, color=c2 if not hi else "bg1"))], anchor="ctr", min_sz=12)
    tb(s, f"card {t[:4]} note", x + 228600, 3886200, 3063240, 731520, [para(R(note, 14, i=True, color=c1))], min_sz=12)
shape(s, "insight box", MSO_SHAPE.ROUNDED_RECTANGLE, 548640, 4983480, 11201400, 822960, fill="bg1", line="accent3", adj=11111, lw=19050)
shape(s, "insight dot", MSO_SHAPE.OVAL, 777240, 5138928, 512064, 512064, fill="accent1", line="accent1")
tb(s, "insight mark", 777240, 5138928, 512064, 512064, [para(R("!", 20, b=True, color="bg1"), align="ctr")], anchor="ctr", shrink=False)
tb(s, "insight text", 1463040, 5029200, 10058400, 731520, [para(R("Key idea: ", 15, b=True, color="accent1"), R("retrieval of notice lines is deterministic and a rule table does the routing, so the model only writes; every reply is checked by Gate 3 and approved by an officer.", 15))], anchor="ctr", min_sz=12)
notes(s, "The solution is a chain of three prompts. P1 classifies and extracts the ward and urgency, P2 flags risky cases with a keyword safety net behind it, and P3 drafts a reply that must quote and cite one notice line. "
         "Each step has a JSON contract and a gate, so a failure is caught early. The key idea is that the model only writes: retrieval and routing are plain rules, and an officer approves every reply.")

# ================================================================== slide 4: working
s = slides[3]; title(s, "Working (Method / Mind Map)")
flow = [("Grievance", "4 languages", False), ("Mask PII", "phone, email", False), ("P1 + Gate 1", "classify, ward", True), ("P2 + net", "sensitive?", True), ("Retrieve", "notice lines", False),
        ("P3 + Gate 3", "cited reply", True), ("Rule table", "dept, zone, SLA", False), ("Officer", "approves, edits", False), ("Log", "who, when, why", False)]
bw, gap, x0, y0, bh = 1005840, 228600, 548640, 1280160, 1005840
for i, (a, b, ai) in enumerate(flow):
    x = x0 + i * (bw + gap)
    shape(s, f"flow {i+1}", MSO_SHAPE.ROUNDED_RECTANGLE, x, y0, bw, bh, fill="accent1" if ai else "bg2", line="accent1" if ai else "accent3", adj=9524)
    col = "bg1" if ai else "tx1"
    tb(s, f"flow {i+1} text", x + 45720, y0, bw - 91440, bh, [para(R(a, 12, b=True, color=col), align="ctr"), para(R(b, 10.5, color=col), align="ctr")], anchor="ctr", min_sz=10)
    if i < len(flow) - 1:
        ar = shape(s, f"arrow {i+1}", MSO_SHAPE.RIGHT_ARROW, x + bw + 25400, y0 + bh // 2 - 91440, gap - 50800, 182880, fill="accent2", line="accent2")
tb(s, "flow legend", 548640, 2377440, 11000000, 274320, [para(R("Maroon boxes call the model; every other box is a plain rule or a person.", 12, i=True, color="accent2"))], anchor="ctr", min_sz=11)
tb(s, "gates head", 548640, 2743200, 5486400, 365760, [para(R("What each gate checks", 18, b=True, color="accent1"))], anchor="ctr")
# gates table
rows = [("Gate", "Checks", "If it fails"),
        ("1", "valid JSON, enums, ward in table", "retry once, then officer"),
        ("2", "evidence is in the grievance; net can force the flag", "net adds the flag"),
        ("3", "exact quote, line was offered, numbers in the line, script, no promise", "reply blocked, officer edits")]
tw = [640080, 2834640, 1828800]; th = [320040, 457200, 457200, 640080]
gf = s.shapes.add_table(4, 3, Emu(548640), Emu(3154680), Emu(sum(tw)), Emu(sum(th))); gf.name = "gates table"
tbl = gf.table
tblPr = tbl._tbl.tblPr
for a in ("firstRow", "bandRow"): tblPr.attrib.pop(a, None)
sid = tblPr.find(qn("a:tableStyleId"))
if sid is not None: tblPr.remove(sid)
def cell_fmt(c, text, hdr):
    c.margin_left = c.margin_right = Emu(91440); c.margin_top = c.margin_bottom = Emu(45720); c.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf = c.text_frame; tf.word_wrap = True; p = tf.paragraphs[0]; r = p.add_run(); r.text = text
    r.font.size = Pt(12); r.font.bold = hdr or None; r.font.name = "Arial"; r.font.color.theme_color = TC.BACKGROUND_1 if hdr else TC.TEXT_1
    tcPr = c._tc.get_or_add_tcPr()
    for side in ("a:lnL", "a:lnR", "a:lnT", "a:lnB"):
        ln = etree.SubElement(tcPr, qn(side)); ln.set("w", "9525")
        sf = etree.SubElement(ln, qn("a:solidFill")); cc = etree.SubElement(sf, qn("a:srgbClr")); cc.set("val", "E2CBD5")
    fl = etree.SubElement(tcPr, qn("a:solidFill")); cc = etree.SubElement(fl, qn("a:srgbClr")); cc.set("val", "A81B50" if hdr else "FFFFFF")
for ci, w in enumerate(tw): tbl.columns[ci].width = Emu(w)
for ri, h in enumerate(th): tbl.rows[ri].height = Emu(h)
for ri, row in enumerate(rows):
    for ci, t in enumerate(row): cell_fmt(tbl.cell(ri, ci), t, ri == 0)
tb(s, "gates note", 548640, 5303520, 5300000, 640080, [para(R("Routing uses a plain rule table (department, zone office, priority, SLA), so it can be explained and audited.", 13))], anchor="t", min_sz=11)
# method card
shape(s, "method card", MSO_SHAPE.ROUNDED_RECTANGLE, 6858000, 2743200, 4800600, 3154680, fill="bg2", line="bg2", adj=2899)
tb(s, "method head", 7132320, 2834640, 4297680, 365760, [para(R("How we proved it works", 18, b=True, color="accent1"))], anchor="ctr")
H = M["hallucinations"]
_rel = M["reliability"].get(HP) if HP else None
_rel_n = _rel["items"] if _rel else 10
_rel_r = (_rel["runs"] // max(1, _rel["items"])) if _rel else 10
steps = [f"Gold labels on all {case['n_grievances']} grievances (25 per language)", f"{case['n_audit']}-case scored audit with a verdict for each reply", f"{_rel_r}-run reliability: {_rel_n} cases, P3 repeated {_rel_r} times",
         "Hallucination log: every blocked or invented item", "Baseline comparison: keyword rules and a template reply"]
tb(s, "method steps", 7132320, 3246120, 4343400, 2057400, [para(R(t, 14), bullet=False, spc_after=9) for t in steps], anchor="t", min_sz=11)
if H["total"] is None: res = pend("hallucination log (slide 4)") + ": results not saved yet"; rc = "accent2"
else:
    res = f"{H['total']} errors logged · {H['passed_gate']} passed Gate 3"; rc = "accent4" if H["passed_gate"] == 0 else "accent1"
tb(s, "method result", 7132320, 5349240, 4297680, 411480, [para(R(res, 15, b=True, color=rc))], anchor="ctr", min_sz=12)
notes(s, "This is the full flow. The grievance is masked, then P1 and P2 run with their gates, retrieval offers candidate notice lines, P3 drafts the reply, a rule table routes the ticket, and an officer approves and the decision is logged. "
         "The three gates are listed on the left. On the right is how we proved it works: gold labels, a 40-case scored audit, a 10-run reliability test, a hallucination log and a baseline comparison.")

# ================================================================== slide 5: conclusion
s = slides[4]; title(s, "Conclusion")
cd = CategoryChartData(number_format='0.#"%"')
cats = ["Keyword baseline"]; vals = [M["baseline"]["audit"]["correct"]]; cols = [RGBColor(0xC9, 0xC9, 0xD1)]
if win:
    cats += [tools[lose]["name"], tools[win]["name"]]; vals += [(tools[lose]["audit"] or {}).get("correct"), (tools[win]["audit"] or {}).get("correct")]; cols += [RGBColor(0x6B, 0x6B, 0x76), RGBColor(0xA8, 0x1B, 0x50)]
elif HP:
    cats += [HN]; vals += [aud_h.get("correct")]; cols += [RGBColor(0xA8, 0x1B, 0x50)]
else:
    cats += ["Gemini", "Groq"]; vals += [None, None]; cols += [RGBColor(0x6B, 0x6B, 0x76), RGBColor(0xA8, 0x1B, 0x50)]
cd.categories = cats; cd.add_series("Correct %", vals)
gfc = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Emu(457200), Emu(1188720), Emu(4937760), Emu(3291840), cd); gfc.name = "audit chart"
ch = gfc.chart; ch.has_legend = False; ch.has_title = True
ch.chart_title.text_frame.text = "Correct % on the 40-case audit (higher is better)"
tr = ch.chart_title.text_frame.paragraphs[0].runs[0]; tr.font.size = Pt(14); tr.font.bold = False; tr.font.color.theme_color = TC.TEXT_1
ch.value_axis.maximum_scale = 100; ch.value_axis.minimum_scale = 0; ch.value_axis.visible = False; ch.value_axis.has_major_gridlines = False
ca = ch.category_axis; ca.tick_labels.font.size = Pt(12); ca.format.line.color.rgb = RGBColor(0x88, 0x88, 0x88); ca.has_major_gridlines = False
plot = ch.plots[0]; plot.gap_width = 150; plot.has_data_labels = True
dl = plot.data_labels; dl.font.size = Pt(13); dl.number_format = '0.#"%"'; dl.number_format_is_linked = False; dl.position = XL_LABEL_POSITION.OUTSIDE_END
ser = plot.series[0]
for i, c in enumerate(cols):
    pt = ser.points[i]; pt.format.fill.solid(); pt.format.fill.fore_color.rgb = c
if all(v is None for v in vals[1:]):
    tb(s, "chart pending", 1100000, 2500000, 3800000, 500000, [para(R("pending: audit runs not saved yet", 14, i=True, color="accent2"), align="ctr")], anchor="ctr")
    pend("slide 5 chart: Correct % on the audit")
T = M["time"]
big = [(pc(main["quote"] if main else None, "slide 5 exact-quote rate"), "of raw model replies copied the notice text exactly; Gate 3 blocks the rest" if main else "exact-quote rate of the raw model (needs the main run)")]
big.append((pc(aud_h.get("correct"), "slide 5 Correct % on the audit"), (f"Correct on the 40-case audit with {HN} (keyword baseline: {M['baseline']['audit']['correct']:g}%)" if HP and aud_h.get("correct") is not None else "Correct on the 40-case audit (needs E1 + E2)")))
if T["speedup"] is not None: big.append((f"{T['speedup']:g}×", f"faster per reply with the draft ({T['assisted_avg_s']} s vs {T['manual_avg_s']} s by hand)"))
else: big.append((pc(main["cite"] if main else None, "slide 5 citation accuracy"), "of replies cited the gold notice line" if main else "citation accuracy (needs the main run)"))
for i, (v, lab) in enumerate(big):
    y = 1234440 + i * 1115568
    shape(s, f"stat {i+1} card", MSO_SHAPE.ROUNDED_RECTANGLE, 5760720, y, 5897880, 960120, fill="bg2", line="bg2", adj=9524)
    tb(s, f"stat {i+1} value", 5943600, y, 1737360, 960120, [para(R(v, 26 if v != "pending" else 22, b=True, color="accent1"))], anchor="ctr", min_sz=18)
    tb(s, f"stat {i+1} label", 7726680, y, 3794760, 960120, [para(R(lab, 14))], anchor="ctr", min_sz=11)
gn = M["gonogo"]
if win and main:
    rec = [R("Recommendation: ", 15, b=True, color="bg1"), R(f"use {WN} to draft, with Gate 3 on and an officer approving every reply (human-in-the-loop). Go / no-go: {gn['result'] if gn else pend('go/no-go (slide 5)')}.", 15, color="bg1")]
else:
    pend("slide 5 recommendation (needs both tools)")
    rec = [R("Recommendation: ", 15, b=True, color="bg1"), R("pending the measured results. The design recommendation stands: a gated prompt chain with an officer approving every reply (human-in-the-loop).", 15, color="bg1")]
shape(s, "recommendation box", MSO_SHAPE.ROUNDED_RECTANGLE, 548640, 4892040, 11109960, 868680, fill="accent1", line="accent1", adj=10526)
tb(s, "recommendation text", 777240, 4892040, 10698480, 868680, [para(*rec)], anchor="ctr", min_sz=12)
links = [("Report", "../docs/NagarMitra_Case_Study_140_Report.pdf"), ("Prompt library", "../docs/prompt_library.md"), ("Workflow", "../docs/workflow.md"), ("Responsible AI", "../docs/responsible_ai.md"),
         ("Source code", "../src/core.js"), ("Results data", "../results/"), ("README", "../README.md")]
runs = [R("Deliverables: ", 12, b=True)]
for i, (t, l) in enumerate(links):
    if i: runs.append(R("  ·  ", 12, color="accent2"))
    runs.append(R(t, 12, color="accent1", u=True, link=l))
tb(s, "deliverable links", 1188720, 5989320, 9418320, 365760, [para(*runs)], anchor="ctr", min_sz=11)
if main:
    ans = f"The raw model quoted exactly in {pc(main['quote'], 'q')} of replies and cited the right line in {pc(main['cite'], 'c')}"
else: ans = "The measured results are still pending"
notes(s, f"{ans}. Gate 3 blocks the replies that are not exact, and the app inserts the official line on approval, so approved replies quote the notice correctly. "
         + (f"{WN} scored higher in the weighted tool comparison, and the go / no-go result is {gn['result'] if gn else 'pending'}. " if win and gn else "The tool comparison and go / no-go checklist will be filled in from the saved runs. ")
         + "Our recommendation is human-in-the-loop use: the gates and the officer matter more than a few points between the tools.")

# ================================================================== slide 6: thank you
s = slides[5]
for sh in s.placeholders:
    idx = sh.placeholder_format.idx
    if idx == 102:
        tf = sh.text_frame; tf.clear(); r = tf.paragraphs[0].add_run(); r.text = "Thank You"; r.font.size = Pt(40); r.font.bold = True; r.font.color.theme_color = TC.BACKGROUND_1; tf.paragraphs[0].alignment = PP_ALIGN.CENTER
    if idx == 103:
        tf = sh.text_frame; tf.clear(); p = tf.paragraphs[0]; p.alignment = PP_ALIGN.CENTER; r = p.add_run(); r.text = "Questions?"; r.font.size = Pt(18); r.font.color.theme_color = TC.BACKGROUND_1
notes(s, "Invite questions. Likely viva questions: why a chain instead of one prompt, why the gate checks the quote character by character, why retrieval is deterministic, "
         "how the keyword net works, and which result most challenges the recommendation.")

prs.save(str(OUT))
print(f"Presentation written: {OUT} ({len(prs.slides)} slides)")
for w in WARN: print("  fit note: " + w)
if PENDING:
    print(f"\nWARNING: {len(PENDING)} pending value(s) in the presentation:")
    for p in PENDING: print("  - " + p)
else:
    print("No pending items.")
