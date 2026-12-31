# MyFinanceHub

A local, offline-first personal expense & wealth tracker for Windows. All data stays on your PC in a single SQLite file. See [ROADMAP.md](ROADMAP.md) for the full plan.

## Tech stack

Tauri 2 · React 19 · TypeScript · Vite · Tailwind CSS 4 · shadcn/ui · TanStack Table · Recharts · SQLite (`tauri-plugin-sql`)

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
| `npm run db:seed` | Back up the app database, then load ~12 months of dummy transactions tagged `sample-data` (add `-- --remove` to delete them, `-- --months N` to change the range) |
| `npm test` | Run unit tests (Vitest) |

## Data location

The database is stored at `%APPDATA%\com.myfinancehub.app\finance.db`. Schema migrations live in `src-tauri/migrations` and are registered in `src-tauri/src/lib.rs`; they run automatically on startup.

### Adding a migration

1. Add the next numbered file, e.g. `src-tauri/migrations/0005_add_budgets.sql`. Never edit a migration that has already shipped.
2. Register it in `src-tauri/src/lib.rs` with the next `version`. A unit test fails if a file is not registered.

### Repairing a legacy migration checksum mismatch

Earlier Windows builds could hash CRLF or mixed line endings into migration checksums. If startup reports a previously applied migration was modified, close the app and run the read-only check first:

```powershell
$db = Join-Path $env:APPDATA 'com.myfinancehub.app\finance.db'
node scripts/repair-migration-checksums.mjs $db
node scripts/repair-migration-checksums.mjs $db --apply
```

Run the second command only if the check reports verified line-ending differences. It makes a SQLite backup beside the database before updating checksum metadata. It does not rerun migrations or change financial records. Unknown checksums are refused.

## Data access

- All money is stored as **integer minor units** (paise/cents). Use `src/lib/money.ts` to parse user input and format for display.
- Database access goes through the functions in `src/db/repositories/*`, which take a `SqlClient` (`getDb()` in the app).
- The SQL plugin uses a connection pool, so `BEGIN`/`COMMIT` cannot span multiple calls; repositories undo partial writes instead.
- Tests run the repositories against an in-memory database built from the same migration files (`src/test/testDb.ts`, using Node's built-in `node:sqlite`).

## Reports

- A report is a JSON definition (`src/reports/definition.ts`, validated with Zod) stored in `saved_reports.definition_json`: timeframe, compare period, types, category/tag/account filters, up to two group-by fields, chart type and an optional top-N.
- `src/reports/query.ts` turns a definition into one parameterised `GROUP BY` query; the dashboard widgets are saved reports pinned to the dashboard, so everything uses the same engine.
- Totals are kept per currency. Transactions with several tags count under each tag when grouping by tag.
- The financial-year presets use the start month chosen in **Settings** (April by default).
- CSV export uses a native Save dialog; PDF export uses the system print dialog (choose "Save as PDF").

## Project structure

```
src/
  app/          # layout, navigation, pages
  components/ui # shadcn/ui components
  db/           # database client, repositories (data access), validation
  lib/          # shared helpers (money formatting/parsing)
  reports/      # report definition, timeframes, query builder, chart/table/CSV helpers
  test/         # test helpers (in-memory database)
src-tauri/
  migrations/   # versioned SQL migrations
  src/lib.rs    # Tauri setup (plugins, migrations)
```
