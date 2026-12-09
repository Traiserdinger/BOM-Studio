# BOMApp Desktop Application Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a single-window Windows Electron desktop app that imports/searches electronics BOMs, matches components across TheGioiIC → ICDayRoi → Điện Tử Tuyết Nga with pack-size conversion, and syncs confirmed items into real logged-in carts inside embedded browser tabs.

**Architecture:** `electron-vite` (TypeScript + React + Electron) split into four clear layers: `src/shared` (domain/IPC contracts), `src/core` (pure, testable BOM parsing, query normalization, pack-size parsing, priority matching, rate limiting, JSON persistence), `src/adapters` (isolated `ShopAdapter` implementations for TheGioiIC, ICDayRoi/Sapo, TuyetNga/Haravan), and `src/main` + `src/renderer` (`WebContentsView` persistent browser tabs on `persist:shops`, idempotent cart sync, unified BOM workspace UI).

**Tech Stack:** Electron, TypeScript, React 18, Vite (`electron-vite`), Vitest, `xlsx` (SheetJS), `cheerio`.

**Spec:** `docs/superpowers/specs/2026-12-09-bom-desktop-app-design.md`

## Global Constraints

- Target platform: Windows desktop app (Node.js v24 already installed).
- Three supported shops in default priority order: `thegioiic` (`https://www.thegioiic.com`) → `icdayroi` (`https://icdayroi.com`) → `tuyetnga` (`https://dientutuyetnga.com`).
- Single Electron window combining BOM workspace tab and 3 embedded `WebContentsView` shop tabs sharing persistent session partition `persist:shops`.
- Strictly 1 shop per BOM row (no splitting a single BOM row across multiple shops).
- Never auto-submit final checkout/order confirmation; stop at syncing carts and navigating each shop tab with items to its cart/checkout page.
- Pack-size conversion separates `bomQty`, `packSize` (default `1`), and editable `orderQty = Math.ceil(bomQty / packSize)`; cart push always sends `orderQty`.
- "Xóa giỏ cũ trên web trước khi đổ" (`clearExistingCart`) defaults to `false`.
- Max 2–3 concurrent search requests per shop with 10s timeout and light retry.
- Unconfirmed/loose matches (`needs_confirmation`) and unmatched rows (`unmatched`) must be blocked from cart push until explicitly confirmed by the user.

## Review Focus

- **Passive unit equivalence (`0.1uF` vs `100nF`, `4k7` vs `4.7k`, `SMD0402` vs `0402`)**: Normalizer and matcher treat equivalent capacitance/resistance/footprint notations as exact matches (pinned in Task 3 & Task 4).
- **Pack-size false positives (`50V`, `600W`, `0402` in product titles)**: Pack-size parser ignores electrical/package numbers and only extracts counts attached to packaging words (`con`, `cái`, `pcs`, `gói`, `dây`, `vỉ`, `combo`, `bộ`) (pinned in Task 3).
- **Retry idempotency after partial cart push failure**: When `clearExistingCart` is `false` and item 2 of 3 fails, retrying pushes only the failed item and never duplicates items 1 & 3 (pinned in Task 7).
- **Blocking unconfirmed loose matches from cart push**: A row with `matchStatus: 'needs_confirmation'` (e.g. `SMBJ5.0A` suggested for `SMBJ15A`) is skipped/reported and never sent to `addToCart` (pinned in Task 7).
- **Messy real-world BOM files**: UTF-8 BOM CSVs, blank rows, and Vietnamese headers (`Tên linh kiện`, `Kiểu chân`, `Số lượng`) parse cleanly without throwing or shifting columns (pinned in Task 2).

---

### Task 1: Project Scaffold, Git Init & Shared Domain Types

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `electron.vite.config.ts`
- Create: `vitest.config.ts`
- Create: `.gitignore`
- Create: `src/shared/types.ts`
- Test: `tests/shared/types.test.ts`

