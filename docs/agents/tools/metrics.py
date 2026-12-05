#!/usr/bin/env python3
"""Cross-pipeline metrics from the retros' Metrics sections (item M1 of
docs/agents/proposals/2026-12-05-workstreams-optimization.md; merges OPTIMIZATION P5).

  metrics.py [--since yyyy-mm-dd] [--format md|json] [--retros DIR]

Retro mode only (batch 2). Run-record mode (docs/runs/*/run.md) comes with R1 (batch 4), and with
it brief-gate blocks (B2) and user wait. One row per retro in docs/retro/ (one retro = one pipeline).
Values are read from table rows (`| Label | value |`) and bold bullets (`- **Label:** value`):
  loops        first "Verifier loops..." value that starts with a number; cap hit at 3, or the
               value says "limit reached" or "override"
  majors 2+    majors or blockers the findings row gives for loop 2 or later (as written: the retros
               do not say whether a major was first seen there)
  brief        items in "What caused rework" tagged with the class `brief` (retro.md step 5)
  total        the "Total tokens" value; over 150k: any token value above 150,000 in a tokens row
A value the text does not give is "not given"; one the script cannot read is "unparsed". It
never guesses. Breach lines (for the improver): median loops > 2; any cap hit; any major in
loop >= 2; `brief` rework in 2 or more retros; any run over 150k; any total "not given".
Always exits 0 (a report).
"""
import argparse
import glob
import json
import os
import re
import statistics
import sys

NG, UNP = "not given", "unparsed"
CLASSES = ("brief", "plan", "assumption", "tool", "agent")


def section(text, name):
    m = re.search(rf"^#+ [^\n]*{name}[^\n]*$(.*?)(?=^#+ |\Z)", text, re.M | re.S | re.I)
    return m.group(1) if m else ""


def fields(metrics):
    out = []
    for line in metrics.splitlines():
        m = re.match(r"^\|\s*([^|]+?)\s*\|\s*(.*?)\s*\|\s*$", line)
        if m and not set(m.group(1)) <= set("-: "):
            out.append((m.group(1), m.group(2)))
            continue
        m = re.match(r"^\s*[-*]\s+\*\*([^*]+?):?\*\*:?\s*(.*)$", line)
        if m:
            out.append((m.group(1), m.group(2)))
    return out


def first(fs, rx):
    return next((v for k, v in fs if re.search(rx, k, re.I)), None)


def loops(fs):
    v = first(fs, r"^verifier loops")
    if v is None:
        return NG, NG
    m = re.match(r"^\s*(\d+)\b", v)
    flagged = re.search(r"limit reached|override", v, re.I) is not None
    if m:
        n = int(m.group(1))
        return n, "yes" if n >= 3 or flagged else "no"
    if v.lower().startswith(NG):
        return NG, NG
    return UNP, "yes" if flagged else UNP


def majors(fs, nloops):
    v = first(fs, r"^(verifier )?findings( by severity)?$|^verifier findings")
    if v is None:
        return NG
    total, found = 0, False
    for n, seg in re.findall(r"\b[Ll]oop (\d+)\s*:?\s*([^.;]*)", v):
        if int(n) < 2:
            continue
        found = True
        counts = re.findall(r"(\d+)\s+(?:major|blocker|blocking)", seg, re.I)
        if counts:
            total += sum(int(c) for c in counts)
        elif re.match(r"^\s*(none|0)\b", seg, re.I) or (re.search(r"\bminor\b", seg) and not re.search(r"FAIL", seg)):
            continue
        else:
            return UNP
    if not found and isinstance(nloops, int) and nloops <= 1:
        return 0
    return total if found else NG


def brief_rework(text):
    rework = section(text, "caused rework")
    tags = re.findall(r"`(" + "|".join(CLASSES) + r")`", rework)
    if not tags:
        return "not classified"
    return sum(1 for line in rework.splitlines() if "`brief`" in line)


def tokens(v):
    out = []
    for num, k in re.findall(r"(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k\b)?", v):
        x = float(num.replace(",", ""))
        if k:
            x *= 1000
        elif "," not in num and x < 1000:
            continue
        out.append(int(x))
    return out


