# Probes P2, P3 for docs/plans/guard-secret-paths.md (step 1, T39)

Date 2026-12-05. System rg only; no Claude session. Scratch folder `../../cimelia-scratch/guard-probes/` (from the checkout), deleted at the end. Scripts: `e2e/guard-secret-paths.p2.sh`, `e2e/guard-secret-paths.p3.py` (p3 not yet run through `test/e2e-probe-guards.test.ts`: not run, those guards are for browser probes; no result claimed).

**No secrets-shaped decoy was created, on disk or in any command.** The first attempt (a script that built such names by concatenation) was blocked by `guard-secrets.py`, and the coordinator ruled that no file of that shape is made. So P2 uses the `zz-*` decoys only, and P3 matches the saved `rg --type-list` against sample names built in memory inside `p3.py` (never written out). This also means: nothing here ran rg itself against a real secrets-shaped file name.

## rg version
`ripgrep 15.2.0` (+pcre2, simd NEON), `/opt/homebrew/bin/rg`. The rg bundled with Claude Code was not seen (P1 not part of this brief).

## `--glob` help (verbatim, `rg --help`)
```
    -g GLOB, --glob=GLOB
        Include or exclude files and directories for searching that match the
        given glob. This always overrides any other ignore logic. Multiple glob
        flags may be used. Globbing rules match .gitignore globs. Precede a
        glob with a ! to exclude it. If multiple globs match a file or
        directory, the glob given later in the command line takes precedence.

        As an extension, globs support specifying alternatives: "-g'"ab{c,d}*'
        is equivalent to "-g""abc""-g"abd. Empty alternatives like "-g'"ab{,c}'
        are not currently supported. ...

        When this flag is set, every file and directory is applied to it to
        test for a match. For example, if you only want to search in a
        particular directory foo, then "-g"foo is incorrect because foo/bar
        does not match the glob foo. Instead, you should use "-g'"foo/**'.
```
(the `...` skips only the sentence about gitignore files; the rest is as printed)

## `--hidden` help (verbatim)
```
    -., --hidden
        Search hidden files and directories. By default, hidden files and
        directories are skipped. Note that if a hidden file or a directory is
        whitelisted in an ignore file, then it will be searched even if this
        flag isn't provided. Similarly if a hidden file or directory is given
        explicitly as an argument to ripgrep.

        A file or directory is considered hidden if its base name starts with a
        dot character (.). On operating systems which support a "hidden" file
        attribute, like Windows, files with this attribute are also considered
        hidden.

        Note that -./--hidden will include files and folders like .git
        regardless of --no-ignore-vcs. To exclude such paths when using
        -./--hidden, you must explicitly ignore them using another flag or
        ignore file.

        This flag can be disabled with --no-hidden.
```
`--iglob` text says the same precedence sentence ("the glob given later in the command line takes precedence").

## `--type` help note
"Note that this flag has lower precedence than both the -g/--glob flag and any rules found in ignore files."

## P2 runs (decoy folder; files `.zz-hidden.txt`, `zz-ignored.txt` (gitignored), `zz-plain.txt`, `zz-deny.txt`, `sub/zz-deep.txt`, `sub/nest/zz-nest.txt`, `aa/bb.txt`, `.zz`, `.zz.local`; sorted output, `.git/*` omitted below)

