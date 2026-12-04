#!/usr/bin/env python3
"""Show that nothing secret leaked, without naming or opening secrets files.

  --repo DIR   scan every file git would commit in DIR (tracked, plus untracked
               files that .gitignore does not cover). Git-ignored files are
               never opened.
  --gone DIR   pass only if DIR no longer exists (a deleted scratch folder).
  --self-test  check the script on a temporary repo.
Prints file:line and the pattern name, never the matched text. Exit 1 on any hit.
"""
import argparse
import os
import re
import subprocess
import sys
import tempfile

PATTERNS = {
    "github-token": re.compile(rb"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})"),
    "private-key": re.compile(rb"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    "assigned-secret": re.compile(
        rb"\b[A-Z0-9_]*(?:SECRET|TOKEN|API_KEY|PASSWORD)[A-Z0-9_]*\s*[:=]\s*['\"]?[A-Za-z0-9_\-+/=]{24,}"),
}

# Committed placeholders and test values, checked 2026-12-04 (relative to the checkout).
# A new entry needs a reason; a removed file just stops matching.
KNOWN = {
    (".dev.vars.example", "assigned-secret"),  # placeholder in the committed example
    ("vitest.config.ts", "assigned-secret"),  # test-only auth secret
    ("e2e/staging/probes/p46-headers.sh", "assigned-secret"),  # fake value in a probe
}


def files(repo):
    out = subprocess.run(["git", "-C", repo, "ls-files", "-z", "-co", "--exclude-standard"],
                         check=True, capture_output=True).stdout
    return [f for f in out.decode().split("\0") if f]


def scan(repo):
    hits = 0
    for rel in files(repo):
        path = os.path.join(repo, rel)
        if os.path.islink(path) or not os.path.isfile(path) or os.path.getsize(path) > 2_000_000:
            continue
        with open(path, "rb") as fh:
            for n, line in enumerate(fh, 1):
                for name, rx in PATTERNS.items():
                    if rx.search(line) and (rel, name) not in KNOWN:
                        print(f"HIT {repo}/{rel}:{n} {name}")
                        hits += 1
    return hits


def self_test():
    tok = "gh" + "p_" + "A" * 36
    with tempfile.TemporaryDirectory() as t:
        subprocess.run(["git", "init", "-q", t], check=True)

        def put(name, text):
            with open(os.path.join(t, name), "w") as fh:
                fh.write(text)

        put(".gitignore", "ignored.txt\n")
        put("ignored.txt", f"X={tok}\n")
        put("clean.txt", "nothing here\n")
        assert scan(t) == 0, "an ignored or clean file was reported"
        put("leak.txt", f"X={tok}\n")
        assert scan(t) == 1, "an untracked leak was not reported"
        assert main(["--gone", os.path.join(t, "absent")]) == 0
        assert main(["--gone", t]) == 1
    print("self-test ok")
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--repo", action="append", default=[])
    p.add_argument("--gone", action="append", default=[])
    p.add_argument("--self-test", action="store_true")
    a = p.parse_args(argv)
    if a.self_test:
        return self_test()
    if not (a.repo or a.gone):
        p.error("give --repo or --gone")
    bad = 0
    for d in a.gone:
        present = os.path.lexists(d)
        print(f"{'FAIL present' if present else 'gone'}: {d}")
        bad += present
    for r in a.repo:
        n = scan(r)
        print(f"{'FAIL' if n else 'ok'}: {r}: {n} hit(s)")
        bad += n
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
