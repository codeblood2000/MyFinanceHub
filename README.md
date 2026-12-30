# MyFinanceHub

A local, offline-first personal expense & wealth tracker for Windows. All data stays on your PC in a single SQLite file. See [ROADMAP.md](ROADMAP.md) for the full plan.

## Tech stack

Tauri 2 · React 19 · TypeScript · Vite · Tailwind CSS 4 · shadcn/ui · SQLite (`tauri-plugin-sql`)

## Prerequisites

- Node.js LTS
- Rust (`rustup`)
- Visual Studio C++ Build Tools ("Desktop development with C++")
- WebView2 (preinstalled on Windows 10/11)

## Getting started

```powershell
npm install
npm run tauri dev      # run the desktop app with hot reload
```

The first Rust build takes a few minutes; later builds are fast.

## Scripts

| Command | Description |
|---|---|
| `npm run tauri dev` | Run the desktop app in development mode |
| `npm run tauri build` | Build the Windows installer (`src-tauri/target/release/bundle`) |
| `npm run typecheck` | TypeScript type check |
| `npm run lint` | ESLint |
| `npm run format` | Format with Prettier |
| `npm test` | Run unit tests (Vitest) |

## Data location

The database is stored at `%APPDATA%\com.myfinancehub.app\finance.db`. Schema migrations live in `src-tauri/migrations` and are registered in `src-tauri/src/lib.rs`; they run automatically on startup.

## Project structure

```
src/
  app/          # layout, navigation, pages
  components/ui # shadcn/ui components
  db/           # database client
  lib/          # shared helpers
src-tauri/
  migrations/   # versioned SQL migrations
  src/lib.rs    # Tauri setup (plugins, migrations)
```
