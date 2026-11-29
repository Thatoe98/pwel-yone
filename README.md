<div align="center">

<img src="build/icon.png" width="110" alt="ပွဲရုံ app icon">

# ပွဲရုံ · Pwel Yone

**An offline, Burmese-language desktop app for a consignment wholesale business in Myanmar.**

It replaces three paper books (goods received, settlement slips and the cash book)<br>
for people who have never used business software.

![Electron](https://img.shields.io/badge/Electron-38-47848F?logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite&logoColor=white)
![Platform](https://img.shields.io/badge/Windows-x64-0078D4)

<img src="docs/assets/screenshots/home.png" width="820" alt="Home screen with large Burmese tiles">

</div>

## The problem

A ပွဲရုံ (*pwel yone*) sells goods on behalf of merchants. A truck arrives with rice, oil or onions, and the goods sell over several days. The shop issues the merchant one settlement slip, deducting truck and labour fees plus commission, then pays it off in instalments. All of this lived in handwritten books.

The constraints shaped the whole design:

| Constraint | Design response |
|---|---|
| No internet | Everything is bundled, including the Myanmar fonts. No network calls, telemetry or auto-update. |
| Frequent power cuts | Every save is a single SQLite transaction in WAL mode. |
| Non-technical users | Burmese-only interface, large buttons, one task per screen, keyboard-friendly entry. |
| Money must be exact | Integer kyat and integer weight units throughout. No floating-point money. |
| Trust in the paper books | Slip and cash book screens and printouts mirror the paper originals. |

## Features

- **Goods received:** record each truck load by product, count and weight, with a helper for "number × weight of one".
- **Settlement slips:** exactly one per delivery, with split prices for a single product, commission per item and a hand-typed, unique slip number.
- **Payments:** several part payments per slip, in cash or by bank, with an optional note on who paid whom.
- **Cash book:** per merchant, slips on one side and payments on the other, searchable by slip number.
- **Daily sales and stock:** track what has sold, what is left and the shop's markup.
- **Reports:** daily and date-range summaries, profit per delivery, outstanding balances and stock on hand.
- **Safety:** closed days are locked, sensitive changes go to an audit log, and records with history are voided or deactivated, not deleted.
- **Backup:** automatic backups on day close and exit, USB backup, restore with validation and a support export.
- **Built-in guide:** an illustrated walkthrough inside the app.

## Screenshots

All data shown is made-up demo data.

| Issue a slip | Printed slip |
|---|---|
| <img src="docs/assets/screenshots/slip-form.png" alt="Slip entry screen with live totals"> | <img src="docs/assets/screenshots/slip-print.png" alt="Settlement slip with split prices and per-item commission"> |

<div align="center">
<img src="docs/assets/screenshots/cashbook.png" width="720" alt="Merchant cash book with slips and payments side by side">
</div>

## Engineering highlights

**Pure domain core.** Units, rounding, slip totals, stock and ledger rules live in [`src/core`](src/core) as pure functions with no database or Electron imports. The interface and the services call the same code, so the live totals on screen use the same calculation as the saved slip.

**Derived balances.** A merchant's balance and a lot's remaining stock are never stored as editable values. They are computed from deliveries, sales, stock counts and payments.

**Hardened Electron setup.** `contextIsolation` and `sandbox` are on, `nodeIntegration` is off, a Content Security Policy is set, database access stays in the main process, and the renderer uses a typed preload API with input validated by Zod.

**Tests built from real rules.** A worked example from a paper settlement slip is a golden test:

```
150 bags · 750 viss × 6,400          = 4,800,000
truck 187,500 + labour 7,500
+ commission 5% 240,000              =   435,000
net owed to the merchant             = 4,365,000
```

Service tests run against an in-memory SQLite database with the real migrations applied.

## Architecture

```
┌──────────────── Renderer (React + Tailwind) ────────────────┐
│  pages/   components/   i18n/ (all Burmese text)            │
└───────────────────────────┬─────────────────────────────────┘
                            │ typed preload API (contextBridge)
┌───────────────────────────▼─────────────────────────────────┐
│  Main process                                               │
│  ipc/ (Zod validation) → services/ (transactions) → db/     │
│                                      Drizzle · SQLite       │
└───────────────────────────┬─────────────────────────────────┘
                            │
             src/core: pure business rules, unit tested
```

## Getting started

Requires Node.js and Windows (the installer targets Windows x64).

```bash
npm install
npx electron-builder install-app-deps   # build better-sqlite3 for Electron
npm run seed                            # run with demo data (empty database only)
```

| Command | Purpose |
|---|---|
| `npm run dev` | Run the app in development |
| `npm run test` | Run the Vitest suite |
| `npm run typecheck` | Strict TypeScript check |
| `npm run db:generate` | Generate a Drizzle migration |
| `npm run build:win` | Build the Windows installer |

`better-sqlite3` is a native module, so it must match the runtime that loads it. Run `npm run native:node` before the tests and `npm run native:electron` before running the app again.

## Project layout

```
src/
  core/       pure domain logic (money, units, slip, stock, ledger)
  main/       Electron main process: database, IPC handlers, services
  preload/    typed bridge between the two processes
  renderer/   React interface
docs/PRD.md   product requirements and business rules
```

## Documentation

The [product requirements document](docs/PRD.md) records the workflow, glossary, calculations and decisions behind the app.

## License

No open-source license is granted. The code is published for portfolio viewing.
