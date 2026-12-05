#!/bin/bash
# P2 (T39 a-c) for docs/plans/guard-secret-paths.md. Decoys named zz-* only.
# SET ME: SCR = scratch folder (../../cimelia-scratch/guard-probes from the checkout), absolute path.
: "${SCR:?set SCR}"
rm -rf "$SCR"; mkdir -p "$SCR" && cd "$SCR" || exit 1
git init -q .
echo zz-ignored.txt > .gitignore
for f in .zz-hidden.txt zz-ignored.txt zz-plain.txt zz-deny.txt; do echo ZZMARK > $f; done
mkdir -p sub/nest aa .claude
echo ZZMARK > sub/zz-deep.txt; echo ZZMARK > sub/nest/zz-nest.txt; echo ZZMARK > aa/bb.txt
echo '{"permissions":{"deny":["Read(**/zz-deny.txt)"]}}' > .claude/settings.json
run(){ echo; echo "\$ rg $*"; rg "$@" 2>&1 | sort; }
echo "== rg version"; rg --version
echo "== help --glob"
rg --help | awk '/^ *-g, --glob/{p=1;print;next} p&&/^ *-[a-zA-Z.],|^ *--[a-z]/{p=0} p'
echo "== help --hidden"
rg --help | awk '/^ *-\., --hidden/{p=1;print;next} p&&/^ *-[a-zA-Z.],|^ *--[a-z]/{p=0} p'
echo "== help --iglob"
rg --help | awk '/^ *--iglob/{p=1;print;next} p&&/^ *-[a-zA-Z.],|^ *--[a-z]/{p=0} p'
echo "== P2 baseline"
run --files
run --files --hidden
echo "== T39 b/c"
run --files -g '*'
run --files -g '*' -g '!zz-plain.txt'
run --files -g '!zz-plain.txt' -g '*'
run --files -g 'zz-ignored.txt'
echo "== T39 a"
run --files -g 'zz-deep.txt'
run --files -g 'sub/*'
run --files -g 'sub/*.txt'
run --files -g '/aa*bb.txt'
run --files -g 'aa*bb.txt'
run --files -g 'a*/bb.txt'
run --files -g '*bb.txt'
run --files -g '*/bb.txt'
run --files -g 'sub/**'
run --files -g 'sub/'
run --files -g '**/zz-nest.txt'
run --files --hidden -g '.zz-*'
run --files -g '*.{txt,md}'
run --files -g '*' -g '!*.txt'
rg --type-list > "$SCR/typelist.txt"
echo "typelist saved: $(wc -l < "$SCR/typelist.txt") lines"
