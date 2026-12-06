# Triage Labels

The skills speak in terms of five canonical triage roles (the state roles) and two category roles. This file maps those roles to the label strings used in `design4pro/studio.cimelia.pl`. The repo already has `status: ...`, `type: ...` and `priority: ...` labels; roles use an existing label where one fits, and a new label where none does.

| Role in mattpocock/skills | Label in our tracker | New? | Meaning |
| --- | --- | --- | --- |
| `needs-triage` | `status: pending` | no | Maintainer needs to evaluate this issue |
| `needs-info` | `status: on hold` | no | Waiting on reporter for more information (the label's own description says so) |
| `ready-for-agent` | `ready-for-agent` | yes | Fully specified, ready for an AFK agent |
| `ready-for-human` | `ready-for-human` | yes | Requires human implementation |
| `wontfix` | `status: abandoned` | no | Will not be actioned |
| `bug` (category) | `type: bug` | no | Something is broken |
| `enhancement` (category) | `type: enhancement` | no | New feature or improvement |

Why two new state labels: no existing label says who picks the ticket up. `status: available` could mean either an agent or the user, and triage must tell them apart.

Wayfinding uses its own labels, never a triage label (they are decisions, not implementation work):

| Role | Label | New? |
| --- | --- | --- |
| Map issue | `wayfinder:map` | yes |
| Research ticket | `wayfinder:research` | yes |
| Prototype ticket | `wayfinder:prototype` | yes |
| Grilling ticket | `wayfinder:grilling` | yes |
| Task ticket | `wayfinder:task` | yes |

The other existing labels (`priority: ...`, `status: accepted`, `status: blocked`, `status: completed`, `status: in progress`, `status: review needed`, the remaining `type: ...`) are not triage roles. Skills leave them alone, except that blocking uses GitHub's native dependencies, not `status: blocked`.

## Labels to create

Seven labels do not exist yet: `ready-for-agent`, `ready-for-human`, `wayfinder:map`, `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`, `wayfinder:task`. `docs/agents/labels-to-create.sh` has one `gh label create` line for each. It is a remote write: it runs only on the user's yes.

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the label string from the tables above.
