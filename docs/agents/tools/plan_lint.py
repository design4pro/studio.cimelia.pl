#!/usr/bin/env python3
"""Check the shape of plans in docs/plans/ (item P1 of
docs/agents/proposals/2026-12-05-workstreams-optimization.md; template docs/agents/templates/plan.md).

  plan_lint.py [--base REF] <plan>...         check plans; exit 1 on an error
  plan_lint.py --changed [--base REF]         only plans changed since the base (CI form): committed
                                              since the merge base, uncommitted, and untracked
  plan_lint.py --brief <plan> -               read a brief on stdin; its Writes: field must carry a
                                              row of the plan's "Who writes where" table verbatim
Options: --repo DIR (default .), --probes FILE (default <repo>/docs/plans/probes.md).
--base defaults to origin/develop for --changed (a CI checkout may have no local develop branch: C9 in
the batch-2 ci-lines.md, unverified). A base git cannot
resolve, or one with no merge base with HEAD, exits 2 with a message: a shallow CI checkout may lack
the ref or its history (C1, C8 in the batch-2 ci-lines.md, unverified).

Errors: 1 over 500 lines (--changed only, so old plans are grandfathered until touched, L13);
2 a missing section (Goal, Scope, Design, Steps, Acceptance criteria, Tests, Risks; a plan with a
heading exactly `## Parts` (a number before it is allowed) is a split index and needs only Goal); 3 more than 5 lines between the title and
the first `## `; 4 an acceptance id defined twice, or present at the base and gone now with no note
in the open-questions, decisions or revision-notes sections; 5 a step names a worktree, the brand
folder or a source folder and there is no "Who writes where" table, or the table has no row for a
writer a step names; 6 `unverified` with no claim id (T-n from probes.md, or the plan's own U-n, S-n, P-n) on the
same line (L9).
Warning: an implementer step cites a T-id whose probes.md row is unverified.
Skips docs/plans/archive/, probes.md, and names ending -probes.md, -research.md or -appendix.md (a skip
word elsewhere in the name does not count). A companion file that is not a plan (a rewrite list, an
audit) takes one of these suffixes.
"""
import argparse
import os
import re
import subprocess
import sys

MAX_LINES = 500
MAX_HEAD = 5
SECTIONS = ["Goal", "Scope", "Design", "Steps", "Acceptance criteria", "Tests", "Risks"]
AGENTS = ["implementer", "tester", "designer", "content-i18n", "deployer", "planner", "improver", "retro",
          "verifier", "security-auditor", "researcher", "chief", "user"]
NON_WRITERS = {"verifier", "security-auditor", "researcher", "chief", "user"}
TREE_WORDS = re.compile(r"\.worktrees/|\bworktree\b|\bbrand folder\b|\bsource folder\b", re.I)
AC_ID = re.compile(r"^\s*(?:[-*]|\d+\.)\s+(?:\*\*)?([A-Z]{1,4}-?\d+[a-z]?)\b")
AC_CELL = re.compile(r"^\|\s*(?:\*\*)?([A-Z]{1,4}-?\d+[a-z]?)(?:\*\*)?\s*\|")
CLAIM_ID = re.compile(r"\b[TUSP]\d+\b")
NOTE_SECTIONS = re.compile(r"open questions|decisions|revision notes", re.I)


def skipped(path):
    p = path.replace(os.sep, "/")
    base = os.path.basename(p)
    return bool(re.search(r"(^|/)docs/plans/archive/", p) or base == "probes.md"
                or re.search(r"-(appendix|research|probes)\.md$", base))


def git(repo, *args, check=True):
    r = subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True)
    if check and r.returncode:
        raise RuntimeError(r.stderr.strip())
    return r


def resolve_base(repo, base):
    if git(repo, "rev-parse", "--verify", "-q", base + "^{commit}", check=False).returncode:
        print(f"plan_lint: base '{base}' not found in '{repo}'. A shallow checkout may lack it: in CI, check "
              f"out with fetch-depth: 0 (or fetch the base branch), or pass --base <ref>.", file=sys.stderr)
        sys.exit(2)
    r = git(repo, "merge-base", base, "HEAD", check=False)
    if r.returncode:
        print(f"plan_lint: no merge base of '{base}' and HEAD in '{repo}'. A shallow checkout may lack the "
              f"history: in CI, check out with fetch-depth: 0.", file=sys.stderr)
        sys.exit(2)
    return r.stdout.strip()


