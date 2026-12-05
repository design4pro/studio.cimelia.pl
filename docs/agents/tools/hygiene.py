#!/usr/bin/env python3
"""Repo hygiene in one command (item X2 of docs/agents/proposals/2026-12-05-workstreams-optimization.md;
check:hygiene in docs/agents/checks.md).

  hygiene.py --base <ref> [--repo DIR] [--baseline FILE]

  hygiene.py --base <ref> [--repo DIR] [--baseline FILE] [--candidates]

Read-only. Four kinds of hit over what git would commit (tracked files, plus untracked files that
.gitignore does not cover; ignored files are never opened):
  home    a home-folder path: /Users/<name> or /home/<name>/ (CI's own /home/runner/ is allowed);
          placeholders such as /Users/<name> and the bare prefix are not hits
  binary  a binary file added or modified between the merge base of <ref> and the working tree
          (git diff --numstat shows `-  -`; deletions are not hits), or an untracked binary file
  leak:<pattern>  a hit of leak_check.py --repo DIR (github-token, private-key, assigned-secret)
  large   a text file over 2 MB, which leak_check.py does not scan (its `large-file` hit)
A hit is `<kind> <path>[:<line>] <hash>`: <hash> is the first 12 hex of the sha256 of the line without
its line end (binary, large: of the whole file). Never the matched text. Names are escaped as
leak_check.py prints them (\\xNN for control characters, spaces and backslashes).
Known hits sit in the baseline (default <repo>/docs/agents/tools/hygiene-baseline.txt), one per
line, `<hit> — <reason>`, so an entry is pinned to the content of its line: a changed value, a
second pattern on the line, or a moved line is a new hit. An entry without a reason or hash is a
usage error. Output: one line per hit (`new ...` or `known ...`), `stale baseline entry: ...` for
entries that match no hit, last line `hygiene: ok` or `hygiene: <n> new[, <m> stale]`. Exit 1 on a
new hit or a stale entry; 2 on a usage error, a leak_check.py run that did not end with its summary
line or whose count differs from its HIT lines, or a base git cannot resolve or that has no merge
base with HEAD (a shallow CI checkout may lack the ref or its history: C1, C8 in the batch-2
ci-lines.md, unverified). --candidates prints only the new hits, in baseline form without the
reason, and exits 0 (the improver adds the reasons after the user approves); with
--baseline /dev/null it lists every hit, which is how the baseline is regenerated.
"""
import argparse
import hashlib
import os
import re
import subprocess
import sys

KIND = r"(?:home|binary|large|leak:[a-z0-9-]+)"
HIT = re.compile(r"^HIT (.+):(\d+) ([a-z0-9-]+) ([0-9a-f]{12})$")
SUMMARY = re.compile(r"^(ok|FAIL): .*: (\d+) hit\(s\)$")
HOME = re.compile(r"/Users/[A-Za-z0-9._-]+|/home/(?!runner/)[A-Za-z0-9._-]+/")
MAX_BYTES = 2_000_000


def git(repo, *args, check=True):
    r = subprocess.run(["git", "-C", repo, *args], capture_output=True)
    if check and r.returncode:
        raise RuntimeError(r.stderr.decode(errors="replace").strip())
    return r


def esc(name):
    """The same escaping as leak_check.py: one printable token per name."""
    return "".join(c if c.isprintable() and c not in " \\" else
                   (f"\\x{ord(c):02x}" if ord(c) < 256 else f"\\u{ord(c):04x}") for c in name)


def pin(data):
    return hashlib.sha256(data).hexdigest()[:12]


def file_pin(path):
    if not os.path.isfile(path):
        return "0" * 12  # committed, then deleted in the working tree
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()[:12]


def names(out):
    return [f for f in out.decode("utf-8", "surrogateescape").split("\0") if f]


def files(repo):
    out = git(repo, "ls-files", "-z", "-co", "--exclude-standard").stdout
    return names(out)


def untracked(repo):
    return set(names(git(repo, "ls-files", "-z", "-o", "--exclude-standard").stdout))


def is_binary(path):
    with open(path, "rb") as fh:
        return b"\0" in fh.read(8000)


def home_hits(repo):
    hits = []
    for rel in files(repo):
        path = os.path.join(repo, rel)
        if os.path.islink(path) or not os.path.isfile(path) or os.path.getsize(path) > MAX_BYTES or is_binary(path):
            continue
        with open(path, "rb") as fh:
            for n, line in enumerate(fh, 1):
                if HOME.search(line.decode("utf-8", "replace")):
                    h = pin(line.rstrip(b"\r\n"))
                    hits.append(f"home {esc(rel)}:{n} {h}")
    return hits


