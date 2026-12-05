import sys, fnmatch
# P3 (T39 d). SET ME: argv[1] = path of the saved `rg --type-list` output.
# Sample names are built in memory only and never written to disk.
if len(sys.argv) != 2:
    raise SystemExit("usage: p3.py <typelist file>")
a = "".join(["e", "n", "v"])
b = ".".join(["", "dev", "vars"])
bases = ["." + a, b]
sufs = ["", ".local", ".production", ".staging", ".preview", ".development", ".test"]
S = [x + s for x in bases for s in sufs]
lines = open(sys.argv[1]).read().splitlines()
hits = 0
for line in lines:
    name, _, globs = line.partition(": ")
    gs = [g.strip() for g in globs.split(",")]
    m = sorted({s for g in gs for s in S if fnmatch.fnmatchcase(s, g)})
    if m:
        hits += 1
        print("MATCH", line, "-> %d sample(s)" % len(m))
for line in lines:
    name, _, globs = line.partition(": ")
    if a in name or "vars" in name:
        print("NAME-HAS-TOKEN", line)
print("types:", len(lines), "matching lines:", hits)
print("near miss (glob '*.vars-x' must match none):", [s for s in S if fnmatch.fnmatchcase(s, "*.vars-x")])
