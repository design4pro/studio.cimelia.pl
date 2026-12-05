#!/usr/bin/env python3
"""Check docs/agents/lessons.md and list rows for the improver (item L1 of
docs/agents/proposals/2026-12-05-workstreams-optimization.md).

  lessons_lint.py                 check the table's shape; exit 1 on an error (CI form)
  lessons_lint.py --due [DATE]    rows whose "Review by" date is on or before DATE (default today)
  lessons_lint.py --stale [N]     prompt-only rows that no retro among the N newest (default 8)
                                  cites by L-id in its Recurring section
  lessons_lint.py --enforce       prompt-only rows marked "recurred <n>" with n >= 3
Options: --file (default docs/agents/lessons.md), --root (default .), --retros (default docs/retro).

Errors: a row without 6 cells; an L-id twice; "Enforced by" empty; "Review by" not a date
(yyyy-mm-dd, a note may follow), not `none: <reason>` and not `when <event>`; a "Lives in" file
name that is absolute, starts with `~` or has a `..` part (rejected without a lookup), or that does
not exist (backticked names, looked up from the root, then in .claude/agents/,
docs/agents/, docs/agents/tools/, .claude/hooks/). Warning: a bare `none` in "Review by".
Prompt-only: "Enforced by" starts with "prompt" and names nothing else (no `;`).
The listings only report; nothing is removed.
"""
import argparse
import datetime
import glob
import os
import re
import sys

LOOKUP = ["", ".claude/agents", "docs/agents", "docs/agents/tools", ".claude/hooks"]
DATE = re.compile(r"^(\d{4}-\d{2}-\d{2})\b")


def rows(path):
    out = []
    for n, line in enumerate(open(path, encoding="utf-8"), 1):
        if not re.match(r"^\|\s*(\*\*|L\d+\b|[A-Z]?\d)", line):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if cells and cells[0].startswith("**"):
            continue  # a topic row
        out.append((n, cells))
    return out


def prompt_only(cells):
    return cells[4].startswith("prompt") and ";" not in cells[4]


def lives_in(root, cell):
    """(name, problem) for each backticked file name that is not repo-relative or does not exist."""
    bad = []
    for name in re.findall(r"`([^`\s<>*]+)`", cell):
        if "." not in os.path.basename(name.rstrip("/")) and not name.endswith("/"):
            continue  # not a file name
        if os.path.isabs(name) or name.startswith("~") or ".." in name.replace("\\", "/").split("/"):
            bad.append((name, "is not a repo-relative name"))  # never looked up outside the root
        elif not any(os.path.exists(os.path.join(root, d, name)) for d in LOOKUP):
            bad.append((name, "does not exist"))
    return bad


def check(path, root):
    errors, warnings, seen, good = [], [], {}, []
    for n, cells in rows(path):
        lid = cells[0]
        if len(cells) != 6:
            errors.append(f"{path}:{n}: {lid}: {len(cells)} cells, not 6")
            continue
        if lid in seen:
            errors.append(f"{path}:{n}: {lid} twice (first at line {seen[lid]})")
        seen.setdefault(lid, n)
        if not cells[4]:
            errors.append(f"{path}:{n}: {lid}: \"Enforced by\" is empty")
        rb = cells[5]
        if rb == "none":
            warnings.append(f"{path}:{n}: warning: {lid}: \"Review by\" is `none` with no reason")
        elif not (DATE.match(rb) or re.match(r"^none:\s*\S", rb) or re.match(r"^when\s+\S", rb)):
            errors.append(f"{path}:{n}: {lid}: \"Review by\" is not a date, `none: <reason>` or `when <event>`")
        for name, problem in lives_in(root, cells[3]):
            errors.append(f"{path}:{n}: {lid}: \"Lives in\" names {name}, which {problem}")
        good.append((n, cells))
    return errors, warnings, good


def recurring_citations(retro_dir, newest):
    files = sorted(glob.glob(os.path.join(retro_dir, "*.md")), reverse=True)
    files = [f for f in files if re.match(r"\d{4}-\d{2}-\d{2}-", os.path.basename(f))][:newest]
    cited = set()
    for f in files:
        text = open(f, encoding="utf-8").read()
        m = re.search(r"^#+ [^\n]*Recurring[^\n]*$(.*?)(?=^#+ |\Z)", text, re.M | re.S)
        if m:
            cited |= set(re.findall(r"\bL\d+\b", m.group(1)))
    return cited, len(files)


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--file", default="docs/agents/lessons.md")
    p.add_argument("--root", default=".")
    p.add_argument("--retros", default="docs/retro")
    p.add_argument("--due", nargs="?", const=datetime.date.today().isoformat())
    p.add_argument("--stale", nargs="?", type=int, const=8)
    p.add_argument("--enforce", action="store_true")
    a = p.parse_args(argv)
    errors, warnings, good = check(a.file, a.root)
    for line in errors + warnings:
        print(line)
    if a.due:
        for n, c in good:
            m = DATE.match(c[5])
            if m and m.group(1) <= a.due:
                print(f"due {c[0]} (Review by {c[5]}): {c[2][:80]}")
    if a.stale is not None:
        cited, count = recurring_citations(a.retros, a.stale)
        for n, c in good:
            if prompt_only(c) and c[0] not in cited:
                print(f"stale {c[0]} (prompt only; not cited in the {count} newest retros): {c[2][:80]}")
    if a.enforce:
        for n, c in good:
            m = re.search(r"recurred (\d+)", " ".join(c[2:]))
            if prompt_only(c) and m and int(m.group(1)) >= 3:
                print(f"enforce {c[0]} (prompt only, recurred {m.group(1)} times): {c[2][:80]}")
    total = len(good) + sum(1 for e in errors if "cells, not 6" in e)
    print(f"lessons_lint: {total} rows, {len(errors)} error(s), {len(warnings)} warning(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
