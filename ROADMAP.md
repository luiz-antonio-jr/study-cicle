# Roadmap & Kanban — Ciclo de Estudos

Acompanhamento público das tarefas do projeto **Ciclo de Estudos com Pomodoro**, organizado em formato Kanban e integrado com as [GitHub Issues](https://github.com/luiz-antonio-jr/study-cicle/issues).

## Filtros rápidos por coluna

- 📥 **Backlog:** [`status: backlog`](https://github.com/luiz-antonio-jr/study-cicle/issues?q=is%3Aopen+is%3Aissue+label%3A%22status%3A+backlog%22)
- 📋 **A Fazer:** [`status: todo`](https://github.com/luiz-antonio-jr/study-cicle/issues?q=is%3Aopen+is%3Aissue+label%3A%22status%3A+todo%22)
- 🚧 **Em Progresso:** [`status: in-progress`](https://github.com/luiz-antonio-jr/study-cicle/issues?q=is%3Aopen+is%3Aissue+label%3A%22status%3A+in-progress%22)
- ✅ **Concluído:** [`status: done`](https://github.com/luiz-antonio-jr/study-cicle/issues?q=is%3Aissue+label%3A%22status%3A+done%22)

---

## Quadro Kanban (visão resumida)

| 📥 Backlog | 📋 A Fazer | 🚧 Em Progresso | ✅ Concluído |
| :--- | :--- | :--- | :--- |
| [#6 Reordenar matérias e destacar próxima sugerida](https://github.com/luiz-antonio-jr/study-cicle/issues/6) | [#2 Exportar e importar backup (JSON)](https://github.com/luiz-antonio-jr/study-cicle/issues/2) | _Nenhum card em andamento no momento_ | [v0.1.0 MVP Ciclo de Estudos + Pomodoro + Tauri](https://github.com/luiz-antonio-jr/study-cicle/releases/tag/v0.1.0) |
| [#7 Múltiplos ciclos ou perfis de estudo](https://github.com/luiz-antonio-jr/study-cicle/issues/7) | [#3 Notificações nativas no Pomodoro](https://github.com/luiz-antonio-jr/study-cicle/issues/3) | | [PR #1 Migração para TypeScript estrito, Vite e TDD](https://github.com/luiz-antonio-jr/study-cicle/pull/1) |
| [#8 Ícone na bandeja do sistema (system tray)](https://github.com/luiz-antonio-jr/study-cicle/issues/8) | [#4 Histórico de sessões e relatório semanal](https://github.com/luiz-antonio-jr/study-cicle/issues/4) | | |
| [#9 Testes E2E com Playwright](https://github.com/luiz-antonio-jr/study-cicle/issues/9) | [#5 Atalhos de teclado no Pomodoro e navegação](https://github.com/luiz-antonio-jr/study-cicle/issues/5) | | |

---

## Detalhamento das colunas

### 📋 A Fazer (`status: todo`)

- [ ] [#2 Exportar e importar backup do ciclo de estudos (JSON)](https://github.com/luiz-antonio-jr/study-cicle/issues/2) — `priority: high` · `area: storage`
- [ ] [#3 Notificações nativas do sistema ao finalizar bloco do Pomodoro](https://github.com/luiz-antonio-jr/study-cicle/issues/3) — `priority: high` · `area: pomodoro` · `area: desktop`
- [ ] [#4 Histórico de sessões e relatório de progresso semanal](https://github.com/luiz-antonio-jr/study-cicle/issues/4) — `priority: medium` · `area: cycle` · `area: storage`
- [ ] [#5 Atalhos de teclado para o cronômetro Pomodoro e navegação](https://github.com/luiz-antonio-jr/study-cicle/issues/5) — `priority: medium` · `area: ui` · `area: pomodoro` · `accessibility`

### 🚧 Em Progresso (`status: in-progress`)

- _Nenhum item em desenvolvimento no momento. Mova um card de **A Fazer** alterando sua label para `status: in-progress`._

### 📥 Backlog (`status: backlog`)

- [ ] [#6 Reordenar matérias e destacar próxima matéria sugerida no ciclo](https://github.com/luiz-antonio-jr/study-cicle/issues/6) — `priority: medium` · `area: cycle` · `area: ui`
- [ ] [#7 Suporte a múltiplos ciclos ou perfis de estudo](https://github.com/luiz-antonio-jr/study-cicle/issues/7) — `priority: low` · `area: cycle` · `area: storage`
- [ ] [#8 Ícone na bandeja do sistema (system tray) e minimizar para bandeja no Desktop](https://github.com/luiz-antonio-jr/study-cicle/issues/8) — `priority: low` · `area: desktop` · `area: pomodoro`
- [ ] [#9 Testes end-to-end (E2E) com Playwright para o fluxo completo](https://github.com/luiz-antonio-jr/study-cicle/issues/9) — `priority: medium` · `area: ui`

### ✅ Concluído (`status: done`)

- [x] **MVP v0.1.0** ([release `v0.1.0`](https://github.com/luiz-antonio-jr/study-cicle/releases/tag/v0.1.0)) — Meta semanal de horas, cadastro de matérias com dificuldade e peso, cálculo proporcional (*Largest Remainder Method*), painel do ciclo, Pomodoro com alarme nativo/web, tema claro/escuro e empacotamento desktop Linux/Windows via Tauri v2.
- [x] **Arquitetura TypeScript estrito + Vite + TDD** ([PR #1](https://github.com/luiz-antonio-jr/study-cicle/pull/1)) — Migração do frontend para TypeScript estrito com Biome, Vite, Vitest (testes unitários e de integração), testes unitários em Rust e workflow de CI.

---

## Como ativar o board visual na aba Projects do GitHub

Todas as labels, templates e issues já estão configurados. Para habilitar o quadro Kanban interativo (arrastar e soltar cards) na aba **Projects**:

1. Acesse [Projects do repositório](https://github.com/luiz-antonio-jr/study-cicle/projects) e clique em **Link a project** → **New project** → escolha o template **Board**.
2. Renomeie ou configure as colunas de status para **Backlog**, **To Do**, **In Progress** e **Done** (ou `Backlog`, `A Fazer`, `Em Progresso`, `Concluído`).
3. Nas configurações do board (**Workflows** → **Auto-add to project**), ative a adição automática para o repositório `luiz-antonio-jr/study-cicle` (ou adicione as issues abertas `#2`–`#9` diretamente pelo botão **+ Add item**).

## Como adicionar novas tarefas

- Use o botão **New issue** na aba [Issues](https://github.com/luiz-antonio-jr/study-cicle/issues/new/choose) e selecione o template **Tarefa do Kanban** ou **Relatar Bug**.
- Atualize este arquivo (`ROADMAP.md`) ao concluir marcos importantes ou abrir/fechar ciclos.
