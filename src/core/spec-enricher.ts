import type { BomRow, EnrichedSpec, EnrichmentSettings } from '../shared/types'
import { extractFootprint } from './query-normalizer'

export interface SpecDecodeInput {
  value?: string
  footprint?: string
  mpn?: string
  rawName?: string
  query?: string
}

export interface EnrichRowDeps {
  settings: EnrichmentSettings
  cache: Record<string, EnrichedSpec>
  saveCache?: (key: string, spec: EnrichedSpec) => void
  fetchFn?: typeof fetch
}

const NETWORK_TIMEOUT_MS = 6000

const PANASONIC_VOLTAGE_CODES: Record<string, string> = {
  '0J': '6.3V',
  '1A': '10V',
  '1C': '16V',
  '1E': '25V',
  '1V': '35V',
  '1H': '50V',
  '1J': '63V',
  '2A': '100V'
}

const PANASONIC_KNOWN_DIMENSIONS: Record<string, string> = {
  '1E221P': '8x10.2',
  '1V331AP': '10x10.5',
  '1C221P': '8x10.2',
  '1E101P': '6.3x7.7',
  '1V101P': '8x10.2',
  '1H101P': '10x10.2'
}

const PANASONIC_EEE_RE =
  /(?:^|[^A-Za-z0-9])(?:cap[_-]?)?eee[-_]?([A-Z]{2})(0J|1A|1C|1E|1V|1H|1J|2A)(\d{3})([A-Z]{0,3})(?=$|[^A-Za-z0-9])/i

const IPC_DIOM_SMC_RE = /(?:^|[^A-Za-z0-9])DIOM(?:68|69)\d+X\d+[A-Z]?(?=$|[^A-Za-z0-9])/i
const IPC_DIOM_SMB_RE = /(?:^|[^A-Za-z0-9])DIOM(?:52|53)\d+X\d+[A-Z]?(?=$|[^A-Za-z0-9])/i
const IPC_INDPM_RE = /(?:^|[^A-Za-z0-9])INDPM(\d{3})(\d{3})X\d+[A-Z]?(?=$|[^A-Za-z0-9])/i
const IPC_FUSC_2410_RE = /(?:^|[^A-Za-z0-9])FUSC6125(?:X\d+[A-Z]?)?(?=$|[^A-Za-z0-9])/i
const JST_SH_RE = /(?:^|[^A-Za-z0-9])(?:JST[_-]?)?SM(\d{2})B[-_]?SRSS(?:[A-Za-z0-9_-]*)?(?=$|[^A-Za-z0-9])/i
const AMASS_XT_RE =
  /(?:^|[^A-Za-z0-9])(?:amass[_-]?)?(XT(?:30|60))(?:[A-Za-z0-9_-]*)?(?=$|[^A-Za-z0-9])/i

const RAW_CAD_PREFIX_RE =
  /^(?:cap_|res_|ind_|diom|indpm|fusc|capae|jst_|amass_|con_|hdr_|conn_)/i

function dedupeStrings(items: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of items) {
    const clean = item.replace(/\s+/g, ' ').trim()
    if (!clean) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(clean)
  }
  return out
}

function formatMm(tenths: string): string {
  const num = Number.parseInt(tenths, 10) / 10
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)))
}

function decodeCapacitanceCode(code: string): string | undefined {
  if (!/^\d{3}$/.test(code)) return undefined
  const sig = Number.parseInt(code.slice(0, 2), 10)
  const exp = Number.parseInt(code[2], 10)
  const uf = sig * 10 ** exp
  if (!Number.isFinite(uf) || uf <= 0) return undefined
  return `${uf}uF`
}

function normalizeDisplayValue(raw?: string): string | undefined {
  const trimmed = raw?.trim()
  if (!trimmed) return undefined
  return trimmed.replace(/\s+(?=(?:pF|nF|uF|µF|μF|mF|nH|uH|µH|μH|mH|V|A|W|R|k|M|Ω)\b)/i, '')
}

