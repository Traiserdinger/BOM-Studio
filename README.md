# BOM Studio

[![License: MIT](https://img.shields.io/badge/License-MIT-12704a.svg)](LICENSE)

A Windows desktop application (Electron + React + TypeScript) for sourcing electronics Bills of Materials (BOMs) and syncing confirmed carts across three Vietnamese electronics distributors in a single window: **TheGioiIC**, **ICDayRoi**, and **DienTuTuyetNga**.

Import a BOM file (or quick-add individual components), let the app normalize CAD footprints and MPNs into shop-friendly search queries, match parts in priority order with accurate packaging/MOQ quantities, and push your selections directly into your real logged-in web carts.

> **Safety by design:** BOM Studio never submits final checkout or payment. It stops at populating your live carts and opening each shop's cart page for your final review.

## Features

- **Flexible BOM Import:** Supports `.xlsx`, `.xls`, `.csv`, `.tsv`, and **OrCAD Capture CIS `.BOM`** files (auto-merges wrapped `Reference` lines and detects both English and Vietnamese column headers, with a manual column-mapping modal for custom spreadsheets).
- **CAD Footprint Normalization:** Translates IPC-7351 and manufacturer footprint names into standard package codes (`RESC1005X40N` → `0402`, `CAPC1608X90N` → `0603`, `cap_cl05_sam` → `0402`, `soic127p600x175-8n` → `SOIC-8`, `SOT94P279X129-5N` → `SOT-23-5`).
- **Two-Tier MPN/Footprint Enrichment (Cached):**
  - **Offline decoder:** Extracts physical specs (`SMD`/`THT`, voltage, dimensions) from Panasonic `EEE-*` SMD electrolytic caps (`cap_eeefk1e221p` → `220uF 25V SMD 8x10.2`), IPC-7351 `DIOM*` (SMB/SMC), `INDPM*` inductors, `FUSC*` fuses, JST SH headers, and XT30/XT60 connectors.
  - **Online lookup (optional):** Falls back to public web snippets—or Gemini (`gemini-2.5-flash`) if you provide an optional API key in Lookup Settings—and caches results locally.
- **Value Equivalence:** Treats equivalent passive notations as exact matches (`0.1uF` = `100nF`, `4k7` = `4.7k`, `SMD0402` = `0402`).
- **Shop-Priority Matching:** Searches **TheGioiIC** first, then falls back to **ICDayRoi** and **DienTuTuyetNga** only when out of stock, stock is below required order quantity, or no high-confidence exact match is found. Strictly one shop per BOM row.
- **Pack-Size & MOQ/Step Rounding:** Supports both pack/strip listings (e.g., `gói 100 con`) and TheGioiIC's `minimum_order_quantity` + `multiples` rules (e.g., `≥20 (+10)` for `0402`/`0603` passives).
- **Safe, Idempotent Cart Sync:**
  - Blocks `needs_confirmation` and `unmatched` rows until explicitly confirmed.
  - Tracks per-row push state (`unpushed` / `pushed` / `modified` / `failed`) so retries never duplicate already-pushed items.
  - Isolates per-shop errors so a failure on one shop never discards another shop's pushed status.
  - Optional *"Clear existing web cart before pushing"* toggle (defaults to **off**).
- **Persistent Embedded Shop Sessions:** Three embedded `WebContentsView` tabs share the `persist:shops` Electron partition—sign in once and stay logged in across restarts.
- **Workspace Persistence & Learned Mappings:** Auto-saves the active BOM workspace, stores named BOM history, and remembers your preferred product selections per normalized component key.
- **Desktop UX:** Light & dark (*PCB Studio*) themes, segmented BOM readiness strip with one-click filtering, undoable deletes, floating non-shifting toasts, and keyboard-accessible dialogs (`Escape` + focus return).

## Getting Started

### Prerequisites
- Windows 10/11
- Node.js 20+

### Install & Run
```powershell
git clone https://github.com/Traiserdinger/BOM-Studio.git
cd BOM-Studio
npm install
npm run dev
```

### Build & Quick Launch
```powershell
npm run build
.\Start-BOMApp.bat
```

## Workflow

1. Open the **TheGioiIC**, **ICDayRoi**, and **Tuyết Nga** tabs in the top bar and sign in to your accounts. Click **Kiểm tra đăng nhập** to verify login status.
2. Switch back to **Soạn BOM**, click **Import BOM**, or quick-add parts manually (e.g., `100nf 0402`, `SMBJ15A`).
3. Click **Tìm tự động toàn bộ BOM**. Review any rows marked **Cần xác nhận** using the side-by-side 3-shop candidate drawer.
4. Click **Đổ giỏ lên 3 web**. BOM Studio populates each shop's live cart and opens the cart page so you can verify shipping and place your orders.

## Development Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Electron + Vite in development mode |
| `npm run build` | Build main, preload, and renderer bundles into `out/` |
| `npm run typecheck` | Run TypeScript strict type checking (`tsc --noEmit`) |
| `npm test` | Run the full Vitest test suite |

## Project Structure

```text
src/
├── shared/types.ts        Shared domain models and IPC contract (BomApi)
├── core/                  Pure, Electron-free business logic
│   ├── bom-parser.ts        Excel, CSV, TSV, and OrCAD Capture CIS .BOM parser
│   ├── query-normalizer.ts  Passive equivalence, footprint rules, pack-size & MOQ math
│   ├── spec-enricher.ts     Two-tier offline + web/Gemini MPN/footprint enricher
│   ├── matcher.ts           Shop-priority matching and confidence scoring
│   ├── rate-limiter.ts      Per-shop concurrency limiter (max 2 concurrent) + timeout/retry
│   └── storage.ts           Atomic local JSON persistence
├── adapters/              Distributor search parsers and cart sync scripts
│   ├── thegioiic.ts         Next.js RSC parser + TheGioiIC cart API
│   ├── storefront.ts        Shared Sapo/Haravan storefront adapter
│   ├── icdayroi.ts          ICDayRoi (Sapo) profile
│   └── tuyetnga.ts          DienTuTuyetNga (Haravan) profile
├── main/                  Electron main process
│   ├── shop-views.ts        Embedded WebContentsView manager (persist:shops)
│   ├── cart-sync.ts         Idempotent cart push state machine
│   └── ipc.ts               Typed ipcMain handlers
├── preload/index.ts       Context-isolated window.bomApi bridge
└── renderer/              React UI (BOM table, candidate drawer, cart summary, modals)
tests/                     Vitest unit & renderer tests + live HTML fixtures
docs/                      Design specs, implementation plans, and UI review notes
```

## Local Data & Privacy

Workspace state, saved BOMs, learned mappings, enrichment settings, and enrichment cache are stored locally in Electron's user data directory (`%APPDATA%\bom-app`). If you configure an optional Gemini API key, it is stored only on your machine and is never committed to the repository.

## Notes

- Shop adapters parse live storefront markup and cart endpoints. If a distributor changes its website layout or cart API, update the corresponding adapter under `src/adapters/` and its fixture in `tests/adapters/fixtures/`.
- Search concurrency is rate-limited per shop (default: 2 concurrent requests, 10s timeout) to avoid overloading distributor servers.

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
