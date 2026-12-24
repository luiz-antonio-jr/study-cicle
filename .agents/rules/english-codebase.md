---
trigger: always_on
description: Keep all code, identifiers, comments, and technical artifacts in English while preserving Brazilian Portuguese (pt-BR) for user-facing UI text.
---

# English Codebase with Brazilian Portuguese UI

This project is built for a **Brazilian audience (`pt-BR`)**, so user-facing copy stays in Brazilian Portuguese, while **all code and technical artifacts MUST be written in English**.

## Must Be Written in English

- **Identifiers**: Variables, constants, function/method names, parameters, classes, object properties, and Rust structs, enums, traits, modules, and Tauri commands.
- **Files and Styling**: New file and directory names, CSS class names, CSS custom properties, DOM element IDs, and `data-*` attributes.
- **Data Models & Storage**: Keys, field names, and enum values in JSON structures and `localStorage` schemas for all new features.
- **Comments & Technical Docs**: Inline comments, JSDoc / Rustdoc comments, `TODO` notes, internal debug logs, developer-only error messages, scripts, and CI workflows.
- **Git Artifacts**: Branch names, commit messages, and pull request titles/descriptions.

## Must Remain in Brazilian Portuguese (`pt-BR`)

- **User-Facing UI Copy**: Visible labels, headings, button text, placeholders, tooltips, modal/dialog text, toast/alert/notification messages, confirmation prompts, and validation or error messages displayed to end users in `web/index.html`, `web/js/`, or desktop notifications.
- **Accessibility Text**: User-facing `aria-label`, `title`, and `alt` attributes read by screen readers.
- **End-User Guides**: User-facing instructions targeted specifically at Brazilian users (e.g., end-user installer notes).

## Working with Existing Code

- Never introduce new Portuguese identifiers anywhere in code (JavaScript, HTML attributes/IDs, CSS, Rust, or shell scripts).
- Do not break existing persisted `localStorage` data or existing DOM hooks with partial renames: if renaming legacy Portuguese keys or IDs, update all references across HTML, CSS, JS, and Rust and provide safe backwards-compatible migration when stored user data is affected.

## Examples

Good (JavaScript):
```js
const studyCycleMinutes = 50;

function formatRemainingTime(totalSeconds) {
  // Format countdown as MM:SS for the Pomodoro display
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

statusLabel.textContent = 'Sessão de foco concluída!';
```

Bad (JavaScript):
```js
const minutosCicloEstudo = 50;

function formatarTempoRestante(segundosTotais) {
  // Formata o tempo restante
  return `${segundosTotais}`;
}
```

Good (HTML):
```html
<button id="start-focus-btn" class="btn-primary" aria-label="Iniciar sessão de foco">
  Iniciar foco
</button>
```
