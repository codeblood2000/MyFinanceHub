# MyFinanceHub – Personal Expense & Wealth Tracker

A local, offline-first desktop app for tracking expenses, income, and net worth.
All data stays on your PC. No servers, no subscriptions, no cost.

---

## 1. Guiding principles

| Principle | What it means |
|---|---|
| **Zero cost** | Only free and open-source tools. No cloud, no paid APIs, no hosting. |
| **Local-first & private** | One SQLite file on your disk is the single source of truth. |
| **Fast data entry** | Adding a transaction should take under 5 seconds (keyboard-first). |
| **Flexible classification** | Custom categories (hierarchical) + free-form tags on every transaction. |
| **Your data, portable** | CSV/JSON export at any time; plain SQLite file you can open with any tool. |

---

## 2. Recommended tech stack

### Primary recommendation: Tauri 2 + React + TypeScript + SQLite

| Layer | Choice | Why |
|---|---|---|
| Desktop shell | **Tauri 2** | Free, tiny installers (~5–10 MB), low RAM, native Windows app using WebView2 (already on Windows 10/11). |
| UI framework | **React 18 + TypeScript** | Huge ecosystem, strong typing for money logic. |
| Build tool | **Vite** | Fast dev server, default for Tauri templates. |
| UI components | **shadcn/ui** (Radix + Tailwind CSS) | Free, good-looking, accessible, copy-in components. |
| Tables | **TanStack Table** | Sorting, filtering, grouping, virtualisation for large transaction lists. |
| Charts | **Apache ECharts** (`echarts-for-react`) or **Recharts** | Free; pie, bar, line, stacked, treemap for reports. |
| Forms & validation | **React Hook Form + Zod** | Typed validation shared between UI and data layer. |
| State / data fetching | **TanStack Query** + **Zustand** (small UI state) | Caching and simple global state. |
| Database | **SQLite** via `tauri-plugin-sql` | Single file, zero setup, ACID, handles millions of rows. |
| Query layer / migrations | **Drizzle ORM** (sqlite-proxy driver) or plain SQL migrations | Type-safe queries and versioned schema migrations. |
| Dates | **date-fns** | Timeframe calculations (month, quarter, FY, custom). |
| Money math | Store amounts as **integer minor units** (paise/cents); use **dinero.js** or simple integer helpers | Avoids floating-point rounding errors. |
| CSV import/export | **PapaParse** | Free, robust CSV parsing. |
| PDF report export | Browser print-to-PDF or **jsPDF** | Free. |
| Testing | **Vitest** + **React Testing Library**; **Playwright** for E2E | Free. |
| Lint/format | **ESLint + Prettier** | Free. |
| Packaging | `tauri build` → `.msi` / `.exe` installer | Free, no code-signing needed for personal use. |
| Version control | **Git** (+ optional free private GitHub repo) | Free. |

Rust knowledge needed: minimal. Tauri plugins (SQL, filesystem, dialog) cover most needs; you write almost everything in TypeScript.

### Alternatives (if you prefer)

| Option | Pros | Cons |
|---|---|---|
| **Electron + React + better-sqlite3** | Pure JavaScript/Node, very mature | ~150 MB installer, higher RAM usage |
| **.NET 8 WPF / WinUI 3 / Avalonia + EF Core + SQLite** | Great if you know C#; native Windows | UI styling/charting takes more work |
| **Python + PySide6 (Qt) + SQLite** | Easy if you know Python | Packaging (PyInstaller) is clunkier; less modern UI |
| **Python + Streamlit (local)** | Fastest prototype | Runs in browser, not a real desktop app; limited UX |

---

## 3. Feature list

### 3.1 MVP (must have)

1. **Accounts** – Bank, Cash, Credit Card, Wallet, Investment, Loan. Opening balance, currency, archive.
2. **Transactions**
   - Types: **Expense**, **Income**, **Transfer** (between own accounts).
   - Fields: date, amount, account, category, tags, payee, note.
   - Add / edit / delete / duplicate; keyboard shortcuts (e.g. `N` = new).
3. **Custom categories**
   - Separate trees for Income and Expense.
   - Parent → child hierarchy (e.g. *Food → Groceries*, *Food → Dining Out*).
   - Icon + colour, rename, merge, archive (never lose history).
4. **Tags**
   - Many tags per transaction (e.g. `#vacation-goa`, `#office`, `#tax-deductible`).
   - Autocomplete, create on the fly, rename/merge, colour.
