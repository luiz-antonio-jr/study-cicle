# Ciclo de Estudos com Pomodoro

Aplicação **desktop (Linux e Windows via Tauri v2)** e **web** para planejar seu ciclo semanal de estudos por **dificuldade** e **peso**, com **Pomodoro integrado**, **tema escuro/claro** e salvamento local offline.

![Painel do ciclo semanal](docs/screenshots/dashboard-light.png)

## Capturas de tela

| Meta de horas semanais | Matérias, dificuldade e peso |
| :---: | :---: |
| ![Passo 1: meta de horas líquidas semanais e dias de folga](docs/screenshots/hours-step.png) | ![Passo 2: cadastro de matérias com dificuldade, peso e cor](docs/screenshots/subjects-step.png) |
| **Pomodoro integrado** | **Evolução e calendário de estudos** |
| ![Cronômetro Pomodoro em modo foco](docs/screenshots/pomodoro.png) | ![Tela de evolução com calendário, sequência e totais semanais](docs/screenshots/evolution.png) |
| **Tema escuro** | |
| ![Painel do ciclo no tema escuro](docs/screenshots/dashboard-dark.png) | |

## Funcionalidades

- **1. Meta de horas líquidas semanais:** defina quantas horas pretende estudar por semana (com atalhos rápidos de `10h` a `40h` e suporte a frações).
- **2. Matérias, dificuldade e peso:** cadastre suas matérias definindo **dificuldade** (**Fácil**, **Média**, **Difícil**) e **peso/importância** (`1` a `5`) separadamente, com edição rápida inline e prévia ao vivo.
- **3. Cálculo proporcional exato:** calcula o índice de cada matéria pela fórmula `Índice = Dificuldade × Peso` e distribui os minutos usando o método dos maiores restos (*Largest Remainder Method*), garantindo que a soma feche exatamente com a meta semanal.
- **4. Painel do Ciclo:** acompanhe a meta semanal, o total estudado, a distribuição visual por matéria e o progresso individual de cada uma, com destaque para a **próxima matéria sugerida** e reordenação das matérias por arrastar e soltar.
- **Tópicos e tarefas por matéria:** checklist editável dentro de cada matéria para acompanhar o conteúdo estudado.
- **Pesos personalizáveis:** ajuste os multiplicadores de dificuldade e os valores de peso usados no cálculo do ciclo.
- **Evolução de estudos:** calendário mensal com o tempo estudado por dia, totais por semana, histórico de sessões, **sequência de dias estudados** e **dias de folga** (fixos por dia da semana ou avulsos) que não quebram a sequência.
- **5. Pomodoro integrado:** ao clicar em **Estudar** em uma matéria, o cronômetro Pomodoro abre com:
  - Modos **Foco**, **Pausa curta** e **Pausa longa**
  - Anel de progresso visual e atualização do título da janela/aba
  - Presets configuráveis (`25/5/15`, `50/10/20` ou valores personalizados)
  - Alarme sonoro ao finalizar o bloco — nativo no desktop (PipeWire/PulseAudio/ALSA no Linux e Win32 no Windows) e via Web Audio API / `<audio>` na web — com botão de ativar/desativar e **Testar alarme** nas configurações
  - Salvamento automático ao concluir um bloco de foco ou salvamento parcial com um clique (**Salvar e sair**)
  - Notificações do sistema ao finalizar cada bloco (nativas no desktop e via Notification API na web)
- **Tema escuro / claro:** alterne entre os temas direto pelo cabeçalho; sua preferência fica salva no navegador/app (com detecção automática da preferência do sistema na primeira visita).
- **Persistência local:** seus dados e progresso ficam salvos automaticamente no `localStorage`.

---

## Desenvolvimento e testes (Frontend)

### Pré-requisitos
- Node.js 22+ e npm

### Comandos principais
```bash
# Instalar dependências
npm ci

# Servidor de desenvolvimento (Vite)
npm run dev

# Executar lint/formatação (Biome), typecheck (TypeScript) e testes (Vitest)
npm run check

# Rodar apenas os testes com cobertura
npm run test:coverage

# Gerar build de produção em dist/
npm run build
```

### Testes End-to-End (Playwright)
Os testes E2E executam contra o build de produção (`dist/`) servido via `vite preview`.

```bash
# Instalar o navegador Chromium do Playwright (apenas na primeira vez)
npx playwright install chromium

# Gerar o build e rodar a suíte E2E
npm run test:e2e

# Abrir o modo interativo (UI) ou visualizar o relatório HTML
npm run test:e2e:ui
npm run test:e2e:report
```

### Atualizar as capturas de tela do README
As imagens em `docs/screenshots/` são geradas automaticamente pelo Playwright com dados de exemplo e data fixa, garantindo resultados reproduzíveis:

```bash
npm run docs:screenshots
```

---

## Como usar no Desktop (Linux)

### Pré-requisitos (desenvolvimento/compilação)
- Node.js 22+ e npm
- Rust (`rustc` / `cargo`)
- `tauri-cli` v2 (`cargo install tauri-cli --version "^2" --locked`)
- Bibliotecas do sistema: `webkit2gtk-4.1`, `gtk3`, `libsoup3`, `openssl`, `librsvg`

### Rodar em modo desenvolvimento
```bash
cargo tauri dev
```

### Rodar testes unitários em Rust
```bash
cargo test --manifest-path src-tauri/Cargo.toml
```

### Gerar instaladores Linux
```bash
# Pacotes universais via Tauri (.deb, .rpm e, quando suportado, .AppImage)
cargo tauri build --bundles deb,rpm
```
Os instaladores gerados ficam em:
- **Debian / Ubuntu:** `src-tauri/target/release/bundle/deb/*.deb`
- **Fedora / openSUSE / RHEL:** `src-tauri/target/release/bundle/rpm/*.rpm`
- **AppImage (quando disponível):** `src-tauri/target/release/bundle/appimage/*.AppImage`