function buildProgressiveShopQueries(spec: {
  componentType?: string
  mounting?: 'SMD' | 'THT'
  value?: string
  voltage?: string
  dimensions?: string
  packageName?: string
  shopQueries?: string[]
}): string[] {
  const queries: string[] = []
  const typeLower = spec.componentType?.trim().toLowerCase()
  const mount = spec.mounting
  const val = spec.value?.trim()
  const volt = spec.voltage?.trim()
  const dims = spec.dimensions?.trim()
  const pkg = spec.packageName?.trim()

  if (typeLower === 'tụ nhôm') {
    const prefix = mount ? `tụ nhôm ${mount}` : 'tụ nhôm'
    if (val && volt && dims) queries.push(`${prefix} ${val} ${volt} ${dims}`)
    if (val && volt) queries.push(`${prefix} ${val} ${volt}`)
    if (val && volt && mount) queries.push(`${val} ${volt} ${mount}`)
    if (val) queries.push(`${prefix} ${val}`)
    if (val && mount) queries.push(`${val} ${mount}`)
    if (val && volt) queries.push(`${val} ${volt}`)
  } else if (typeLower === 'cuộn cảm') {
    const prefix = mount ? `cuộn cảm dán ${mount}` : 'cuộn cảm'
    if (val && dims) {
      queries.push(`${prefix} ${val} ${dims}`)
      queries.push(`cuộn cảm ${mount ?? ''} ${val} ${dims}`)
      queries.push(`${val} ${dims}`)
    }
    if (val) {
      queries.push(`${prefix} ${val}`)
      if (mount) queries.push(`${val} ${mount}`)
    }
    if (dims) {
      queries.push(`${prefix} ${dims}`)
      queries.push(`cuộn cảm ${dims}`)
    }
  } else if (typeLower === 'cầu chì') {
    const prefix = mount ? `cầu chì dán ${mount}` : 'cầu chì'
    if (pkg && val) {
      queries.push(`${prefix} ${pkg} ${val}`)
      queries.push(`cầu chì ${pkg} ${val}`)
    }
    if (pkg) {
      queries.push(`${prefix} ${pkg}`)
      queries.push(`cầu chì ${pkg}`)
    }
    if (val && mount) queries.push(`cầu chì ${mount} ${val}`)
  } else if (typeLower === 'diode') {
    const alias = pkg === 'SMC' ? 'DO-214AB' : pkg === 'SMB' ? 'DO-214AA' : undefined
    if (val && pkg) queries.push(`${val} ${pkg}`)
    if (val && alias) queries.push(`${val} ${alias}`)
    if (val) queries.push(val)
    if (pkg) queries.push(`Diode ${pkg}${mount ? ` ${mount}` : ''}`)
    if (alias) queries.push(`Diode ${alias}`)
    if (pkg) queries.push(pkg)
  } else if (pkg || val) {
    const parts = [spec.componentType, mount, val, volt, dims, pkg].filter(Boolean)
    if (parts.length > 0) queries.push(parts.join(' '))
    const compact = [val, volt, pkg ?? dims, mount].filter(Boolean)
    if (compact.length > 0) queries.push(compact.join(' '))
    if (pkg) queries.push(pkg)
  }

  if (spec.shopQueries && spec.shopQueries.length > 0) {
    queries.push(...spec.shopQueries)
  }

  return dedupeStrings(queries)
}