**Interfaces:**
- Produces in `src/shared/types.ts`:
  - `ShopId = 'thegioiic' | 'icdayroi' | 'tuyetnga'`
  - `MatchStatus = 'pending' | 'exact' | 'needs_confirmation' | 'unmatched'`
  - `PushStatus = 'unpushed' | 'pushed' | 'modified' | 'failed'`
  - `ProductCandidate`: `{ shop: ShopId; productId: string; variantId?: string; title: string; url: string; priceVnd: number; inStock: boolean; stockCount: number | null; packSize: number; imageUrl?: string }`
  - `BomRow`: `{ id: string; designator: string; rawName: string; value: string; footprint: string; mpn: string; query: string; bomQty: number; packSize: number; orderQty: number; matchStatus: MatchStatus; selectedProduct: ProductCandidate | null; candidatesByShop: Partial<Record<ShopId, ProductCandidate[]>>; pushStatus: PushStatus; pushError?: string; confirmedByUser: boolean }`
  - `ColumnMapping`: `{ nameCol?: string; valueCol?: string; footprintCol?: string; mpnCol?: string; qtyCol?: string; designatorCol?: string }`
  - `LearnedMapping`: `{ normalizedKey: string; shop: ShopId; productId: string; variantId?: string; title: string; url: string; packSize: number; updatedAt: string }`
  - `SavedBom`: `{ id: string; name: string; updatedAt: string; rows: BomRow[] }`
  - `ShopLoginStatus`: `Record<ShopId, boolean>`
  - `CartSyncOptions`: `{ shops?: ShopId[]; clearExistingCart: boolean }`
  - `CartSyncRowResult`: `{ rowId: string; shop: ShopId; status: 'pushed' | 'skipped_pushed' | 'blocked_unconfirmed' | 'failed'; error?: string }`
  - `CartSyncReport`: `{ results: CartSyncRowResult[]; loginRequiredShops: ShopId[]; openedCheckoutShops: ShopId[] }`
  - `BomApi` interface for `window.bomApi` preload bridge.

- [ ] **Step 1: Initialize git repo, `.gitignore`, and `package.json`**

Initialize git (`git init`) in `c:\Users\tiend\BOMApp`. Create `.gitignore` ignoring `node_modules/`, `out/`, `dist/`, `.DS_Store`. Create `package.json` with scripts (`dev`, `build`, `typecheck`, `test`) and dependencies: `react`, `react-dom`, `cheerio`, `xlsx`; devDependencies: `electron`, `electron-vite`, `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`, `@types/react`, `@types/react-dom`, `@types/node`, `electron-builder`. Run `npm install`.

- [ ] **Step 2: Create `tsconfig.json`, `electron.vite.config.ts`, and `vitest.config.ts`**

Configure strict TypeScript (`strict: true`, `moduleResolution: "bundler"`), `electron-vite` entrypoints (`src/main/index.ts`, `src/preload/index.ts`, `src/renderer/index.html`), and `vitest` with `tests/**/*.test.ts`.

- [ ] **Step 3: Create `src/shared/types.ts` and smoke test `tests/shared/types.test.ts`**

Define all types listed in `Interfaces` plus `DEFAULT_SHOP_PRIORITY: readonly ShopId[] = ['thegioiic', 'icdayroi', 'tuyetnga']`. Write `tests/shared/types.test.ts` asserting `DEFAULT_SHOP_PRIORITY` equals `['thegioiic', 'icdayroi', 'tuyetnga']`.

- [ ] **Step 4: Verify tests and typecheck pass**

Run: `npm test` and `npm run typecheck`
Expected: PASS (1 test file, 0 type errors).

- [ ] **Step 5: Commit**

```bash
git add .gitignore package.json package-lock.json tsconfig.json electron.vite.config.ts vitest.config.ts src/shared/types.ts tests/shared/types.test.ts docs/superpowers/
git commit -m "chore: scaffold electron-vite project and shared BOM domain types"
```

---

### Task 2: BOM File Parser (`.xlsx` / `.csv`)

**Files:**
- Create: `src/core/bom-parser.ts`
- Test: `tests/core/bom-parser.test.ts`

**Interfaces:**
- Consumes: `BomRow`, `ColumnMapping` from `src/shared/types.ts`
- Produces in `src/core/bom-parser.ts`:
  - `ParsedSheet`: `{ headers: string[]; rawRows: Record<string, string>[]; detectedMapping: ColumnMapping; needsManualMapping: boolean }`
  - `parseBomBuffer(buffer: Buffer, fileName: string): ParsedSheet`
  - `detectColumnMapping(headers: string[]): { mapping: ColumnMapping; needsManualMapping: boolean }`
  - `buildBomRows(rawRows: Record<string, string>[], mapping: ColumnMapping): BomRow[]`

