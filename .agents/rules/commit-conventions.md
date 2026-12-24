---
trigger: always_on
description: Enforce English Conventional Commits v1.0.0 for all git commits in this repository.
---

# Commit Conventions

All git commits in this repository MUST be written in **English** and follow the [Conventional Commits v1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) specification.

## Language

- Write every commit subject, body, and footer in **English**.
- Never write commit messages in Portuguese, even when the conversation or user-facing UI text is in Brazilian Portuguese (`pt-BR`).

## Format

```text
<type>[optional (<scope>)][optional !]: <description>

[optional body]

[optional footer(s)]
```

### Allowed Types

- `feat`: A new feature visible to users or exposing new capability.
- `fix`: A bug fix.
- `docs`: Documentation-only changes.
- `style`: Formatting, whitespace, or lint-only changes with no behavioral impact.
- `refactor`: Code restructuring that neither fixes a bug nor adds a feature.
- `perf`: Performance improvements.
- `test`: Adding or updating tests.
- `build`: Changes affecting the build system, bundling, or external dependencies (Cargo, Tauri, packaging).
- `ci`: Changes to CI/CD workflows and automation (e.g., `.github/workflows/`).
- `chore`: Routine maintenance tasks that do not modify app source or test files.
- `revert`: Reverts a previous commit.

### Scope Guidelines

- Optional, lowercase, concise noun identifying the affected area (e.g., `pomodoro`, `cycle`, `storage`, `ui`, `tauri`, `ci`, `packaging`, `docs`).

### Subject Line Rules

- Use **imperative, present tense** (`add`, `fix`, `update`, `remove` — not `added`, `fixes`, or `updating`).
- Start the description with a **lowercase** letter.
- Do **not** end the subject line with a period (`.`).
- Keep the full header within **72 characters** (prefer 50 or fewer when practical).

### Body and Footers

- Separate the body from the header with a blank line; wrap lines at 72 characters.
- Explain **what** changed and **why**, rather than restating the diff.
- Mark breaking changes with `!` right before `:` (e.g., `feat(storage)!: migrate cycle schema to v2`) and/or a `BREAKING CHANGE: <explanation>` footer.
- Reference related issues in footers when applicable (e.g., `Closes #12`).

### Atomicity

- Keep each commit focused on a single logical change; avoid bundling unrelated edits together.

## Examples

Good:
- `feat(pomodoro): add native desktop alarm sound`
- `fix(ci): install missing tauri-cli dependencies on Ubuntu 24.04`
- `refactor(storage): extract study cycle persistence helpers`
- `docs: update README with desktop build instructions`

Bad:
- `fix: corrige alarme do Pomodoro` (Portuguese)
- `feat: Added new button.` (past tense, capitalized, trailing period)
- `updates` (missing type, vague description)