def token_fields(fs):
    total_v = first(fs, r"^(total tokens|tokens total)")
    if total_v is None:
        total = NG
    elif total_v.lower().startswith(NG):
        total = NG
    else:
        m = re.match(r"^\s*~?≈?\s*(\d{1,3}(?:,\d{3})+|\d+)\s*(k\b)?", total_v)
        total = (int(m.group(1).replace(",", "")) * (1000 if m.group(2) else 1)) if m else UNP
    rows = [(k, v) for k, v in fs if re.search(r"tokens|over 150k", k, re.I) and not re.search(r"^(total tokens|tokens total)", k, re.I)]
    values = [t for _, v in rows for t in tokens(v)]
    if any(t > 150_000 for t in values):
        over = "yes"
    elif not rows or any(NG in v.lower() or "unknown" in v.lower() for _, v in rows):
        explicit = [v for k, v in rows if re.search(r"over 150k", k, re.I)]
        over = "no" if explicit and re.match(r"^none\b", explicit[0], re.I) and "unknown" not in explicit[0] \
            and NG not in explicit[0] else NG
    else:
        over = "no"
    return total, over


def read(path):
    text = open(path, encoding="utf-8").read()
    fs = fields(section(text, "Metrics"))
    n, cap = loops(fs)
    total, over = token_fields(fs)
    return {"retro": os.path.basename(path)[:-3], "loops": n, "cap_hit": cap, "majors_loop2plus": majors(fs, n),
            "brief_rework": brief_rework(text), "total_tokens": total, "over_150k": over}


def breaches(rs):
    out = []
    parsed = [r["loops"] for r in rs if isinstance(r["loops"], int)]
    if parsed and statistics.median(parsed) > 2:
        out.append(f"BREACH loops: median {statistics.median(parsed):g} > 2")
    names = lambda key, ok: [r["retro"] for r in rs if ok(r[key])]
    for r in names("cap_hit", lambda v: v == "yes"):
        out.append(f"BREACH loops: cap hit in {r}")
    for r in names("majors_loop2plus", lambda v: isinstance(v, int) and v > 0):
        out.append(f"BREACH findings: major in loop >= 2 in {r}")
    brief = names("brief_rework", lambda v: isinstance(v, int) and v > 0)
    if len(brief) >= 2:
        out.append(f"BREACH rework: `brief` in {len(brief)} retros ({', '.join(brief)})")
    for r in names("over_150k", lambda v: v == "yes"):
        out.append(f"BREACH tokens: run over 150k in {r}")
    ng = names("total_tokens", lambda v: v == NG)
    if ng:
        out.append(f"BREACH tokens: total not given in {len(ng)} retros")
    return out


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--since")
    p.add_argument("--format", choices=["md", "json"], default="md")
    p.add_argument("--retros", default="docs/retro")
    a = p.parse_args(argv)
    files = sorted(f for f in glob.glob(os.path.join(a.retros, "*.md"))
                   if re.match(r"\d{4}-\d{2}-\d{2}-", os.path.basename(f)))
    if a.since:
        files = [f for f in files if os.path.basename(f)[:10] >= a.since]
    rs = [read(f) for f in files]
    br = breaches(rs)
    if a.format == "json":
        print(json.dumps({"retros": rs, "breaches": br}, indent=1))
        return 0
    print("| Retro | Loops | Cap hit | Majors in loop >= 2 | Brief rework | Total tokens | Over 150k |")
    print("|---|---|---|---|---|---|---|")
    for r in rs:
        print(f"| {r['retro']} | {r['loops']} | {r['cap_hit']} | {r['majors_loop2plus']} | {r['brief_rework']} "
              f"| {r['total_tokens']} | {r['over_150k']} |")
    parsed = [r["loops"] for r in rs if isinstance(r["loops"], int)]
    med = f"{statistics.median(parsed):g}" if parsed else NG
    count = lambda key, v: sum(1 for r in rs if r[key] == v)
    print(f"\nRetros: {len(rs)} · loops read: {len(parsed)} (unparsed {count('loops', UNP)}, not given "
          f"{count('loops', NG)}) · median loops: {med} · cap hits: {count('cap_hit', 'yes')} · total tokens "
          f"not given: {count('total_tokens', NG)}")
    for line in br:
        print(line)
    print("n/a in retro mode: brief-gate blocks (B2), user wait (R1); they need run records (batch 3-4)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