5. **Transaction list** – search, filter (date range, account, category, tag, amount range, type), sort, running balance.
6. **Dashboard** – this month's income vs expense, savings rate, top categories, account balances.
7. **Custom reports** (core requirement)
   - Filters: **timeframe** (this month, last month, quarter, YTD, financial year, last N days, custom range), **categories** (include/exclude, with/without sub-categories), **tags** (any of / all of / none of), accounts, type.
   - Group by: category, sub-category, tag, account, payee, day/week/month/quarter/year.
   - Views: table, pie/donut, bar, stacked bar, line trend.
   - Compare periods (this month vs last month, YoY).
   - **Save report definitions** and re-run them with one click.
   - Export report as CSV / PDF.
8. **Backup & restore** – one-click backup of the SQLite file; automatic backup on app start (keep last N).
9. **CSV export** of all data.

### 3.2 Version 2 (should have)

- **Budgets** per category/tag per month, with progress bars and over-budget alerts.
- **Recurring transactions** (rent, salary, SIP, subscriptions) – auto-create or remind.
- **CSV import from bank statements** with column mapping + saved import profiles + duplicate detection.
- **Auto-categorisation rules** (e.g. payee contains "Swiggy" → *Food/Dining Out*, tag `#food-delivery`).
- **Split transactions** (one bill across several categories).
- **Attachments** (receipt images/PDFs stored in a local folder).
- **Dark mode**, configurable currency/date format, financial-year start month.

### 3.3 Wealth tracking (version 3)

- **Assets & liabilities**: bank, FD/RD, PPF/EPF/NPS, mutual funds, stocks, gold, property, crypto, loans, credit cards.
- **Manual valuation snapshots** (enter current value periodically – no paid price APIs required).
- **Net worth** = assets − liabilities, with **net-worth-over-time** chart.
- **Asset allocation** pie (equity / debt / gold / cash / real estate).
- **Goals** (emergency fund, house, retirement) with target amount, date, linked accounts, progress.
- **Investment holdings** (units × NAV/price) with invested vs current value and simple XIRR.
- *Optional*: free, key-less price sources (e.g. AMFI NAV text file for Indian mutual funds) – only if they remain free.

### 3.4 Nice to have (later)

- App lock with PIN / password; **encrypted database** (SQLCipher).
- Multi-currency with manual exchange rates.
- Insights: biggest changes vs last month, unusual spends.
- Command palette (`Ctrl+K`) for quick actions.
- Sync between PCs by pointing the DB/backup folder to a free cloud folder you already have (OneDrive/Google Drive) – no server needed.

---

## 4. Data model (SQLite)

All amounts stored as **INTEGER minor units** (e.g. ₹12.50 → `1250`). Dates as ISO `TEXT` (`YYYY-MM-DD`).

```sql
accounts (
  id INTEGER PK, name TEXT, type TEXT,         -- bank|cash|credit_card|wallet|investment|loan
  currency TEXT, opening_balance INTEGER,
  is_archived INTEGER DEFAULT 0, created_at TEXT
)

categories (
  id INTEGER PK, name TEXT, kind TEXT,          -- income|expense
  parent_id INTEGER NULL REFERENCES categories(id),
  icon TEXT, color TEXT, is_archived INTEGER DEFAULT 0,
  UNIQUE(parent_id, name, kind)
)

tags (
  id INTEGER PK, name TEXT UNIQUE, color TEXT
)

transactions (
  id INTEGER PK, date TEXT, type TEXT,           -- expense|income|transfer
  amount INTEGER CHECK (amount > 0),
  account_id INTEGER REFERENCES accounts(id),
  to_account_id INTEGER NULL REFERENCES accounts(id),  -- for transfers
  category_id INTEGER NULL REFERENCES categories(id),
  payee TEXT, note TEXT,
  recurring_id INTEGER NULL, import_hash TEXT NULL,
  created_at TEXT, updated_at TEXT
)

transaction_tags (
  transaction_id INTEGER REFERENCES transactions(id) ON DELETE CASCADE,
  tag_id INTEGER REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (transaction_id, tag_id)
)

transaction_splits (            -- v2
  id INTEGER PK, transaction_id INTEGER, category_id INTEGER, amount INTEGER, note TEXT
)

saved_reports (
  id INTEGER PK, name TEXT, definition_json TEXT, created_at TEXT
)

budgets (id, category_id NULL, tag_id NULL, period TEXT, amount INTEGER, start_date TEXT)   -- v2
recurring_rules (id, template_json TEXT, rrule TEXT, next_date TEXT, auto_create INTEGER)  -- v2
categorization_rules (id, match_field TEXT, match_op TEXT, match_value TEXT,
                      category_id INTEGER, tag_ids_json TEXT, priority INTEGER)             -- v2
attachments (id, transaction_id, file_path TEXT, mime TEXT)                                 -- v2

assets (id, name, asset_class TEXT, account_id NULL, is_liability INTEGER)                  -- v3
asset_valuations (id, asset_id, date TEXT, value INTEGER)                                   -- v3
goals (id, name, target_amount INTEGER, target_date TEXT, linked_asset_ids_json TEXT)       -- v3
settings (key TEXT PK, value TEXT)
```

