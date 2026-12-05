# Clean plan

Status: rev 1 (2026-01-01). Draft, step 1 next.

## 1. Goal
A user can do the thing.

## 2. Scope
- In: the thing.
- Out (non-goals): the other thing.

## 3. Design
A small module.

### 3.1 Who writes where
| Step | Writer | Tree | Path | Reaches the repo by |
|---|---|---|---|---|
| 4.1 | implementer | worktree `.worktrees/x` | `app/server/x.ts` | commit on the task branch |
| 4.2 | tester | worktree `.worktrees/x` | `test/x.test.ts` | commit on the task branch |

## 4. Steps
1. implementer: write `app/server/x.ts` in the worktree (T2).
2. tester: write `test/x.test.ts`.

## 5. Acceptance criteria
- AC-1 (step 1): the thing works.
- AC-2 (step 2): the thing is tested.

## 6. Tests
- `test/x.test.ts`: the thing.

## 7. Risks and assumptions
- The runtime does X: `unverified`, T1.

## 8. Open questions and decisions
None.

## Revision notes
- rev 1: first draft.
