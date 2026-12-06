#!/usr/bin/env bash
# Labels that docs/agents/triage-labels.md maps but the repo does not have yet.
# DO NOT RUN without the user's yes: each line is a remote write to GitHub.
# Check first: gh label list --repo design4pro/studio.cimelia.pl --limit 100
set -euo pipefail

gh label create "ready-for-agent" --repo design4pro/studio.cimelia.pl --color "0e8a16" --description "Fully specified, ready for an AFK agent"
gh label create "ready-for-human" --repo design4pro/studio.cimelia.pl --color "5319e7" --description "Needs human implementation"
gh label create "wayfinder:map" --repo design4pro/studio.cimelia.pl --color "0052cc" --description "Wayfinder map: destination, decisions so far, fog"
gh label create "wayfinder:research" --repo design4pro/studio.cimelia.pl --color "c5def5" --description "Wayfinder ticket: research question"
gh label create "wayfinder:prototype" --repo design4pro/studio.cimelia.pl --color "c5def5" --description "Wayfinder ticket: throwaway prototype"
gh label create "wayfinder:grilling" --repo design4pro/studio.cimelia.pl --color "c5def5" --description "Wayfinder ticket: decision to grill out with the user"
gh label create "wayfinder:task" --repo design4pro/studio.cimelia.pl --color "c5def5" --description "Wayfinder ticket: small concrete task"