def changed_plans(repo, mb):
    names = set()
    for args in (["diff", "-z", "--name-only", "--diff-filter=AMR", mb, "--", "docs/plans/"],
                 ["ls-files", "-z", "-o", "--exclude-standard", "--", "docs/plans/"]):
        names |= {n for n in git(repo, *args).stdout.split("\0") if n.endswith(".md")}
    return sorted(n for n in names if os.path.isfile(os.path.join(repo, n)))


def sections(lines):
    """[(heading text, start index, end index)] for each `## ` heading."""
    heads = [(i, l[3:].strip()) for i, l in enumerate(lines) if l.startswith("## ")]
    return [(t, i, heads[k + 1][0] if k + 1 < len(heads) else len(lines)) for k, (i, t) in enumerate(heads)]


def is_index(secs):
    return any(re.sub(r"^[\d.]+\s*", "", t).strip().lower() == "parts" for t, _, _ in secs)


def find(secs, name):
    for t, s, e in secs:
        if name.lower() in re.sub(r"^[\d.]+\s*", "", t).lower():
            return s, e
    return None


def ac_ids(lines, secs):
    span = find(secs, "Acceptance criteria")
    if not span:
        return []
    out = []
    for i in range(span[0] + 1, span[1]):
        m = AC_ID.match(lines[i]) or AC_CELL.match(lines[i])
        if m and not re.fullmatch(r"-+", m.group(1)):
            out.append((m.group(1), i + 1))
    return out


def writer_table(lines):
    """Rows (line index, text) of the table after a "Who writes where" mention, and its writer column."""
    for i, l in enumerate(lines):
        if "who writes where" not in l.lower():
            continue
        j = i + 1
        while j < len(lines) and j <= i + 3 and not lines[j].startswith("|"):
            j += 1
        if j >= len(lines) or not lines[j].startswith("|"):
            continue
        head = [c.strip().lower() for c in lines[j].strip().strip("|").split("|")]
        col = next((k for k, c in enumerate(head) if c in ("writer", "agent", "who writes", "who")), None)
        rows = []
        k = j + 2
        while k < len(lines) and lines[k].startswith("|"):
            rows.append((k, lines[k]))
            k += 1
        return rows, col
    return None, None


def agents_in(text):
    return {a for a in AGENTS if re.search(rf"(?<![\w-]){re.escape(a)}(?![\w-])", text, re.I)}


def step_owners(lines, secs):
    """[(line index, owners, text)] for each step: the Owner cell of a steps table, else the agents a list item names."""
    span = find(secs, "Steps")
    if not span:
        return []
    out, owner_col = [], None
    for i in range(span[0] + 1, span[1]):
        l = lines[i]
        if l.startswith("|"):
            cells = [c.strip() for c in l.strip().strip("|").split("|")]
            if owner_col is None and any(c.lower() == "owner" for c in cells):
                owner_col = [c.lower() for c in cells].index("owner")
                continue
            if set("".join(cells)) <= set("-: "):
                continue
            if owner_col is not None and owner_col < len(cells):
                out.append((i, agents_in(cells[owner_col]), l))
        elif re.match(r"^\s*(?:[-*]|\d+\.)\s", l):
            out.append((i, agents_in(l), l))
    return out


def probes_status(path):
    status = {}
    if path and os.path.isfile(path):
        for l in open(path, encoding="utf-8"):
            m = re.match(r"^\|\s*(T\d+)\s*\|[^|]*\|([^|]*)\|", l)
            if m:
                status[m.group(1)] = m.group(2).strip()
    return status