Indexes: `transactions(date)`, `transactions(category_id)`, `transactions(account_id)`, `transaction_tags(tag_id)`.

### Report definition (stored in `saved_reports.definition_json`)

```json
{
  "timeframe": { "preset": "custom", "from": "2026-04-01", "to": "2027-03-31" },
  "types": ["expense"],
  "categories": { "include": [3, 7], "includeChildren": true, "exclude": [] },
  "tags": { "mode": "any", "ids": [2, 5], "exclude": [9] },
  "accounts": [],
  "groupBy": ["category", "month"],
  "chart": "stacked_bar",
  "compareTo": "previous_period"
}
```

A single **report query builder** turns this JSON into parameterised SQL (`WHERE` + `GROUP BY`), so every report — dashboard widgets included — uses the same engine.

Tag modes: **any** → `EXISTS (... tag_id IN (...))`; **all** → `GROUP BY transaction_id HAVING COUNT(DISTINCT tag_id) = n`; **none** → `NOT EXISTS (...)`.

---

## 5. App structure

```
MyFinanceHub/
├─ src/                      # React + TypeScript front end
│  ├─ app/                   # routes/pages: dashboard, transactions, reports, accounts, settings
│  ├─ components/            # shared UI (shadcn), charts, forms
│  ├─ features/
│  │  ├─ transactions/
│  │  ├─ categories/
│  │  ├─ tags/
│  │  ├─ accounts/
│  │  ├─ reports/            # report builder UI + query builder
│  │  ├─ budgets/            # v2
│  │  └─ wealth/             # v3
│  ├─ db/                    # schema, migrations, repositories (data access)
│  └─ lib/                   # money, dates, csv helpers
├─ src-tauri/                # Tauri (Rust) shell, plugin config, capabilities
├─ tests/                    # unit + e2e
└─ ROADMAP.md
```

Screens: **Dashboard · Transactions · Reports · Accounts · Categories & Tags · Budgets · Wealth · Settings (backup, import/export, preferences)**.

---

## 6. Roadmap

Estimates assume ~8–10 hours/week. Each phase ends with something usable.

### Phase 0 – Setup & learning (Week 1) ✅
- [x] Install: Node.js LTS, Rust (`rustup`), Visual Studio C++ Build Tools, Git, VS Code (+ rust-analyzer, Tauri, ESLint, Prettier extensions).
- [x] Scaffold: `npm create tauri-app@latest` → React + TypeScript + Vite.
- [x] Add Tailwind + shadcn/ui, ESLint/Prettier, Vitest.
- [x] Add `tauri-plugin-sql` (SQLite); confirm read/write to a DB in the app data folder.
- [x] Set up a basic layout: sidebar navigation + empty pages.
- **Done when:** app launches, creates `finance.db`, navigation works.

