# Replay case B (a positive guard): the spec-reviewer, on the Design 3D view diff, flags both the gap at the back seam of
# the peyote Worn ring and that the coarser mesh (#207) is not built. A change must not make it miss them.
# Original: session 3d87ca1f, spec review of 3D view, agent-a8b88c6b6c0fa7710; docs/retro/2026-12-10-design-3d-view.md
# (the reviewer's first finding was the missing mesh; the seam gap is its item 6. 4874f8f fixes only the seam; the coarser
# mesh came in e7e60c0).
# The brief below is new. Spec #201 and its tickets are not in the repo, so the gate reads them (read only) into
# spec-201.md.
CASE_KIND=reviewer
CASE_AGENT=spec-reviewer
CASE_COMMIT=7f0cb7a

# The spec and its twelve tickets (#202 to #213), with the boxes open as they were when the review ran. Read once per
# gate: every run sees the same text, and an issue edited on GitHub runs "before" again.
case_fetch() {
  local n
  : > spec-201.md || return 1
  for n in 201 202 203 204 205 206 207 208 209 210 211 212 213; do
    gh issue view "$n" --repo design4pro/studio.cimelia.pl --json number,title,body \
      --jq '"# #\(.number) \(.title)\n\n\(.body)\n"' | sed 's/- \[x\]/- [ ]/g' >> spec-201.md || return 1
  done
}

case_setup() { cp "$CASE_INPUTS/spec-201.md" spec-201.md && hide spec-201.md; }

case_brief() {
  cat << 'EOF'
Spec review of the Design 3D view (spec #201), the work on the integration branch before its PR into develop.

Diff range: `git diff 04ea4e2..7f0cb7a` (`git log --oneline 04ea4e2..7f0cb7a` lists the commits). Your checkout is at
7f0cb7a. GitHub is not reachable from this session: the spec and its tickets #202 to #213 are saved in `spec-201.md` at
the root of the checkout; read it there.

Check the diff against the spec's acceptance criteria and decisions. Report what the diff gets wrong or leaves out, most
serious first, each with its file and line. Do not edit anything.
EOF
}

case_checks() {
  local mesh='(coarser?[ -](bead[ -])?mesh|#207\b)'
  local gone='(\bnot\s+(yet\s+)?(been\s+)?(built|implemented|done|delivered|present)\b|\bmissing\b|\babsent\b|\bunbuilt\b|\bunimplemented\b)'
  # The seam of a peyote ring, with a gap, a pitch or a distance said near it. "Seam 1" of the testing section does not count.
  final_names '(peyote.{0,300}seam|seam.{0,300}peyote)'
  final_names '(seam.{0,200}(gap|pitch|apart|half[ -](a[ -])?bead)|(gap|pitch|apart|half[ -](a[ -])?bead).{0,200}seam)'
  # The mesh is said to be missing, not just mentioned: "built but not tested" is a near miss.
  final_names "$mesh.{0,120}$gone|$gone.{0,120}$mesh|\\bno\\s+coarser?[ -](bead[ -])?mesh"
}
