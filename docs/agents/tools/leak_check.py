#!/usr/bin/env python3
"""Show that nothing secret leaked, without naming or opening secrets files.

  --repo DIR   scan every file git would commit in DIR (tracked, plus untracked
               files that .gitignore does not cover). Git-ignored files are
               never opened.
  --gone DIR   pass only if DIR no longer exists (a deleted scratch folder).
  --self-test  check the script on a temporary repo.
Prints `HIT <file>:<line> <pattern> <hash>` per hit, never the matched text, then
`ok|FAIL: <dir>: <n> hit(s)` as the last line (hygiene.py requires it). <hash> is the first 12 hex
of the sha256 of the line without its line end (of the whole file for `large-file`); hygiene.py pins
its baseline entries to it. Control characters, spaces and backslashes in names are printed as
\\xNN, so a HIT is always one line. A text file over 2 MB is not scanned: it is a `large-file` hit
at line 0. There is no skip list: known hits sit in hygiene-baseline.txt, pinned to their content.
Exit 1 on any hit.
"""
import argparse
import hashlib
import os
import re
import subprocess
import sys
import tempfile

PATTERNS = {
    "github-token": re.compile(rb"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})"),
    "private-key": re.compile(rb"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    # Any case, and a quoted key as in JSON ("NAME": "value").
    "assigned-secret": re.compile(
        rb"(?i)\b[A-Z0-9_]*(?:SECRET|TOKEN|API_KEY|PASSWORD)[A-Z0-9_]*[\"']?\s*[:=]\s*['\"]?[A-Za-z0-9_\-+/=]{24,}"),
}
MAX_BYTES = 2_000_000


def esc(name):
    """One printable token: control characters, spaces, backslashes and other unprintables as \\xNN."""
    return "".join(c if c.isprintable() and c not in " \\" else
                   (f"\\x{ord(c):02x}" if ord(c) < 256 else f"\\u{ord(c):04x}") for c in name)


def sha12(data):
    return hashlib.sha256(data).hexdigest()[:12]


def is_binary(path):
    with open(path, "rb") as fh:
        return b"\0" in fh.read(8000)


def files(repo):
    out = subprocess.run(["git", "-C", repo, "ls-files", "-z", "-co", "--exclude-standard"],
                         check=True, capture_output=True).stdout
    return [f for f in out.decode("utf-8", "surrogateescape").split("\0") if f]


def scan(repo):
    hits = 0
    for rel in files(repo):
        path = os.path.join(repo, rel)
        if os.path.islink(path) or not os.path.isfile(path):
            continue
        if os.path.getsize(path) > MAX_BYTES:
            if not is_binary(path):  # binaries in the diff are hygiene.py's `binary` kind
                h = hashlib.sha256()
                with open(path, "rb") as fh:
                    for chunk in iter(lambda: fh.read(1 << 20), b""):
                        h.update(chunk)
                print(f"HIT {repo}/{esc(rel)}:0 large-file {h.hexdigest()[:12]}")
                hits += 1
            continue
        with open(path, "rb") as fh:
            for n, line in enumerate(fh, 1):
                for name, rx in PATTERNS.items():
                    if rx.search(line):
                        pin = sha12(line.rstrip(b"\r\n"))
                        print(f"HIT {repo}/{esc(rel)}:{n} {name} {pin}")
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
        put("a\nb.json", '{"db_password": "' + "p" * 30 + '"}\n')
        assert scan(t) == 2, "a lowercase JSON key in an odd file name was not reported"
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