| Command | Result |
|---|---|
| `rg --files` | aa/bb.txt, sub/nest/zz-nest.txt, sub/zz-deep.txt, zz-deny.txt, zz-plain.txt (no hidden, no ignored) |
| `rg --files --hidden` | adds `.claude/settings.json`, `.git/*`, `.gitignore`, `.zz-hidden.txt`; still no `zz-ignored.txt` |
| `rg --files -g '*'` | everything: hidden files, `.git/*`, and `zz-ignored.txt` (no `--hidden` given) |
| `rg --files -g '*' -g '!zz-plain.txt'` | as above minus `zz-plain.txt` |
| `rg --files -g '!zz-plain.txt' -g '*'` | `zz-plain.txt` is back (later glob wins) |
| `rg --files -g 'zz-ignored.txt'` | `zz-ignored.txt` |
| `rg --files -g 'zz-deep.txt'` | `sub/zz-deep.txt` (no `/`: base name in any folder) |
| `rg --files -g 'sub/*'` | `sub/zz-deep.txt` only (not `sub/nest/zz-nest.txt`) |
| `rg --files -g 'sub/**'` | both files under `sub/` |
| `rg --files -g '/aa*bb.txt'` | nothing (`*` does not match `/`) |
| `rg --files -g 'aa*bb.txt'` | nothing (no `/`: matched on base name `bb.txt`) |
| `rg --files -g 'a*/bb.txt'`, `-g '*/bb.txt'`, `-g '*bb.txt'` | `aa/bb.txt` |
| `rg --files -g 'sub/'` | nothing (directory-only pattern, no files) |
| `rg --files -g '**/zz-nest.txt'` | `sub/nest/zz-nest.txt` |
| `rg --files --hidden -g '.zz-*'` | `.zz-hidden.txt` |
| `rg --files -g '*.{txt,md}'` | all `.txt` files incl. `.zz-hidden.txt` and `zz-ignored.txt` (hidden and ignored reached, no `--hidden`) |
| `rg --files -g '*' -g '!*.txt'` | non-`.txt` files only (`.git/*`, `.gitignore`, `.claude/settings.json`) |
| `rg --files -g '*.zz'` (decoy `.zz` exists) | `.zz` (`*` matches the empty string, so `*.X` matches `.X`) |

## P3: types
`rg --type-list` has 224 lines. `p3.py` matched every type's globs (`fnmatch`, case-sensitive) against 14 sample names (`.` + 3-letter token, and the dotted `dev`/`vars` name, each with suffixes "", `.local`, `.production`, `.staging`, `.preview`, `.development`, `.test`; built in memory).

Result: **1 line matches, type `sh`**. Its glob list contains two entries that match the base sample name of the first family (one with a `*.` prefix, one exact; the line is not quoted verbatim because the glob tokens are the secrets shape): `sh: *.bash, *.bashrc, *.csh, *.cshrc, <glob>, *.ksh, ..., .bashrc, .cshrc, <glob>, .kshrc, ...` where `<glob>` is `*.` + token and `.` + token. Only the base name matches; none of the suffixed samples (`.local`, `.production`, ...) and nothing for the dotted `dev`/`vars` family. No type name contains the 3-letter token or `vars` (checked: no output). Near miss: glob `*.vars-x` matches no sample. The `sh` type name has neither `env` nor `vars`, so the plan's `type` rule (`^[a-z0-9]+$`, no `env`/`vars`) lets `-t sh` through. The `*.X` form matching `.X` was confirmed on rg with the decoy `.zz` (above); `-t sh` itself was not run on a real file of that shape (not created).

## Verdicts, T39
- (a) **holds** for rg 15.2.0. `*` does not match `/` (`/aa*bb.txt` finds nothing; `sub/*` stops at one level); a glob with no `/` matches the base name in any folder; `*` matches empty (`*.zz` finds `.zz`). Evidence: P2 table. (Clause "`*` does not match `/`" and "no `/` matches name in any folder" both shown.) Not seen for the rg bundled in Claude Code.
- (b) **holds** for the rg CLI. A positive `-g` reaches the gitignored `zz-ignored.txt`; and more: with `-g '*'` or `-g '*.{txt,md}'` hidden files (`.zz-hidden.txt`, `.git/*`) are also reached without `--hidden`. So the hook cannot assume "no `--hidden`" protects hidden files, a glob alone reaches them.
- (c) **holds**. `-g '*' -g '!zz-plain.txt'` excludes the file; the reverse order includes it. Matches the help text.
- (d) **refuted**: type `sh` matches the base sample name of one family through its glob list, and its name passes the plan's `type` rule. Not a hole for suffixed or dotted-`vars` names (no type matches them). Basis: `rg --type-list` + in-memory `fnmatch`; `-t sh` not run on a real decoy of that shape.

## Cleanup
See the bottom of the run output returned to the coordinator (scratch folder and helper folder deleted; `ls` shown).