- [ ] **Step 1: Write failing tests in `tests/core/bom-parser.test.ts`**

Test cases:
- `test_parses_standard_kicad_csv`: CSV with `Designator,Value,Footprint,MPN,Quantity` produces accurate `BomRow[]` with `query` built from `mpn || (value + footprint)`, `bomQty`, `orderQty === bomQty`, `packSize: 1`, `matchStatus: 'pending'`, `pushStatus: 'unpushed'`.
- `test_parses_utf8_bom_and_vietnamese_headers`: CSV starting with `\uFEFF` and headers `STT,Tên linh kiện,Kiểu chân,Số lượng`, including blank spacer rows, strips UTF-8 BOM, skips blank rows, and detects `nameCol`, `footprintCol`, `qtyCol`.
- `test_parses_xlsx_workbook_buffer`: In-memory `xlsx` workbook buffer with Altium-style headers (`Comment`, `Footprint`, `Qty`, `Designator`) parses cleanly.
- `test_flags_ambiguous_headers_for_manual_mapping`: Headers `ColA,ColB,ColC` return `needsManualMapping: true`; calling `buildBomRows` with an explicit `ColumnMapping` succeeds.
- `test_defaults_invalid_or_missing_qty_to_1`: Missing or non-numeric qty defaults to `bomQty: 1`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/bom-parser.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/core/bom-parser.ts`**

Use `xlsx` (`XLSX.read(buffer, { type: 'buffer' })`) to read `.xlsx`/`.xls`/`.csv`. Strip leading `\uFEFF` on UTF-8 BOM CSVs. Normalize header strings (lowercase, remove Vietnamese accents for matching) to match English + Vietnamese aliases (`value`/`comment`/`ten linh kien`/`linh kien`, `footprint`/`package`/`kieu chan`/`vo`, `mpn`/`part number`/`ma linh kien`, `qty`/`quantity`/`so luong`/`sl`, `designator`/`ref`/`ky hieu`). Skip rows where all mapped identifier fields are empty.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/core/bom-parser.test.ts`
Expected: PASS (all 5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/bom-parser.ts tests/core/bom-parser.test.ts
git commit -m "feat(core): add xlsx/csv BOM parser with auto column detection"
```

---

### Task 3: Query Normalizer & Pack-Size Parser

**Files:**
- Create: `src/core/query-normalizer.ts`
- Test: `tests/core/query-normalizer.test.ts`

**Interfaces:**
- Produces in `src/core/query-normalizer.ts`:
  - `NormalizedQueryPlan`: `{ kind: 'passive' | 'ic' | 'generic'; normalizedKey: string; valueToken?: string; canonicalValue?: string; footprint?: string; mpn?: string; queries: string[] }`
  - `buildQueryPlan(input: { rawName?: string; value?: string; footprint?: string; mpn?: string; query?: string }): NormalizedQueryPlan`
  - `canonicalizePassiveValue(raw: string): string | null` (e.g., `0.1uF` -> `100nf`, `100n` -> `100nf`, `4k7` -> `4.7k`, `100R` -> `100r`, `10kΩ` -> `10k`)
  - `extractFootprint(text: string): string | null` (e.g., `SMD0402`, `R0402`, `0402`, `0603`, `0805`, `1206`, `SOT-23`, `SOP-8`)
  - `parsePackSize(title: string): number`
  - `calcOrderQty(bomQty: number, packSize: number): number`

- [ ] **Step 1: Write failing tests in `tests/core/query-normalizer.test.ts`**

Test cases:
- `test_passive_query_generates_normalized_and_equivalent_fallbacks`: `100nf 0402` -> `kind: 'passive'`, `canonicalValue: '100nf'`, `footprint: '0402'`, `queries` includes `'100nF 0402'` and `'0.1uF 0402'`. `0.1uF SMD0402` produces the same `normalizedKey` and `canonicalValue: '100nf'`.
- `test_resistor_shorthand_canonicalization`: `4k7 0603` and `4.7kΩ 0603` both canonicalize to `canonicalValue: '4.7k'`, `footprint: '0603'`.
- `test_ic_mpn_generates_suffix_stripped_and_prefix_fallbacks`: `SMBJ15A-TR` -> `kind: 'ic'`, `mpn: 'SMBJ15A-TR'`, `queries` starts with `['SMBJ15A-TR', 'SMBJ15A', 'SMBJ15', 'SMBJ']`.
- `test_pack_size_parser_extracts_valid_pack_units`:
  - `'Tụ dán 0402 100nF 50V (gói 100 con)'` -> `100`
  - `'Điện trở dán 0603 10K dây 50 cái'` -> `50`
  - `'Combo 20 tụ gốm 100nF'` -> `20`
  - `'Tụ 0402 100nF 10pcs'` -> `10`
- `test_pack_size_parser_ignores_voltage_wattage_and_footprint`:
  - `'Diode TVS SMBJ15A 15V 600W DO-214AA'` -> `1`
  - `'Tụ dán 0402 100nF 50V X7R'` -> `1`
- `test_calc_order_qty_rounds_up_by_pack_size`: `calcOrderQty(20, 100) === 1`, `calcOrderQty(120, 100) === 2`, `calcOrderQty(5, 1) === 5`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/query-normalizer.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/core/query-normalizer.ts`**

Implement passive value canonicalization (capacitance `pF`/`nF`/`uF`, resistance `R`/`Ω`/`k`/`M`, inductance `nH`/`uH`/`mH`), footprint extraction, IC MPN reel-suffix stripping (`-TR`, `T/R`, `-E3`, `TR7`, etc.) + prefix fallbacks, and strict regex pack-size extraction bound to packaging words (`con`, `cái`, `chiếc`, `pcs`, `gói`, `dây`, `vỉ`, `combo`, `bộ`, `cặp`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/core/query-normalizer.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/query-normalizer.ts tests/core/query-normalizer.test.ts
git commit -m "feat(core): add query normalizer and pack-size parser"
```

---

### Task 4: Rate Limiter & Shop Priority Matcher Engine

**Files:**
- Create: `src/core/rate-limiter.ts`
- Create: `src/core/matcher.ts`
- Test: `tests/core/rate-limiter.test.ts`
- Test: `tests/core/matcher.test.ts`

**Interfaces:**
- Consumes: `ShopId`, `BomRow`, `ProductCandidate`, `LearnedMapping`, `DEFAULT_SHOP_PRIORITY` from `src/shared/types.ts`; `buildQueryPlan`, `canonicalizePassiveValue`, `extractFootprint`, `calcOrderQty` from `src/core/query-normalizer.ts`.
- Produces in `src/core/rate-limiter.ts`:
  - `ShopRateLimiter`: `constructor(opts?: { maxConcurrency?: number; timeoutMs?: number; maxRetries?: number })`, `run<T>(shop: ShopId, fn: (signal: AbortSignal) => Promise<T>): Promise<T>`
- Produces in `src/core/matcher.ts`:
  - `SearchFn = (shop: ShopId, query: string) => Promise<ProductCandidate[]>`
  - `evaluateCandidate(plan: NormalizedQueryPlan, candidate: ProductCandidate, bomQty: number): { confidence: 'exact' | 'loose' | 'none'; sufficientStock: boolean; orderQty: number }`
  - `matchBomRow(row: BomRow, deps: { search: SearchFn; priority?: readonly ShopId[]; learnedMappings?: Record<string, LearnedMapping> }): Promise<BomRow>`

- [ ] **Step 1: Write failing tests in `tests/core/rate-limiter.test.ts` and `tests/core/matcher.test.ts`**

`rate-limiter.test.ts`:
- `test_enforces_max_concurrency_per_shop`: Firing 6 tasks on `thegioiic` with `maxConcurrency: 2` never exceeds 2 active simultaneously.
- `test_retries_transient_error_and_respects_timeout`: Fails once then succeeds on retry; slow call past `timeoutMs` rejects with timeout error.

`matcher.test.ts`:
- `test_prefers_thegioiic_and_stops_early_on_exact_match`: When `thegioiic` returns an exact in-stock match for `100nF 0402` (including title `'Tụ dán 0402 0.1uF gói 100 con'`), `icdayroi` and `tuyetnga` are never called, `matchStatus === 'exact'`, `packSize === 100`, `orderQty === 1` (for `bomQty: 20`).
- `test_falls_back_when_thegioiic_has_insufficient_stock`: BOM needs `50`, `thegioiic` has `stockCount: 12` (`packSize: 1`), `icdayroi` has `stockCount: 200` -> selects `icdayroi` with `matchStatus: 'exact'`.
- `test_loose_match_on_thegioiic_does_not_stop_fallback`: Searching `SMBJ15A`, `thegioiic` returns only `SMBJ5.0A` (loose), `icdayroi` returns exact `SMBJ15A` -> selects `icdayroi` (`matchStatus: 'exact'`).
- `test_only_loose_candidates_marks_needs_confirmation`: Searching `SMBJ15A`, all shops only return `SMBJ5.0A` -> `matchStatus: 'needs_confirmation'`, `confirmedByUser: false`, `selectedProduct` set to best loose candidate for preview (blocked from push).
- `test_learned_mapping_takes_priority_when_in_stock`: Existing `LearnedMapping` for `normalizedKey` auto-selects that exact product as `matchStatus: 'exact'` when still in stock.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/core/rate-limiter.test.ts tests/core/matcher.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/core/rate-limiter.ts` and `src/core/matcher.ts`**

`ShopRateLimiter`: per-shop FIFO queue limiting active promises to `maxConcurrency` (default `2`), wrapping each call in `AbortController` timeout (default `10_000` ms) with `maxRetries` (default `1`) on network/timeout errors.
`matcher.ts`: `evaluateCandidate` verifies exact passive value + footprint (using `canonicalizePassiveValue` + `extractFootprint`) or exact IC MPN (case-insensitive boundary match), computes `orderQty = calcOrderQty(bomQty, candidate.packSize)`, and checks `candidate.inStock && (candidate.stockCount === null || candidate.stockCount >= orderQty)`. `matchBomRow` runs queries in fallback order per shop across `priority`, stopping early only on `exact` + `sufficientStock`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/core/rate-limiter.test.ts tests/core/matcher.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/rate-limiter.ts src/core/matcher.ts tests/core/rate-limiter.test.ts tests/core/matcher.test.ts
git commit -m "feat(core): add per-shop rate limiter and priority BOM matcher"
```

---

### Task 5: Local Persistence (Workspace Auto-Save, Recent BOMs & Learned Mappings)

**Files:**
- Create: `src/core/storage.ts`
- Test: `tests/core/storage.test.ts`

**Interfaces:**
- Consumes: `BomRow`, `SavedBom`, `LearnedMapping`, `ShopId` from `src/shared/types.ts`
- Produces in `src/core/storage.ts`:
  - `LocalStore` class (`constructor(baseDir: string)`):
    - `loadWorkspace(): BomRow[]`
    - `saveWorkspace(rows: BomRow[]): void`
    - `listSavedBoms(): SavedBom[]`
    - `saveBomProject(name: string, rows: BomRow[], id?: string): SavedBom`
    - `deleteSavedBom(id: string): void`
    - `loadLearnedMappings(): Record<string, LearnedMapping>`
    - `upsertLearnedMapping(mapping: LearnedMapping): void`
    - `deleteLearnedMapping(normalizedKey: string): void`

- [ ] **Step 1: Write failing tests in `tests/core/storage.test.ts`**

Test cases (using `os.tmpdir()` unique folder per test):
- `test_saves_and_loads_current_workspace`
- `test_saves_lists_updates_and_deletes_named_boms`
- `test_upserts_and_deletes_learned_mappings`
- `test_recovers_gracefully_from_corrupt_json_file`: Corrupt file returns safe empty default instead of crashing.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/storage.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/core/storage.ts`**

Use atomic write (`writeFileSync` to `.tmp` then `renameSync`) for `workspace.json`, `saved-boms.json`, and `learned-mappings.json` inside `baseDir`. Wrap JSON reads in `try/catch` returning empty defaults on `ENOENT` or parse failure.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/core/storage.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/storage.ts tests/core/storage.test.ts
git commit -m "feat(core): add atomic JSON local storage for workspace, BOM history, and mappings"
```

---

### Task 6: Three Shop Adapters (`thegioiic`, `icdayroi`, `tuyetnga`)

**Files:**
- Create: `src/adapters/types.ts`
- Create: `src/adapters/thegioiic.ts`
- Create: `src/adapters/icdayroi.ts`
- Create: `src/adapters/tuyetnga.ts`
- Create: `src/adapters/index.ts`
- Create: `tests/adapters/fixtures/thegioiic-search.html`
- Create: `tests/adapters/fixtures/icdayroi-search.html`
- Create: `tests/adapters/fixtures/tuyetnga-search.html`
- Test: `tests/adapters/thegioiic.test.ts`
- Test: `tests/adapters/icdayroi.test.ts`
- Test: `tests/adapters/tuyetnga.test.ts`

**Interfaces:**
- Consumes: `ShopId`, `ProductCandidate` from `src/shared/types.ts`; `parsePackSize` from `src/core/query-normalizer.ts`.
- Produces in `src/adapters/types.ts`:
  - `CartActionContext`: `{ executeJs<T>(script: string): Promise<T>; navigate(url: string): Promise<void>; getUrl(): string }`
  - `ShopAdapter`: `{ shop: ShopId; displayName: string; baseUrl: string; cartUrl: string; checkoutUrl: string; search(query: string, signal?: AbortSignal): Promise<ProductCandidate[]>; parseSearchHtml(html: string): ProductCandidate[]; checkLogin(ctx: CartActionContext): Promise<boolean>; clearCart(ctx: CartActionContext): Promise<void>; addToCart(ctx: CartActionContext, product: ProductCandidate, quantity: number): Promise<void> }`
- Produces in `src/adapters/index.ts`:
  - `getShopAdapter(shop: ShopId): ShopAdapter`
  - `getAllShopAdapters(): ShopAdapter[]`

- [ ] **Step 1: Capture real search HTML fixtures & verify live selectors/cart endpoints**

Fetch live search pages for `SMBJ15A` and `100nF 0402` from `thegioiic.com`, `icdayroi.com`, and `dientutuyetnga.com` (and inspect one product page per shop to confirm exact `variantId` / cart add endpoint). Save trimmed representative HTML snippets to `tests/adapters/fixtures/{thegioiic,icdayroi,tuyetnga}-search.html`.

- [ ] **Step 2: Write failing tests for all 3 adapters**

In `tests/adapters/{thegioiic,icdayroi,tuyetnga}.test.ts`:
- `test_parses_search_html_fixture`: Asserts parsed `ProductCandidate[]` has non-empty `title`, numeric `priceVnd > 0`, absolute `url`, `productId`, `inStock`, `packSize >= 1`.
- `test_add_to_cart_invokes_expected_shop_script`: Mocked `CartActionContext` verifies `executeJs` receives the shop's cart add call with exact `productId`/`variantId` and `quantity`.
- `test_clear_cart_and_check_login`: Verifies `clearCart` and `checkLogin` invoke expected DOM/API checks on mocked `CartActionContext`.

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run tests/adapters/`
Expected: FAIL.

- [ ] **Step 4: Implement `src/adapters/types.ts`, `thegioiic.ts`, `icdayroi.ts`, `tuyetnga.ts`, and `index.ts`**

- `icdayroi.ts` (Sapo): parse search cards with `cheerio`, resolve `variantId` (from search card or product `.json`/page if missing), `addToCart` calls `fetch('/cart/add.js', ...)` inside `ctx.executeJs`, `clearCart` calls `/cart/clear.js`.
- `tuyetnga.ts` (Haravan): parse search cards with `cheerio`, resolve `variantId`, `addToCart` calls `fetch('/cart/add.js', ...)` inside `ctx.executeJs`, `clearCart` calls `/cart/clear.js`.
- `thegioiic.ts` (Next.js): parse product items from SSR HTML / `__next_f` payload with `cheerio`/JSON extraction, `addToCart` executes verified cart endpoint or product-page add flow inside `ctx.executeJs` using the logged-in session.
- Attach `parsePackSize(title)` to every returned `ProductCandidate`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/adapters/`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/adapters/ tests/adapters/
git commit -m "feat(adapters): implement search parsers and cart adapters for thegioiic, icdayroi, and tuyetnga"
```

---

### Task 7: Electron Main Process, Embedded `WebContentsView` Manager, Idempotent Cart Sync & IPC

**Files:**
- Create: `src/main/cart-sync.ts`
- Create: `src/main/shop-views.ts`
- Create: `src/main/ipc.ts`
- Create: `src/main/index.ts`
- Create: `src/preload/index.ts`
- Test: `tests/main/cart-sync.test.ts`

**Interfaces:**
- Consumes: `BomRow`, `ShopId`, `CartSyncOptions`, `CartSyncReport`, `BomApi` from `src/shared/types.ts`; `ShopAdapter`, `CartActionContext` from `src/adapters/types.ts`; `LocalStore` from `src/core/storage.ts`; `ShopRateLimiter`, `matchBomRow` from `src/core/`.
- Produces in `src/main/cart-sync.ts`:
  - `syncCartsToShops(rows: BomRow[], options: CartSyncOptions, deps: { getAdapter(shop: ShopId): ShopAdapter; getContext(shop: ShopId): Promise<CartActionContext>; onProgress?: (progress: { shop: ShopId; rowId: string; index: number; total: number; status: string }) => void }): Promise<{ updatedRows: BomRow[]; report: CartSyncReport }>`
- Produces in `src/main/shop-views.ts`:
  - `ShopViewManager` managing 3 `WebContentsView` instances with `partition: 'persist:shops'`, `setActiveTab(tab: 'bom' | ShopId)`, `resize(bounds)`, `getContext(shop: ShopId)`, `checkAllLoginStatuses()`.

- [ ] **Step 1: Write failing tests in `tests/main/cart-sync.test.ts`**

Test cases:
- `test_blocks_unconfirmed_and_unmatched_rows_from_cart_push`: Row with `matchStatus: 'needs_confirmation'` and `confirmedByUser: false` is reported as `blocked_unconfirmed` and `adapter.addToCart` is NOT called for it.
- `test_retry_after_partial_failure_only_pushes_failed_rows`: With `clearExistingCart: false`, 3 rows where row 1 & 3 are `pushed` and row 2 is `failed` -> only row 2 is sent to `addToCart` with `row.orderQty`; rows 1 & 3 return `skipped_pushed`.
- `test_clear_existing_cart_flag_clears_and_pushes_all_confirmed_rows`: With `clearExistingCart: true`, calls `adapter.clearCart` once per target shop and pushes all confirmed rows (even previously `pushed`).
- `test_aborts_shop_when_not_logged_in`: If `checkLogin` returns `false`, shop is added to `loginRequiredShops`, `addToCart` is not called for that shop.
- `test_navigates_to_cart_url_after_successful_push`: Shops with pushed items navigate to `adapter.cartUrl` and appear in `openedCheckoutShops`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/main/cart-sync.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/main/cart-sync.ts`**

Implement the idempotent per-row state machine (`unpushed` / `pushed` / `modified` / `failed`), login pre-check, optional `clearCart`, progress callbacks, and post-push navigation to `adapter.cartUrl`.

- [ ] **Step 4: Run `cart-sync` tests to verify they pass**

Run: `npx vitest run tests/main/cart-sync.test.ts`
Expected: PASS.

- [ ] **Step 5: Implement `src/main/shop-views.ts`, `src/main/ipc.ts`, `src/main/index.ts`, and `src/preload/index.ts`**

- `shop-views.ts`: Create 3 `WebContentsView` instances with `webPreferences: { partition: 'persist:shops' }`, attach/detach or hide/show below the top tab bar (fixed 48px header height), resize on window resize.
- `ipc.ts`: Register IPC handlers for `bom:importFile` (Electron `dialog.showOpenDialog`), `bom:parseWithMapping`, `bom:searchAll`, `bom:searchRow`, `bom:searchShopCandidates`, `bom:saveWorkspace`, `bom:loadWorkspace`, `bom:history:*`, `bom:mappings:*`, `shops:switchTab`, `shops:checkLogins`, `cart:sync`.
- `preload/index.ts`: Expose typed `window.bomApi` via `contextBridge.exposeInMainWorld`.

- [ ] **Step 6: Verify typecheck and all tests pass**

Run: `npm run typecheck` and `npm test`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/main/ src/preload/ tests/main/cart-sync.test.ts
git commit -m "feat(main): add Electron WebContentsView manager, idempotent cart sync, and IPC bridge"
```

---

### Task 8: React Desktop UI & Production Build Verification

**Files:**
- Create: `src/renderer/index.html`
- Create: `src/renderer/main.tsx`
- Create: `src/renderer/styles.css`
- Create: `src/renderer/App.tsx`
- Create: `src/renderer/components/TopTabBar.tsx`
- Create: `src/renderer/components/Toolbar.tsx`
- Create: `src/renderer/components/BomTable.tsx`
- Create: `src/renderer/components/CandidateDrawer.tsx`
- Create: `src/renderer/components/CartSummaryPanel.tsx`
- Create: `src/renderer/components/ColumnMappingModal.tsx`
- Create: `src/renderer/components/HistoryAndMappingsModal.tsx`

**Interfaces:**
- Consumes: `window.bomApi` (`BomApi`) and all shared types from `src/shared/types.ts`.
- Produces: Complete single-window desktop UI matching the spec wireframe and workflows.

- [ ] **Step 1: Implement `src/renderer/index.html`, `main.tsx`, `styles.css`, and `TopTabBar.tsx`**

Top 48px tab bar with `[Soạn BOM]`, `[TheGioiIC (N) ●]`, `[ICDayRoi (N) ●]`, `[Tuyết Nga (N) ●]` plus a refresh-login button. Switching tabs calls `window.bomApi.switchTab(tab)`.

- [ ] **Step 2: Implement `Toolbar.tsx`, `BomTable.tsx`, and `CandidateDrawer.tsx`**

- `Toolbar`: Import BOM button, quick manual add (`query` + `qty`), "Tìm tự động toàn bộ BOM" button, "BOM gần đây & Mapping" button.
- `BomTable`: Displays row #, raw BOM info, editable search query + re-search button, `SL BOM` (`bomQty`), `Quy cách` (`packSize`), editable `SL đặt` (`orderQty`), matched shop + product + price + stock badge + status pill (`Khớp chắc chắn` / `Cần xác nhận` / `Không tìm thấy`), push status badge (`Chưa đổ` / `Đã đổ` / `Lỗi`), and delete row button. Editing `orderQty` or swapping product on a `pushed` row transitions `pushStatus` to `modified`; picking a candidate records a learned mapping.
- `CandidateDrawer`: Opens on row click, lists candidates across TheGioiIC / ICDayRoi / Tuyết Nga (with button to load secondary shops on demand if not yet searched), lets user pick/confirm any candidate in 1 click.

- [ ] **Step 3: Implement `CartSummaryPanel.tsx`, `ColumnMappingModal.tsx`, `HistoryAndMappingsModal.tsx`, and wire `App.tsx`**

- `CartSummaryPanel`: Grouped sub-carts for TheGioiIC, ICDayRoi, Tuyết Nga (item count, subtotal VND, unconfirmed/missing warning count), `"Xóa giỏ cũ trên web trước khi đổ"` checkbox (default `false`), per-shop "Đổ giỏ & Mở thanh toán" buttons, global "Đổ giỏ lên 3 web" CTA, and live sync progress/report display (with one-click jump to any shop tab requiring login).
- `ColumnMappingModal`: Appears when `needsManualMapping` is `true` after file import.
- `HistoryAndMappingsModal`: Save current BOM by name, reopen recent BOMs (with "Làm mới giá & tồn kho" action), view/delete learned mappings.
- `App.tsx`: Loads workspace & login statuses on mount, auto-saves workspace on row mutations.

- [ ] **Step 4: Run full verification suite (`typecheck`, `test`, `build`)**

Run:
```bash
npm run typecheck
npm test
npm run build
```
Expected: 0 TypeScript errors, all Vitest suites PASS, `electron-vite build` succeeds cleanly producing `out/main`, `out/preload`, and `out/renderer`.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/
git commit -m "feat(renderer): build BOM workspace, candidate picker, and 3-shop cart sync UI"
```