export function decodeOfflineSpec(input: SpecDecodeInput): EnrichedSpec | null {
  const combined = [input.mpn, input.footprint, input.value, input.rawName, input.query]
    .filter((s): s is string => Boolean(s && s.trim()))
    .join(' ')
  if (!combined) return null

  const now = new Date().toISOString()

  // 1. Panasonic SMD aluminum electrolytic caps (EEE-FK / EEE-FP / EEE-FC / EEE-FT / EEE-HA...)
  const panasonicMatch = combined.match(PANASONIC_EEE_RE)
  if (panasonicMatch) {
    const voltageCode = panasonicMatch[2].toUpperCase()
    const capCode = panasonicMatch[3]
    const suffix = panasonicMatch[4].toUpperCase()
    const voltage = PANASONIC_VOLTAGE_CODES[voltageCode]
    const value = decodeCapacitanceCode(capCode) ?? normalizeDisplayValue(input.value)
    const lookupKey = `${voltageCode}${capCode}${suffix}`
    const dimensions = PANASONIC_KNOWN_DIMENSIONS[lookupKey]

    const base = {
      componentType: 'Tụ nhôm',
      mounting: 'SMD' as const,
      ...(value ? { value } : {}),
      ...(voltage ? { voltage } : {}),
      ...(dimensions ? { dimensions } : {})
    }

    return {
      ...base,
      shopQueries: buildProgressiveShopQueries(base),
      source: 'offline',
      updatedAt: now
    }
  }

  // 2. Common connectors: JST SH (SMxxB-SRSS)
  const jstMatch = combined.match(JST_SH_RE)
  if (jstMatch) {
    const pins = Number.parseInt(jstMatch[1], 10)
    if (Number.isFinite(pins) && pins > 0) {
      return {
        componentType: 'Header',
        mounting: 'SMD',
        packageName: `JST SH 1.0mm ${pins}P`,
        shopQueries: [
          `JST SH 1.0mm ${pins}P SMD`,
          `JST SH ${pins}P`,
          `header SH 1.0mm ${pins}P`
        ],
        source: 'offline',
        updatedAt: now
      }
    }
  }

  // 3. Common connectors: Amass XT30 / XT60
  const xtMatch = combined.match(AMASS_XT_RE)
  if (xtMatch) {
    const pkg = xtMatch[1].toUpperCase()
    return {
      componentType: 'Jack nguồn',
      packageName: pkg,
      shopQueries: [`Jack ${pkg}`, pkg],
      source: 'offline',
      updatedAt: now
    }
  }

  // 4. IPC-7351 mechanical footprints
  if (IPC_DIOM_SMC_RE.test(combined)) {
    const val =
      input.value?.trim() && !IPC_DIOM_SMC_RE.test(input.value)
        ? input.value.trim()
        : input.mpn?.trim() && !IPC_DIOM_SMC_RE.test(input.mpn)
          ? input.mpn.trim()
          : undefined
    const base = {
      componentType: 'Diode',
      mounting: 'SMD' as const,
      ...(val ? { value: val } : {}),
      packageName: 'SMC'
    }
    return {
      ...base,
      shopQueries: buildProgressiveShopQueries(base),
      source: 'offline',
      updatedAt: now
    }
  }

  if (IPC_DIOM_SMB_RE.test(combined)) {
    const val =
      input.value?.trim() && !IPC_DIOM_SMB_RE.test(input.value)
        ? input.value.trim()
        : input.mpn?.trim() && !IPC_DIOM_SMB_RE.test(input.mpn)
          ? input.mpn.trim()
          : undefined
    const base = {
      componentType: 'Diode',
      mounting: 'SMD' as const,
      ...(val ? { value: val } : {}),
      packageName: 'SMB'
    }
    return {
      ...base,
      shopQueries: buildProgressiveShopQueries(base),
      source: 'offline',
      updatedAt: now
    }
  }

  const indpmMatch = combined.match(IPC_INDPM_RE)
  if (indpmMatch) {
    const dimensions = `${formatMm(indpmMatch[1])}x${formatMm(indpmMatch[2])}`
    const val = normalizeDisplayValue(input.value)
    const base = {
      componentType: 'Cuộn cảm',
      mounting: 'SMD' as const,
      ...(val ? { value: val } : {}),
      dimensions
    }
    return {
      ...base,
      shopQueries: buildProgressiveShopQueries(base),
      source: 'offline',
      updatedAt: now
    }
  }

  if (IPC_FUSC_2410_RE.test(combined)) {
    const val = normalizeDisplayValue(input.value)
    const base = {
      componentType: 'Cầu chì',
      mounting: 'SMD' as const,
      ...(val ? { value: val } : {}),
      packageName: '2410'
    }
    return {
      ...base,
      shopQueries: buildProgressiveShopQueries(base),
      source: 'offline',
      updatedAt: now
    }
  }

  return null
}

export function buildEnrichmentCacheKey(input: SpecDecodeInput): string {
  const parts = [input.mpn, input.footprint, input.value]
    .map((s) => s?.trim().toLowerCase().replace(/\s+/g, ' ') ?? '')
    .filter(Boolean)
  if (parts.length > 0) return parts.join('|')
  return (input.rawName || input.query || '').trim().toLowerCase().replace(/\s+/g, ' ')
}

