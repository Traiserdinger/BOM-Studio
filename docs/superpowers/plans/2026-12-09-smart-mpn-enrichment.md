# Smart MPN/Footprint Enrichment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** Automatically resolve CAD/SnapEDA/Ultra Librarian footprints & MPNs (e.g. `cap_eeefk1e221p`, `CAP_EEEFP1V331AP`, `DIOM6959X245N`, `JST_SM05B-SRSS-TBLFSN`) into physical specs (`SMD/THT`, voltage, `DxL` dimensions, package) via a 2-tier offline + public web + optional Gemini enricher with local cache, and polish the BOM table UI.

**Architecture:** Extend `src/shared/types.ts` and `LocalStore` (`src/core/storage.ts`) for `EnrichedSpec`, `EnrichmentSettings`, and `enrichment-cache.json`; add `src/core/spec-enricher.ts` and wire it into `matchBomRow` + `src/main/ipc.ts` + `src/preload/index.ts`; update `BomTable.tsx`, `styles.css`, and `HistoryAndMappingsModal.tsx`.

**Tech Stack:** Electron, TypeScript, React 18, Vitest, Node 24 native `fetch`.

**Spec:** `docs/superpowers/specs/2026-12-09-smart-mpn-enrichment-design.md`

## Global Constraints
- Offline Tier 1 runs synchronously with zero network latency; Tier 2A (public web) and Tier 2B (optional Gemini API) are cached in `enrichment-cache.json` and fail gracefully (6s timeout) without blocking shop search.
- Never require an API key for default operation (`enableWebLookup: true`, `geminiApiKey: ''`).
- Preserve all existing 50 unit tests and global BOMApp safety rules.

---

### Task 1: Enriched Spec Types, Cache & Settings Storage

**Files:**
- Modify: `src/shared/types.ts`
- Modify: `src/core/storage.ts`
- Modify: `tests/core/storage.test.ts`

**Interfaces:**
- Produces in `src/shared/types.ts`:
  - `EnrichedSpec`: `{ componentType?: string; mounting?: 'SMD' | 'THT'; value?: string; voltage?: string; dimensions?: string; packageName?: string; shopQueries: string[]; source: 'offline' | 'web' | 'gemini'; updatedAt: string }`
  - `EnrichmentSettings`: `{ enableWebLookup: boolean; geminiApiKey: string }`
  - `BomRow.enrichedSpec?: EnrichedSpec`
  - `BomApi` additions: `getEnrichmentSettings(): Promise<EnrichmentSettings>`, `saveEnrichmentSettings(settings: EnrichmentSettings): Promise<EnrichmentSettings>`, `clearEnrichmentCache(): Promise<void>`
- Produces in `src/core/storage.ts` (`LocalStore`):
  - `loadEnrichmentSettings(): EnrichmentSettings`
  - `saveEnrichmentSettings(settings: EnrichmentSettings): void`
  - `loadEnrichmentCache(): Record<string, EnrichedSpec>`
  - `upsertEnrichmentCache(key: string, spec: EnrichedSpec): void`
  - `clearEnrichmentCache(): void`

---

### Task 2: Two-Tier Smart MPN/Footprint Enricher, Matcher & IPC Integration

**Files:**
- Create: `src/core/spec-enricher.ts`
- Modify: `src/core/matcher.ts`
- Modify: `src/main/ipc.ts`
- Modify: `src/preload/index.ts`
- Create: `tests/core/spec-enricher.test.ts`
- Modify: `tests/core/matcher.test.ts`

**Interfaces:**
- Produces in `src/core/spec-enricher.ts`:
  - `decodeOfflineSpec(input: { value?: string; footprint?: string; mpn?: string; rawName?: string; query?: string }): EnrichedSpec | null`
  - `enrichBomRowSpec(row: BomRow, deps: { settings: EnrichmentSettings; cache: Record<string, EnrichedSpec>; saveCache?: (key: string, spec: EnrichedSpec) => void; fetchFn?: typeof fetch }): Promise<EnrichedSpec | null>`

---

### Task 3: UI Polish (Wider Query Column, Spec Chips, Lookup Settings Tab) & Build Verification

**Files:**
- Modify: `src/renderer/styles.css`
- Modify: `src/renderer/components/BomTable.tsx`
- Modify: `src/renderer/components/HistoryAndMappingsModal.tsx`
- Modify: `src/renderer/App.tsx`
