---
trigger: always_on
description: Enforce strict TypeScript, Biome linting/formatting, layered architecture, and TDD workflow across the codebase.
---

# TypeScript & TDD Coding Standards

This repository uses **strict TypeScript**, **Biome**, **Vite**, **Vitest**, and **Rust unit tests**. Follow these standards for every feature, refactor, and bug fix.

## Strict TypeScript

- Never use `any` (enforced by Biome `suspicious.noExplicitAny: "error"`). Prefer `unknown` with type guards or explicit domain types.
- Respect all compiler flags in `tsconfig.json`: `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters`, `isolatedModules`, and `verbatimModuleSyntax`.
- Always use `import type` / `export type` for type-only imports and exports.
- Prefer explicit, self-documenting interfaces and union types in `src/domain/types.ts` over inline anonymous shapes.

## Code Quality & Formatting (Biome)

- Format and lint all TypeScript, JavaScript, JSON, and CSS code with **Biome** (`npm run lint` / `npm run lint:fix`).
- Keep 2-space indentation, single quotes, trailing commas, and max line width of 100 characters.
- Prefer `const` over `let`; never leave unused variables or dead code.
- Never use `innerHTML` for dynamic markup or SVGs — build DOM nodes with `document.createElement` / `document.createElementNS` and assign text with `textContent`.

## Layered Architecture

- `src/domain/` — Pure, framework-free domain types, formatters, validation, and calculation logic (zero DOM or storage side effects).
- `src/services/` — Side-effect adapters (`storage.ts`, `theme.ts`, `alarm.ts`) with injectable dependencies so they remain easy to unit test.
- `src/pomodoro/` — Pomodoro timer state machine decoupled from the DOM.
- `src/ui/` — Cohesive DOM rendering and event-binding modules (`dom.ts`, `icons.ts`, `hours-step.ts`, `subjects-step.ts`, `dashboard-step.ts`, `pomodoro-modal.ts`, `app.ts`).
- `src/styles/` — Stylesheets bundled by Vite.
- `src-tauri/src/` — Native desktop shell and commands, covered by `#[cfg(test)]` Rust unit tests.

## TDD Workflow (Red → Green → Refactor)

For every new feature, module migration, or bug fix:

1. **Red**: Write a focused failing test first (`*.test.ts` co-located beside the source module, or `#[cfg(test)]` in Rust) covering expected behavior and edge cases.
2. **Green**: Write the minimal clean implementation needed to make the test pass.
3. **Refactor**: Improve structure, naming, and typing while keeping all tests green.

## Mandatory Verification Before Finishing

Run these checks after code changes:

- `npm run check` (runs Biome lint/format check, `tsc --noEmit`, and `vitest run`)
- `npm run build` (verifies production Vite bundle in `dist/`)
- `cargo test --manifest-path src-tauri/Cargo.toml` (when touching `src-tauri/`)