function looksLikeCadOrMpnToken(token: string): boolean {
  const trimmed = token.trim()
  if (!trimmed || trimmed.length < 5) return false
  if (RAW_CAD_PREFIX_RE.test(trimmed)) return true
  if (trimmed.includes('_') && /[A-Za-z]/.test(trimmed) && /\d/.test(trimmed)) return true
  if (
    trimmed.length >= 7 &&
    /[A-Za-z]/.test(trimmed) &&
    /\d/.test(trimmed) &&
    extractFootprint(trimmed) === null
  ) {
    return true
  }
  return false
}

function shouldInvokeTier2Lookup(row: BomRow, offline: EnrichedSpec | null): boolean {
  if (offline !== null) {
    // Offline decoded partial info (e.g. Panasonic cap without known dimensions)
    return true
  }
  const footprint = row.footprint.trim()
  const mpn = row.mpn.trim()

  if (footprint && looksLikeCadOrMpnToken(footprint)) return true
  if (mpn && looksLikeCadOrMpnToken(mpn)) return true
  return false
}

function extractLookupToken(row: BomRow): string {
  const raw = row.mpn.trim() || row.footprint.trim() || row.rawName.trim() || row.query.trim()
  return raw.replace(/^(?:cap|res|ind|dio|con)[_-]/i, '').trim()
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init?: RequestInit
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), NETWORK_TIMEOUT_MS)
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

interface RawGeminiSpec {
  componentType?: unknown
  mounting?: unknown
  value?: unknown
  voltage?: unknown
  dimensions?: unknown
  packageName?: unknown
  shopQueries?: unknown
}

function cleanOptionalString(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined
  const trimmed = val.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function parseGeminiResponseText(text: string): RawGeminiSpec | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  if (!cleaned) return null
  try {
    const parsed: unknown = JSON.parse(cleaned)
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as RawGeminiSpec
    }
  } catch {
    return null
  }
  return null
}