Para copiar todos os instaladores Linux já gerados (incluindo `.pkg.tar.zst` do Arch/CachyOS) para a pasta `instaladores/linux/`:
```bash
./scripts/collect-linux-installers.sh
```

### Instalar no CachyOS / Arch Linux (`.pkg.tar.zst`)
Após compilar o binário de release (`cargo tauri build --bundles deb,rpm` ou `cargo tauri build --no-bundle`):
```bash
cd packaging/arch
makepkg -f
sudo pacman -U ciclo-de-estudos-0.2.0-1-x86_64.pkg.tar.zst
```
Isso instala o executável `/usr/bin/ciclo-de-estudos`, o atalho no menu de aplicativos (`.desktop`) e os ícones em `/usr/share/icons/hicolor/`.

---

## Como gerar os instaladores para Windows (`.exe` e `.msi`)

O projeto já está configurado em `src-tauri/tauri.conf.json` com suporte a **NSIS (`.exe`, português do Brasil)** e **WiX (`.msi`, `pt-BR`)**, além de ícone multi-resolução (`src-tauri/icons/icon.ico`).

### Gerar o instalador `.exe` (NSIS) direto do Linux (sem Windows e sem GitHub)
Com `rustup` (target `x86_64-pc-windows-msvc`), `cargo-xwin` e `makensis` (NSIS) configurados em `~/.cargo/bin` e `~/.local/bin`:
```bash
./scripts/build-windows-from-linux.sh
```
O instalador `*-setup.exe` será gerado e copiado automaticamente para `instaladores/windows/`.

### Gerar `.exe` e `.msi` em um PC Windows
No Windows, com **Rust**, **WebView2** (já presente no Windows 10/11), **MSVC Build Tools** e `tauri-cli` v2 instalados:
```powershell
.\scripts\build-windows.ps1
```
O script executa `cargo tauri build` e copia automaticamente os instaladores para `instaladores\windows\`.

Sem um PC Windows, você também pode disparar o workflow `.github/workflows/build-installers.yml` no GitHub Actions (manualmente ou criando uma tag `v*`) e baixar os artefatos `instaladores-linux` e `instaladores-windows`.

Os instaladores originais também são gerados em:
- **NSIS (`.exe`):** `src-tauri\target\release\bundle\nsis\*.exe`
- **WiX (`.msi`):** `src-tauri\target\release\bundle\msi\*.msi`

---

## Como usar a versão Web

1. **Modo desenvolvimento (Vite):**
```bash
npm run dev
```
2. **Build de produção + preview local:**
```bash
npm run build
npm run preview
```

---

## Estrutura do projeto

- `index.html`, `public/theme-init.js` — entrada HTML do Vite e script de prevenção de flash de tema
- `src/` — frontend em **TypeScript estrito** com arquitetura em camadas
  - `domain/` — tipos, formatadores, validação e cálculo proporcional do ciclo (lógica pura + testes `*.test.ts`)
  - `services/` — adaptadores de `localStorage`, tema e alarme (Tauri / Web Audio / `<audio>`) + testes
  - `pomodoro/` — máquina de estados do cronômetro Pomodoro + testes com fake timers
  - `ui/` — módulos de DOM, ícones SVG seguros, etapas do fluxo e modal Pomodoro + testes de integração
  - `styles/main.css` — estilos CSS empacotados pelo Vite
- `playwright.config.ts`, `e2e/` — configuração e suíte de testes E2E com Playwright contra `dist/` via `vite preview`
- `playwright.screenshots.config.ts`, `e2e/screenshots/` — geração das capturas de tela do README em `docs/screenshots/`
- `src-tauri/` — projeto desktop Tauri v2 (Linux e Windows) com testes unitários em Rust
  - `tauri.conf.json`, `Cargo.toml`, `build.rs`, `src/main.rs`, `src/lib.rs`, `capabilities/default.json`, `icons/`
- `assets/app-icon.svg` — ícone vetorial fonte
- `packaging/arch/` — `PKGBUILD` e arquivo `.desktop` nativo para CachyOS / Arch Linux
- `instaladores/` — pasta local para organizar os instaladores `linux/` (`.pkg.tar.zst`, `.deb`, `.rpm`) e `windows/` (`.exe`, `.msi`); os binários são ignorados pelo `.gitignore`
- `scripts/` — utilitários `collect-linux-installers.sh`, `build-windows-from-linux.sh` e `build-windows.ps1`
- `.github/ISSUE_TEMPLATE/` — templates de issues para o Kanban (`kanban-task.yml`, `bug-report.yml` e `config.yml`)
- `.github/workflows/ci.yml` — CI de qualidade (Biome, `tsc`, Vitest, Vite build, Playwright E2E e `cargo test`)
- `.github/workflows/build-installers.yml` — workflow de build automático para Linux e Windows
- `ROADMAP.md` — quadro Kanban e roadmap público sincronizado com as GitHub Issues

---

## Roadmap e Kanban

O acompanhamento de tarefas, melhorias e bugs é feito no formato Kanban usando **GitHub Issues**, **labels** (`status:*`, `priority:*`, `area:*`) e este roadmap versionado no repositório:

- **Quadro resumido:** [ROADMAP.md](./ROADMAP.md)
- **Cards no GitHub Issues:** [Issues do repositório](https://github.com/luiz-antonio-jr/study-cicle/issues)
- **Board visual (Projects):** [Aba Projects](https://github.com/luiz-antonio-jr/study-cicle/projects)