def lint(path, rel, changed, base_text, probes):
    errors, warnings = [], []
    text = open(path, encoding="utf-8").read()
    lines = text.splitlines()
    secs = sections(lines)
    err = lambda n, msg: errors.append(f"{rel}:{n}: error: {msg}")

    if changed and len(lines) > MAX_LINES:
        err(len(lines), f"{len(lines)} lines > {MAX_LINES} (L13): split per sub-phase")

    index = is_index(secs)
    for name in (["Goal"] if index else SECTIONS):
        if not find(secs, name):
            err(1, f"missing section: {name}")

    first = secs[0][1] if secs else len(lines)
    title = next((i for i, l in enumerate(lines) if l.startswith("# ")), 0)
    if first - title - 1 > MAX_HEAD:
        err(title + 1, f"{first - title - 1} lines between the title and the first section (max {MAX_HEAD}): "
                       "status and changelog go in Revision notes")

    ids = ac_ids(lines, secs)
    seen = {}
    for i, n in ids:
        if i in seen:
            err(n, f"{i} defined twice (first at line {seen[i]})")
        seen.setdefault(i, n)
    if base_text is not None:
        blines = base_text.splitlines()
        gone = {i for i, _ in ac_ids(blines, sections(blines))} - set(seen)
        notes = "\n".join("\n".join(lines[s:e]) for t, s, e in secs if NOTE_SECTIONS.search(t))
        for i in sorted(gone):
            if not re.search(rf"\b{re.escape(i)}\b", notes):
                err(1, f"{i} is at the base and gone now, with no note in §8 or Revision notes")

    steps = step_owners(lines, secs)
    if any(TREE_WORDS.search(t) for _, _, t in steps):
        rows, col = writer_table(lines)
        if rows is None:
            err(steps[0][0] + 1, "a step names a second tree and the plan has no \"Who writes where\" table")
        else:
            listed = set()
            for _, r in rows:
                cells = r.strip().strip("|").split("|")
                listed |= agents_in(cells[col] if col is not None and col < len(cells) else r)
            for n, owners, _ in steps:
                for a in sorted(owners - NON_WRITERS - listed):
                    err(n + 1, f"the \"Who writes where\" table has no row for {a}")
                listed |= owners

    for n, l in enumerate(lines, 1):
        if re.search(r"\bunverified\b", l) and not CLAIM_ID.search(l):
            err(n, "`unverified` with no claim id (T-n from probes.md, or this plan's U-n/S-n/P-n) on the line (L9)")

    for n, owners, t in steps:
        if "implementer" in owners:
            for tid in sorted(set(re.findall(r"\bT\d+\b", t))):
                if "unverified" in probes.get(tid, ""):
                    warnings.append(f"{rel}:{n + 1}: warning: {tid} is unverified in probes.md and an implementer step cites it")
    return errors, warnings


def check_brief(plan, brief):
    lines = open(plan, encoding="utf-8").read().splitlines()
    rows, _ = writer_table(lines)
    m = re.search(r"^[ \t]*(?:[-*][ \t]+)?\**Writes:\**(.*?)(?=^[ \t]*(?:[-*][ \t]+)?\**[A-Z][A-Za-z ]{1,30}:\**|\Z)",
                  brief, re.S | re.M)
    if not m:
        print(f"{plan}: error: the brief has no Writes: field")
        return 1
    if rows is None:
        print(f"plan_lint --brief: ok ({plan} has no \"Who writes where\" table)")
        return 0
    norm = lambda s: re.sub(r"\s+", " ", s).strip()
    field = norm(m.group(1))
    hit = [r for _, r in rows if norm(r) in field]
    if not hit:
        print(f"{plan}: error: the brief's Writes: field carries no row of the \"Who writes where\" table verbatim")
        return 1
    print(f"plan_lint --brief: ok ({len(hit)} row(s) carried)")
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("plans", nargs="*")
    p.add_argument("--changed", action="store_true")
    p.add_argument("--base")
    p.add_argument("--repo", default=".")
    p.add_argument("--probes")
    p.add_argument("--brief", metavar="PLAN")
    a = p.parse_args(argv)
    if a.brief:
        if a.plans != ["-"]:
            p.error("--brief <plan> - (the brief comes on stdin)")
        return check_brief(a.brief, sys.stdin.read())
    probes = probes_status(a.probes or os.path.join(a.repo, "docs", "plans", "probes.md"))
    mb = None
    if a.changed:
        mb = resolve_base(a.repo, a.base or "origin/develop")
        targets = [(os.path.join(a.repo, n), n) for n in changed_plans(a.repo, mb)]
    elif a.plans:
        if a.base:
            mb = resolve_base(a.repo, a.base)
        targets = [(x, x) for x in a.plans]
    else:
        p.error("give plans or --changed")
    errors, warnings, n = [], [], 0
    for path, rel in targets:
        if skipped(rel):
            print(f"skipped: {rel}")
            continue
        base_text = None
        if mb:
            relrepo = os.path.relpath(os.path.abspath(path), os.path.abspath(a.repo))
            r = git(a.repo, "show", f"{mb}:{relrepo}", check=False)
            base_text = r.stdout if r.returncode == 0 else None
        e, w = lint(path, rel, a.changed, base_text, probes)
        errors += e
        warnings += w
        n += 1
    for line in errors + warnings:
        print(line)
    print(f"plan_lint: {n} plan(s), {len(errors)} error(s), {len(warnings)} warning(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