### Phase 1 – Data foundation (Weeks 2–3) ✅
- [x] Migration system (versioned SQL files in `src-tauri/migrations`, tracked by the SQL plugin's `_sqlx_migrations` table).
- [x] Tables: accounts, categories, tags, transactions, transaction_tags, settings.
- [x] Money helpers (minor units ↔ display, currency formatting) with unit tests.
- [x] Repository layer (CRUD functions) with tests.
- [x] Seed default categories (editable).
- **Done when:** you can create/read data via code and tests pass.

### Phase 2 – Core management screens (Weeks 3–5) ✅
- [x] Accounts CRUD + balances.
- [x] Category manager: tree view, add/edit/move/merge/archive, icon & colour.
- [x] Tag manager: add/rename/merge/delete, colours.
- [x] Transaction form: type, date, amount, account, category picker, tag multi-select with create-on-the-fly, payee autocomplete, note. Keyboard-first.
- [x] Transfers between accounts.
- **Done when:** you can record real income/expenses daily.

### Phase 3 – Transaction list & search (Weeks 5–6) ✅
- [x] TanStack Table with virtual scrolling, sorting, inline edit, bulk tag/category change, bulk delete.
- [x] Filter bar: date range, account, category, tag (any/all/none), amount, text search.
- [x] Running balance per account.
- **Done when:** you can find any transaction in seconds.

### Phase 4 – Reports engine & dashboard (Weeks 7–9) ⭐ ✅
- [x] Report definition schema (Zod) + **query builder** → SQL with tests.
- [x] Timeframe presets (month, quarter, YTD, financial year, last N days, custom).
- [x] Report builder UI: filters, group-by, chart type, compare period.
- [x] Charts: pie/donut, bar, stacked bar, line; drill-down from chart → transactions.
- [x] Save / rename / delete / duplicate reports; "Reports" sidebar list.
- [x] Export report as CSV and PDF.
- [x] Dashboard built from saved report widgets (income vs expense, top categories, monthly trend, savings rate).
- **Done when:** you can answer "How much did I spend on `#vacation` food in Q3?" in a few clicks.

### Phase 5 – Data safety (Week 10)
- [ ] Manual backup/restore (copy DB file via file dialog).
- [ ] Auto backup on launch (keep last 10), configurable backup folder.
- [ ] Full CSV/JSON export.
- [ ] Settings: currency, date format, financial-year start, theme.
- [ ] Build the installer (`npm run tauri build`) and install on your PC.
- **🎉 MVP release (v1.0) – start using it daily.**

### Phase 6 – Productivity features (Weeks 11–14) → v1.5
- [ ] CSV import with column mapping, saved bank profiles, duplicate detection (`import_hash`).
- [ ] Auto-categorisation rules (payee/note match → category + tags), applied on import and entry.
- [ ] Recurring transactions (auto-create or "due" reminders on app open).
- [ ] Budgets per category/tag with monthly progress and alerts.
- [ ] Split transactions.
- [ ] Receipt attachments (copied into app data folder).

### Phase 7 – Wealth tracking (Weeks 15–18) → v2.0
- [ ] Assets & liabilities register with asset classes.
- [ ] Valuation snapshots (manual entry; optional monthly reminder).
- [ ] Net worth dashboard + net-worth-over-time chart.
- [ ] Asset allocation chart.
- [ ] Goals with progress tracking.
- [ ] Investment holdings (units, cost, current value, XIRR).

### Phase 8 – Polish & hardening (ongoing)
- [ ] App lock (PIN) and optional DB encryption (SQLCipher).
- [ ] Performance check with 100k+ generated transactions.
- [ ] Playwright E2E tests for critical flows (add transaction, run report, backup/restore).
- [ ] Command palette, keyboard shortcut cheat sheet, empty states, onboarding.
- [ ] Insights (month-over-month changes, unusual spends).

### Timeline overview

```mermaid
gantt
    dateFormat  YYYY-MM-DD
    title MyFinanceHub roadmap (≈8–10 h/week)
    section MVP
    Phase 0 Setup            :p0, 2027-01-04, 7d
    Phase 1 Data foundation  :p1, after p0, 14d
    Phase 2 Core screens     :p2, after p1, 14d
    Phase 3 Transaction list :p3, after p2, 10d
    Phase 4 Reports          :p4, after p3, 21d
    Phase 5 Data safety+v1.0 :p5, after p4, 7d
    section Post-MVP
    Phase 6 Productivity     :p6, after p5, 28d
    Phase 7 Wealth           :p7, after p6, 28d
    Phase 8 Polish           :p8, after p7, 21d
```

---

## 7. Key engineering decisions & tips

1. **Never use floating point for money** – integers in minor units everywhere; format only for display.
2. **Archive, don't delete** categories/accounts that have transactions, so old reports stay correct.
3. **Transfers are not income/expense** – exclude them from spending reports by default.
4. **One query builder for all reports** – dashboard widgets are just saved reports.
5. **Migrations from day one** – you will change the schema; never edit the DB by hand.
6. **Back up before every migration** automatically.
7. **Test the money and report logic** heavily (unit tests); UI tests only for critical flows.
8. **Commit often** to Git; tag releases (`v1.0`, `v1.5`, `v2.0`).
9. **Dogfood early** – start entering real data after Phase 2; your own usage will drive priorities.

---

## 8. Cost summary

| Item | Cost |
|---|---|
| Tauri, React, TypeScript, Vite, SQLite, Tailwind, shadcn/ui, ECharts, TanStack, Drizzle, Vitest, Playwright | Free (open source) |
| Node.js, Rust, VS Code, Git, VS Build Tools | Free |
| Hosting / servers / database service | None – everything runs locally |
| Price data | Manual entry (free); optional free public sources only |
| Code signing | Not required for personal use (accept the Windows SmartScreen prompt once) |
| **Total** | **₹0 / $0** |