async function lookupViaGemini(
  row: BomRow,
  offline: EnrichedSpec | null,
  apiKey: string,
  fetchImpl: typeof fetch
): Promise<EnrichedSpec | null> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`
  const prompt = [
    'Decode this electronic BOM component into physical specifications for searching Vietnamese electronics shops (TheGioiIC, ICDayRoi, TuyetNga).',
    'Return ONLY compact JSON with keys: componentType, mounting ("SMD" or "THT"), value, voltage, dimensions (e.g. "8x10.2"), packageName, shopQueries (array of Vietnamese/English shop search queries from most specific to broadest).',
    `BOM Row: mpn="${row.mpn}", footprint="${row.footprint}", value="${row.value}", rawName="${row.rawName}", query="${row.query}"`
  ].join('\n')

  try {
    const res = await fetchWithTimeout(fetchImpl, url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1
        }
      })
    })
    if (!res.ok) return null

    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    }
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text
    if (!text) return null

    const parsed = parseGeminiResponseText(text)
    if (!parsed) return null

    const mountingRaw = cleanOptionalString(parsed.mounting)?.toUpperCase()
    const mounting: 'SMD' | 'THT' | undefined =
      mountingRaw === 'SMD' || mountingRaw === 'THT' ? mountingRaw : offline?.mounting

    const merged = {
      componentType: cleanOptionalString(parsed.componentType) ?? offline?.componentType,
      mounting,
      value: cleanOptionalString(parsed.value) ?? offline?.value ?? normalizeDisplayValue(row.value),
      voltage: cleanOptionalString(parsed.voltage) ?? offline?.voltage,
      dimensions: cleanOptionalString(parsed.dimensions) ?? offline?.dimensions,
      packageName: cleanOptionalString(parsed.packageName) ?? offline?.packageName
    }

    const geminiQueries = Array.isArray(parsed.shopQueries)
      ? parsed.shopQueries.filter((q): q is string => typeof q === 'string')
      : []

    const shopQueries = dedupeStrings([
      ...geminiQueries,
      ...buildProgressiveShopQueries(merged),
      ...(offline?.shopQueries ?? [])
    ])

    if (shopQueries.length === 0) return null

    return {
      ...(merged.componentType ? { componentType: merged.componentType } : {}),
      ...(merged.mounting ? { mounting: merged.mounting } : {}),
      ...(merged.value ? { value: merged.value } : {}),
      ...(merged.voltage ? { voltage: merged.voltage } : {}),
      ...(merged.dimensions ? { dimensions: merged.dimensions } : {}),
      ...(merged.packageName ? { packageName: merged.packageName } : {}),
      shopQueries,
      source: 'gemini',
      updatedAt: new Date().toISOString()
    }
  } catch {
    return null
  }
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/&times;|&#215;|&#xD7;/gi, 'x')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

async function lookupViaDuckDuckGo(
  row: BomRow,
  offline: EnrichedSpec | null,
  fetchImpl: typeof fetch
): Promise<EnrichedSpec | null> {
  const token = extractLookupToken(row)
  if (!token) return null

  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`${token} datasheet smd dimensions`)}`

  try {
    const res = await fetchWithTimeout(fetchImpl, url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) BOMApp/1.0'
      }
    })
    if (!res.ok) return null

    const html = await res.text()
    const text = stripHtmlToText(html)
    if (!text) return null

    let mounting: 'SMD' | 'THT' | undefined = offline?.mounting
    if (!mounting) {
      if (/\b(?:SMD|SMT)\b|surface\s+mount/i.test(text)) mounting = 'SMD'
      else if (/\bTHT\b|through[- ]hole/i.test(text)) mounting = 'THT'
    }

    let voltage = offline?.voltage
    if (!voltage) {
      const voltMatch = text.match(/\b(\d+(?:\.\d+)?)\s*V(?:DC)?\b/i)
      if (voltMatch) voltage = `${voltMatch[1]}V`
    }

    let dimensions = offline?.dimensions
    if (!dimensions) {
      const dimMatch = text.match(
        /(?:Ø|ø|\b)(\d+(?:\.\d+)?)\s*(?:mm\s*)?[x×]\s*(\d+(?:\.\d+)?)\s*mm\b/i
      )
      if (dimMatch) {
        dimensions = `${dimMatch[1]}x${dimMatch[2]}`
      }
    }

    const hasExtractedInfo = Boolean(
      (dimensions && dimensions !== offline?.dimensions) ||
        (voltage && voltage !== offline?.voltage) ||
        (mounting && mounting !== offline?.mounting)
    )
    if (!hasExtractedInfo && !offline) return null

    const merged = {
      componentType: offline?.componentType,
      mounting,
      value: offline?.value ?? normalizeDisplayValue(row.value),
      voltage,
      dimensions,
      packageName: offline?.packageName
    }

    const shopQueries = buildProgressiveShopQueries(merged)
    if (shopQueries.length === 0) return null

    return {
      ...(merged.componentType ? { componentType: merged.componentType } : {}),
      ...(merged.mounting ? { mounting: merged.mounting } : {}),
      ...(merged.value ? { value: merged.value } : {}),
      ...(merged.voltage ? { voltage: merged.voltage } : {}),
      ...(merged.dimensions ? { dimensions: merged.dimensions } : {}),
      ...(merged.packageName ? { packageName: merged.packageName } : {}),
      shopQueries,
      source: 'web',
      updatedAt: new Date().toISOString()
    }
  } catch {
    return null
  }
}

export async function enrichBomRowSpec(
  row: BomRow,
  deps: EnrichRowDeps
): Promise<EnrichedSpec | null> {
  const cacheKey = buildEnrichmentCacheKey(row)
  const apiKey = deps.settings.geminiApiKey.trim()

  if (cacheKey && deps.cache[cacheKey]) {
    const cached = deps.cache[cacheKey]
    const shouldUpgradeWithGemini =
      !cached.dimensions && apiKey.length > 0 && cached.source !== 'gemini'
    if (!shouldUpgradeWithGemini) {
      return cached
    }
  }

  const offline = decodeOfflineSpec(row)
  if (offline && offline.shopQueries.length > 0 && Boolean(offline.dimensions || offline.packageName)) {
    return offline
  }

  if (!shouldInvokeTier2Lookup(row, offline)) {
    return null
  }

  const fetchImpl = deps.fetchFn ?? fetch

  if (apiKey.length > 0) {
    const geminiSpec = await lookupViaGemini(row, offline, apiKey, fetchImpl)
    if (geminiSpec) {
      if (cacheKey) deps.saveCache?.(cacheKey, geminiSpec)
      return geminiSpec
    }
  }

  if (deps.settings.enableWebLookup) {
    const webSpec = await lookupViaDuckDuckGo(row, offline, fetchImpl)
    if (webSpec) {
      if (cacheKey) deps.saveCache?.(cacheKey, webSpec)
      return webSpec
    }
  }

  return offline
}
