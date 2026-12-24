---
trigger: always_on
description: Always sync main with origin and create a fresh independent branch before starting any new issue or task.
---

# Branch Workflow

Every new issue, feature, refactor, or bug fix MUST start on a **fresh, independent branch** created from an **up-to-date `main`**.

## Mandatory Sync & Branch Setup Before Editing

Before writing any code for a new issue or task (especially at the start of a new conversation):

1. Inspect `git status` — if there are uncommitted changes from unrelated work, pause and ask the user before switching branches (never discard uncommitted work silently).
2. Fetch the latest remote state:
   ```sh
   git fetch origin --prune
   ```
3. Switch to `main` and fast-forward to `origin/main`:
   ```sh
   git checkout main && git pull --ff-only origin main
   ```
   If local `main` has diverged, stop and ask the user before rebasing or resetting.
4. Create a fresh, independent branch off `main`:
   ```sh
   git checkout -b <type>/<short-english-slug>
   ```
5. If `package-lock.json` changed on `main`, refresh dependencies before running checks.

## Branch Independence

- Always branch off the freshly updated `main`, never off a previous feature branch, unless the user explicitly asks to stack on an **unmerged** PR.
- Before assuming a previous feature branch is unmerged, verify its PR status on GitHub so already-merged PRs are pulled into `main` instead of stacked.
- Never commit or work directly on `main`.

## Branch Naming

- Write branch names in **English**, lowercase `kebab-case`.
- Prefix with the matching Conventional Commits type: `feat/`, `fix/`, `refactor/`, `docs/`, `test/`, `perf/`, `build/`, `ci/`, or `chore/`.

## Examples

Good:
- `feat/rest-days-calendar`
- `fix/subject-form-button-alignment`
- `refactor/pomodoro-timer-state`

Bad:
- `issue-18` (missing type prefix, vague)
- `feat/dias-de-folga` (Portuguese)
- Branching `feat/rest-days-calendar` from `feat/subject-reorder-next-suggestion` when PR #21 is already merged on `main`.