def binary_hits(repo, mb):
    hits = set()
    for line in names(git(repo, "diff", "--numstat", "--no-renames", "--diff-filter=AM", "-z", mb).stdout):
        parts = line.split("\t")
        if len(parts) == 3 and parts[0] == "-" and parts[1] == "-" and parts[2]:
            hits.add(f"binary {esc(parts[2])} {file_pin(os.path.join(repo, parts[2]))}")
    for rel in untracked(repo):
        path = os.path.join(repo, rel)
        if os.path.isfile(path) and not os.path.islink(path) and is_binary(path):
            hits.add(f"binary {esc(rel)} {file_pin(path)}")
    return sorted(hits)


def leak_hits(repo):
    """leak_check.py's HIT lines as hits. Its run counts only if it ends with its summary line, the
    count there equals the HIT lines, and the exit code agrees; anything else is a partial scan."""
    tool = os.path.join(os.path.dirname(os.path.abspath(__file__)), "leak_check.py")
    r = subprocess.run([sys.executable, "-I", tool, "--repo", repo], capture_output=True, text=True)
    lines = r.stdout.splitlines()
    prefix = repo + "/"
    hits, bad = [], []
    for line in lines[:-1]:
        m = HIT.match(line)
        if not (m and m.group(1).startswith(prefix)):
            bad.append(line)
            continue
        rel, n, name, h = m.group(1)[len(prefix):], m.group(2), m.group(3), m.group(4)
        hits.append(f"large {rel} {h}" if name == "large-file" else f"leak:{name} {rel}:{n} {h}")
    m = SUMMARY.match(lines[-1]) if lines else None
    if bad or not m or int(m.group(2)) != len(hits) or r.returncode != (1 if hits else 0):
        why = r.stderr.strip() or (f"{len(bad)} unparsed line(s)" if bad else "no summary line or a wrong count")
        raise RuntimeError(f"leak_check.py failed (exit {r.returncode}, {len(hits)} HIT line(s)): {why[-300:]}")
    return hits


def baseline(path):
    known = {}
    if not os.path.isfile(path):
        return known
    for n, raw in enumerate(open(path, encoding="utf-8"), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        m = re.match(rf"^({KIND})\s+(\S+)\s+([0-9a-f]{{12}})\s+—\s+(\S.*)$", line)
        if not m:
            raise ValueError(f"{path}:{n}: no reason or no hash, or not `<kind> <path>[:<line>] <hash> — <reason>`")
        known[f"{m.group(1)} {m.group(2)} {m.group(3)}"] = m.group(4)
    return known


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--base", required=True)
    p.add_argument("--repo", default=".")
    p.add_argument("--baseline")
    p.add_argument("--candidates", action="store_true")
    a = p.parse_args(argv)
    repo = a.repo
    if git(repo, "rev-parse", "--verify", "-q", a.base + "^{commit}", check=False).returncode:
        print(f"hygiene: base '{a.base}' not found in '{repo}'. A shallow checkout may lack it: in CI, check "
              f"out with fetch-depth: 0 (or fetch the base branch), or pass --base <ref>.", file=sys.stderr)
        return 2
    try:
        known = baseline(a.baseline or os.path.join(repo, "docs", "agents", "tools", "hygiene-baseline.txt"))
    except ValueError as e:
        print(f"hygiene: {e}", file=sys.stderr)
        return 2
    r = git(repo, "merge-base", a.base, "HEAD", check=False)
    if r.returncode:
        print(f"hygiene: no merge base of '{a.base}' and HEAD in '{repo}'. A shallow checkout may lack the "
              f"history: in CI, check out with fetch-depth: 0.", file=sys.stderr)
        return 2
    mb = r.stdout.decode().strip()
    try:
        hits = home_hits(repo) + binary_hits(repo, mb) + leak_hits(repo)
    except RuntimeError as e:
        print(f"hygiene: {e}", file=sys.stderr)
        return 2
    new = [h for h in hits if h not in known]
    if a.candidates:
        for h in new:
            print(h)
        return 0
    for h in hits:
        print(("new " if h in new else "known ") + h)
    stale = sorted(set(known) - set(hits))
    for k in stale:
        print(f"stale baseline entry: {k}")
    parts = ([f"{len(new)} new"] if new else []) + ([f"{len(stale)} stale"] if stale else [])
    print("hygiene: " + (", ".join(parts) or "ok"))
    return 1 if new or stale else 0


if __name__ == "__main__":
    sys.exit(main())
