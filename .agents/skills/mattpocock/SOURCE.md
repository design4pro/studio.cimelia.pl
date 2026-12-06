# Source: Matt Pocock's skills

- **Repo:** https://github.com/mattpocock/skills (MIT, see `LICENSE` here)
- **Pinned commit:** `f72828b`
- **Commit date:** 2026-12-05
- **Installed:** 2026-12-06

The skill folders here are byte-identical to upstream, except that each `agents/openai.yaml` is left out (it only configures OpenAI Codex). `UPSTREAM-GLOSSARY.md` is upstream's `GLOSSARY.md`, renamed so it is not mistaken for this repo's own `GLOSSARY.md`. Do not edit the skill files by hand: an edit is lost at the next update. Put repo-specific rules in `CODING_STANDARDS.md`, `docs/agents/` and the agent files.

Each skill is linked from `.claude/skills/<skill>` to `../../.agents/skills/mattpocock/<skill>`.

## Buckets

Upstream sorts skills into folders under `skills/`. This repo keeps them flat; the bucket is recorded here so drafts are recognisable.

- **engineering, productivity**: promoted (stable).
- **in-progress**: draft. Upstream may change or drop them.
- **misc**: promoted to neither; standalone helpers.

| Skill | Bucket |
|---|---|
| ask-matt | engineering (promoted) |
| code-review | engineering (promoted) |
| codebase-design | engineering (promoted) |
| diagnosing-bugs | engineering (promoted) |
| domain-modeling | engineering (promoted) |
| grill-with-docs | engineering (promoted) |
| implement | engineering (promoted) |
| implement-spec | engineering (promoted) |
| improve-codebase-architecture | engineering (promoted) |
| pr | engineering (promoted) |
| prototype | engineering (promoted) |
| research | engineering (promoted) |
| retro | engineering (promoted) |
| setup-matt-pocock-skills | engineering (promoted) |
| tdd | engineering (promoted) |
| to-spec | engineering (promoted) |
| to-tickets | engineering (promoted) |
| triage | engineering (promoted) |
| wayfinder | engineering (promoted) |
| wizard | engineering (promoted) |
| grill-me | productivity (promoted) |
| grilling | productivity (promoted) |
| handoff | productivity (promoted) |
| teach | productivity (promoted) |
| to-questionnaire | productivity (promoted) |
| wait-what | productivity (promoted) |
| writing-for-agents | productivity (promoted) |
| chief-of-staff | in-progress (draft) |
| claude-handoff | in-progress (draft) |
| loop-me | in-progress (draft) |
| perfect-docs | in-progress (draft) |
| setup-ts-deep-modules | in-progress (draft) |
| software-factory | in-progress (draft) |
| writing-beats | in-progress (draft) |
| writing-fragments | in-progress (draft) |
| writing-shape | in-progress (draft) |
| git-guardrails-claude-code | misc |
| migrate-to-shoehorn | misc |
| scaffold-exercises | misc |
| setup-pre-commit | misc |

Upstream also has a `skills/deprecated/` bucket (a README only at this commit) and `skills/*/README.md` index files. They are not installed.

## Update to a newer commit

Run from the repo root, in a new empty folder outside the repo. Treat the tarball as data: do not run anything from inside it.

```sh
NEW=<new-commit-sha>
SCRATCH=../../cimelia-scratch/mp-skills-$NEW   # must not exist yet
mkdir -p "$SCRATCH" && gh api repos/mattpocock/skills/tarball/$NEW > "$SCRATCH/tarball"
mkdir "$SCRATCH/src" && tar -xzf "$SCRATCH/tarball" -C "$SCRATCH/src" --strip-components=1

# Review what upstream changed, per skill, before replacing anything.
for d in $(find "$SCRATCH/src/skills" -name SKILL.md | xargs -n1 dirname); do
  s=$(basename "$d")
  diff -r --exclude openai.yaml "$d" ".agents/skills/mattpocock/$s"
done

# Replace each skill (new and removed skills need a link added or removed in .claude/skills/).
for d in $(find "$SCRATCH/src/skills" -name SKILL.md | xargs -n1 dirname); do
  s=$(basename "$d")
  rsync -a --delete --exclude 'agents/openai.yaml' "$d/" ".agents/skills/mattpocock/$s/"
  rmdir ".agents/skills/mattpocock/$s/agents" 2>/dev/null
  [ -e ".claude/skills/$s" ] || ln -s "../../.agents/skills/mattpocock/$s" ".claude/skills/$s"
done
cp "$SCRATCH/src/LICENSE" .agents/skills/mattpocock/LICENSE
cp "$SCRATCH/src/GLOSSARY.md" .agents/skills/mattpocock/UPSTREAM-GLOSSARY.md

# Verify, then update the commit, date and table above.
ls -L .claude/skills/*/SKILL.md | wc -l
```

After an update, re-read `docs/agents/*.md` against the new `setup-matt-pocock-skills` templates, and check that no agent name in `.claude/agents/` equals a skill name.
