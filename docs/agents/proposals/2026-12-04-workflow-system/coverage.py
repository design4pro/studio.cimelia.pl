#!/usr/bin/env python3
"""Coverage-table skeleton and check for a cimelia.pl plan.

Candidate for docs/agents/tools/coverage.py (item D2 of
docs/agents/proposals/2026-12-04-workflow-system.md).

  coverage.py skeleton <plan.md>            print a skeleton table to stdout
  coverage.py check <plan.md> <table.md>    exit 1 if the table misses an id,
                                            or has a "not written" row with
                                            no reason

Ids come from the plan's "Acceptance criteria" section (bullets that start
with **ID**) and from the first column of tables in its "Tests" section.
Prose test bullets have no id: the tester still maps them by hand.
"""
import re
import sys

ID = r"[A-Z]{1,3}\d+[a-z]?"
SECTION = re.compile(r"^#{2,3} .*?(Acceptance criteria|Tests)\b", re.M)
HEADING = re.compile(r"^#{1,2} ", re.M)


def sections(text, name):
    out = []
    for m in SECTION.finditer(text):
        if m.group(1) != name:
            continue
        rest = text[m.end():]
        end = HEADING.search(rest)
        out.append(rest[: end.start()] if end else rest)
    return "\n".join(out)


def plan_ids(text):
    ac = re.findall(rf"^\s*[-*] \*\*({ID})[.*:]", sections(text, "Acceptance criteria"), re.M)
    tests = re.findall(rf"^\|\s*({ID})\s*\|", sections(text, "Tests"), re.M)
    seen, ordered = set(), []
    for i in ac + tests:
        if i not in seen:
            seen.add(i)
            ordered.append(i)
    return ac, [t for t in ordered if t not in ac]


def main(argv):
    if len(argv) < 3 or argv[1] not in ("skeleton", "check"):
        print(__doc__)
        return 2
    plan = open(argv[2], encoding="utf-8").read()
    ac, tests = plan_ids(plan)
    if argv[1] == "skeleton":
        print(f"# Coverage: {argv[2]}\n")
        print("| Id | Clause | Covered by (file: test name, or smoke row) | Note |")
        print("|---|---|---|---|")
        for i in ac + tests:
            print(f"| {i} | | not written: ? | |")
        print(f"\n<!-- {len(ac)} criteria, {len(tests)} test ids. Split each criterion at"
              " 'with or without', 'and', 'including', 'both'. -->")
        return 0
    table = open(argv[3], encoding="utf-8").read()
    # Expand ranges such as "S1–S6" or "B1-B8" into each id.
    for a, x, b in re.findall(r"\b([A-Z]{1,3})(\d+)\s*[–-]\s*\1?(\d+)\b", table):
        table += " " + " ".join(f"{a}{n}" for n in range(int(x), int(b) + 1))
    missing = [i for i in ac + tests if not re.search(rf"(^|[\s|(,]){re.escape(i)}\b", table, re.M)]
    bare = [l for l in table.splitlines() if re.search(r"not written\s*(:\s*\?)?\s*\|", l)]
    for i in missing:
        print(f"missing: {i}")
    for l in bare:
        print(f"no reason: {l.strip()[:120]}")
    print(f"{len(ac)} criteria, {len(tests)} test ids, {len(missing)} missing, {len(bare)} without reason")
    return 1 if missing or bare else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
