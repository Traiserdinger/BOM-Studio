export interface NormalizedQueryPlan {
  kind: 'passive' | 'ic' | 'generic'
  normalizedKey: string
  valueToken?: string
  canonicalValue?: string
  footprint?: string
  mpn?: string
  queries: string[]
}

export interface QueryPlanInput {
  rawName?: string
  value?: string
  footprint?: string
  mpn?: string
  query?: string
}

type PassiveDomain = 'cap' | 'res' | 'ind'

interface ParsedPassive {
  domain: PassiveDomain
  canonical: string
  baseValue: number
}

const JEDEC_RE = /^[123]N\d{3,}[A-Z]*$/i
const SMD_CHIP_CODES = new Set([
  '01005',
  '0201',
  '0402',
  '0603',
  '0805',
  '1206',
  '1210',
  '1812',
  '2010',
  '2512'
])
const ELECTRICAL_RATING_RE =
  /^\d+(?:\.\d+)?(?:m|u|µ|μ|k|M|G)?(?:V|A|W|Hz|%|°C)$/i
const DIELECTRIC_RE = /^(?:X7R|X5R|X6S|X7S|Y5V|Z5U|C0G|NP0)$/i
const PACK_TOKEN_RE = /^\d+(?:pcs|pc)$/i

function formatNumber(n: number): string {
  const clean = Number(n.toPrecision(10))
  return String(clean)
}

function formatCapacitance(inPf: number): string {
  if (inPf < 1000) return `${formatNumber(inPf)}pf`
  if (inPf < 1_000_000) return `${formatNumber(inPf / 1000)}nf`
  return `${formatNumber(inPf / 1_000_000)}uf`
}

function formatResistance(inOhms: number): string {
  if (inOhms === 0) return '0r'
  if (inOhms < 1000) return `${formatNumber(inOhms)}r`
  if (inOhms < 1_000_000) return `${formatNumber(inOhms / 1000)}k`
  return `${formatNumber(inOhms / 1_000_000)}m`
}

function formatInductance(inNh: number): string {
  if (inNh < 1000) return `${formatNumber(inNh)}nh`
  if (inNh < 1_000_000) return `${formatNumber(inNh / 1000)}uh`
  return `${formatNumber(inNh / 1_000_000)}mh`
}

function parsePassive(raw: string): ParsedPassive | null {
  const trimmed = raw.trim().replace(/(\d),(\d)/g, '$1.$2')
  if (!trimmed) return null
  if (JEDEC_RE.test(trimmed)) return null

  // 1. Capacitance: standard (e.g. 0.1uF, 100n, 100nF, 22pF)
  // Require explicit 'F' for pF (avoid matching connector pin counts like '4P'),
  // and require lowercase bare 'u'/'µ'/'μ' (avoid matching rack units like '2U').
  const capStd = trimmed.match(
    /^(\d+(?:\.\d+)?)\s*(?:(pf|nf|uf|µf|μf|mf)|(n)|(u|µ|μ))$/i
  )
  if (capStd) {
    const bareU = capStd[4]
    if (bareU && bareU === 'U') return null
    const num = Number(capStd[1])
    const unit = (capStd[2] ?? capStd[3] ?? capStd[4]).toLowerCase()
    if (!Number.isFinite(num)) return null
    let inPf = num
    if (unit === 'n' || unit === 'nf') inPf = num * 1000
    else if (
      unit === 'u' ||
      unit === 'uf' ||
      unit === 'µ' ||
      unit === 'µf' ||
      unit === 'μ' ||
      unit === 'μf'
    ) {
      inPf = num * 1_000_000
    } else if (unit === 'mf') {
      inPf = num * 1_000_000_000
    }
    return {
      domain: 'cap',
      baseValue: Number(inPf.toPrecision(10)),
      canonical: formatCapacitance(inPf)
    }
  }

  // 2. Capacitance: RKM shorthand (e.g. 4n7, 2u2, 4p7)
  const capRkm = trimmed.match(/^(\d+)([pnuµμ])(\d{1,2})(?:f)?$/i)
  if (capRkm) {
    const num = Number(`${capRkm[1]}.${capRkm[3]}`)
    const unit = capRkm[2].toLowerCase()
    let inPf = num
    if (unit === 'n') inPf = num * 1000
    else if (unit === 'u' || unit === 'µ' || unit === 'μ') {
      inPf = num * 1_000_000
    }
    return {
      domain: 'cap',
      baseValue: Number(inPf.toPrecision(10)),
      canonical: formatCapacitance(inPf)
    }
  }

  // 3. Inductance: standard and RKM (e.g. 10uH, 100nH, 1mH, 4u7H)
  const indStd = trimmed.match(/^(\d+(?:\.\d+)?)\s*(nh|uh|µh|μh|mh)$/i)
  if (indStd) {
    const num = Number(indStd[1])
    const unit = indStd[2].toLowerCase()
    let inNh = num
    if (unit === 'uh' || unit === 'µh' || unit === 'μh') inNh = num * 1000
    else if (unit === 'mh') inNh = num * 1_000_000
    return {
      domain: 'ind',
      baseValue: Number(inNh.toPrecision(10)),
      canonical: formatInductance(inNh)
    }
  }

  const indRkm = trimmed.match(/^(\d+)([numµμ])(\d{1,2})h$/i)
  if (indRkm) {
    const num = Number(`${indRkm[1]}.${indRkm[3]}`)
    const unit = indRkm[2].toLowerCase()
    let inNh = num
    if (unit === 'u' || unit === 'µ' || unit === 'μ') inNh = num * 1000
    else if (unit === 'm') inNh = num * 1_000_000
    return {
      domain: 'ind',
      baseValue: Number(inNh.toPrecision(10)),
      canonical: formatInductance(inNh)
    }
  }

  // 4. Resistance: milliohms (lowercase m + R/Ω/ohm)
  const resMilli = trimmed.match(/^(\d+(?:\.\d+)?)\s*m(?:r|ω|\u2126|ohm|ohms)$/i)
  if (resMilli && /^[\d.\s]*m/.test(trimmed)) {
    const inOhms = Number(resMilli[1]) * 0.001
    return {
      domain: 'res',
      baseValue: Number(inOhms.toPrecision(10)),
      canonical: formatResistance(inOhms)
    }
  }

  // 5. Resistance: Megaohms (uppercase M or meg)
  const resMeg = trimmed.match(
    /^(\d+(?:\.\d+)?)\s*(?:M(?:[rR]|[Ωω\u2126]|ohm|ohms)?|[mM][eE][gG])$/
  )
  if (resMeg) {
    const inOhms = Number(resMeg[1]) * 1_000_000
    return {
      domain: 'res',
      baseValue: Number(inOhms.toPrecision(10)),
      canonical: formatResistance(inOhms)
    }
  }

  // 6. Resistance: kiloohms
  const resKilo = trimmed.match(
    /^(\d+(?:\.\d+)?)\s*[kK](?:[rR]|[Ωω\u2126]|ohm|ohms)?$/
  )
  if (resKilo) {
    const inOhms = Number(resKilo[1]) * 1000
    return {
      domain: 'res',
      baseValue: Number(inOhms.toPrecision(10)),
      canonical: formatResistance(inOhms)
    }
  }

  // 7. Resistance: ohms
  const resOhm = trimmed.match(
    /^(\d+(?:\.\d+)?)\s*(?:[rR]|[Ωω\u2126]|ohm|ohms)$/i
  )
  if (resOhm) {
    const inOhms = Number(resOhm[1])
    return {
      domain: 'res',
      baseValue: Number(inOhms.toPrecision(10)),
      canonical: formatResistance(inOhms)
    }
  }

  // 8. Resistance: RKM shorthand (4k7, 4R7, 4M7)
  const resRkm = trimmed.match(
    /^(\d+)([rRkKM])(\d{1,2})(?:[Ωω\u2126]|ohm|ohms)?$/
  )
  if (resRkm) {
    const num = Number(`${resRkm[1]}.${resRkm[3]}`)
    const mult = resRkm[2]
    let inOhms = num
    if (mult === 'k' || mult === 'K') inOhms = num * 1000
    else if (mult === 'M') inOhms = num * 1_000_000
    return {
      domain: 'res',
      baseValue: Number(inOhms.toPrecision(10)),
      canonical: formatResistance(inOhms)
    }
  }

  return null
}

export function canonicalizePassiveValue(raw: string): string | null {
  return parsePassive(raw)?.canonical ?? null
}

const IPC_METRIC_TO_IMPERIAL: Record<string, string> = {
  '0603': '0201',
  '1005': '0402',
  '1608': '0603',
  '2012': '0805',
  '3216': '1206',
  '3225': '1210',
  '5025': '2010',
  '6332': '2512'
}

const SAMSUNG_CL_TO_IMPERIAL: Record<string, string> = {
  CL03: '0201',
  CL05: '0402',
  CL10: '0603',
  CL21: '0805',
  CL31: '1206',
  CL32: '1210'
}

const FOOTPRINT_RULES: Array<{
  regex: RegExp
  normalize: (m: RegExpMatchArray) => string
}> = [
  {
    regex: /(?<![A-Za-z0-9])DO-?(214(?:AA|AB|AC)?|41|35|15)(?![A-Za-z0-9])/i,
    normalize: (m) => `DO-${m[1].toUpperCase()}`
  },
  {
    regex:
      /(?<![A-Za-z0-9])SOT-?(23|89|223|323|363|143|523|563)(?:-(\d+))?(?![A-Za-z0-9])/i,
    normalize: (m) => (m[2] ? `SOT-${m[1]}-${m[2]}` : `SOT-${m[1]}`)
  },
  {
    regex: /(?<![A-Za-z0-9])SOT9[45]P\d+X\d+-(\d+)[A-Z]?(?![A-Za-z0-9])/i,
    normalize: (m) => `SOT-23-${m[1]}`
  },
  {
    regex:
      /(?<![A-Za-z0-9])SOD-?(123|323|523|923)(FL)?(?![A-Za-z0-9])/i,
    normalize: (m) =>
      `SOD-${m[1]}${m[2] ? m[2].toUpperCase() : ''}`
  },
  {
    regex:
      /(?<![A-Za-z0-9])(TSSOP|MSOP|SSOP|SOIC|QSOP|TSOP|SOP|PDIP|DIP|SO)-?(\d+)(?![A-Za-z0-9])/i,
    normalize: (m) => `${m[1].toUpperCase()}-${m[2]}`
  },
  {
    regex:
      /(?<![A-Za-z0-9])(TSSOP|MSOP|SSOP|SOIC|SOP)\d+P\d+X\d+-(\d+)[A-Z]?(?![A-Za-z0-9])/i,
    normalize: (m) => `${m[1].toUpperCase()}-${m[2]}`
  },
  {
    regex:
      /(?<![A-Za-z0-9])(LQFP|TQFP|MQFP|QFP|VQFN|WQFN|UFQFN|QFN|TDFN|DFN|WLCSP|BGA)(?:-?(\d+))?(?![A-Za-z0-9])/i,
    normalize: (m) =>
      m[2] ? `${m[1].toUpperCase()}-${m[2]}` : m[1].toUpperCase()
  },
  {
    regex:
      /(?<![A-Za-z0-9])TO-?(92|126|220|247|252|263)(AB|AC)?(?:-\d+L?)?(?![A-Za-z0-9])/i,
    normalize: (m) => `TO-${m[1]}${m[2] ? m[2].toUpperCase() : ''}`
  },
  {
    regex: /(?<![A-Za-z0-9])(D2PAK|DPAK)(?![A-Za-z0-9])/i,
    normalize: (m) => m[1].toUpperCase()
  },
  {
    regex:
      /(?<![A-Za-z0-9])(?:RESC|CAPC|LEDC|INDC|FUSC)(0603|1005|1608|2012|3216|3225|5025|6332)X\d+[A-Z]?(?![A-Za-z0-9])/i,
    normalize: (m) => IPC_METRIC_TO_IMPERIAL[m[1]] ?? m[1]
  },
  {
    regex: /(?<![A-Za-z0-9])(CL(?:03|05|10|21|31|32))(?![A-Za-z0-9])/i,
    normalize: (m) => SAMSUNG_CL_TO_IMPERIAL[m[1].toUpperCase()] ?? m[1].toUpperCase()
  },
  {
    regex:
      /(?<![A-Za-z0-9])(?:(?:SMD|RES|CAP|IND|R|C|L)[-_]?)?(01005|0201|0402|0603|0805|1206|1210|1812|2010|2512)(?:_\d+Metric)?(?![A-Za-z0-9])/i,
    normalize: (m) => m[1]
  },
  {
    regex: /(?<![A-Za-z0-9])(SMA|SMB|SMC)(?![A-Za-z0-9])/i,
    normalize: (m) => m[1].toUpperCase()
  }
]

export function extractFootprint(text: string): string | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  for (const rule of FOOTPRINT_RULES) {
    const match = trimmed.match(rule.regex)
    if (match) return rule.normalize(match)
  }
  return null
}

function tokenizeText(text: string): string[] {
  return text
    .split(/[\s/,()[\];|]+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

function extractPassiveFromInputs(
  candidates: string[]
): { token: string; parsed: ParsedPassive } | null {
  for (const text of candidates) {
    if (!text) continue
    const whole = parsePassive(text)
    if (whole) return { token: text.trim(), parsed: whole }

    const tokens = tokenizeText(text)
    for (const token of tokens) {
      const parsed = parsePassive(token)
      if (parsed) return { token, parsed }
    }

    for (let i = 0; i < tokens.length - 1; i++) {
      const pair = `${tokens[i]} ${tokens[i + 1]}`
      const parsed = parsePassive(pair)
      if (parsed) return { token: pair, parsed }
    }
  }
  return null
}

function looksLikeMpn(token: string): boolean {
  if (token.length < 4) return false
  if (!/[A-Za-z]/.test(token) || !/[0-9]/.test(token)) return false
  if (!/^[A-Za-z0-9._+-]+$/.test(token)) return false
  if (ELECTRICAL_RATING_RE.test(token)) return false
  if (DIELECTRIC_RE.test(token)) return false
  if (PACK_TOKEN_RE.test(token)) return false
  if (extractFootprint(token) !== null) return false
  if (parsePassive(token) !== null) return false
  return true
}

function extractMpnFromInputs(candidates: string[]): string | undefined {
  for (const text of candidates) {
    if (!text) continue
    for (const token of tokenizeText(text)) {
      if (looksLikeMpn(token)) return token
    }
  }
  return undefined
}

function dedupeQueries(items: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of items) {
    const clean = item.trim()
    if (!clean) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(clean)
  }
  return result
}

function toRkmForm(num: number, letter: string): string | null {
  const str = formatNumber(num)
  const dotIdx = str.indexOf('.')
  if (dotIdx === -1) return null
  const intPart = str.slice(0, dotIdx)
  const fracPart = str.slice(dotIdx + 1)
  return `${intPart}${letter}${fracPart}`
}

function buildPassiveValueVariants(parsed: ParsedPassive): string[] {
  const variants: string[] = []
  if (parsed.domain === 'cap') {
    const inPf = parsed.baseValue
    const inNf = inPf / 1000
    const inUf = inPf / 1_000_000

    if (inPf < 1000) {
      variants.push(`${formatNumber(inPf)}pF`)
      const rkm = toRkmForm(inPf, 'p')
      if (rkm) variants.push(rkm)
    } else if (inPf < 1_000_000) {
      variants.push(`${formatNumber(inNf)}nF`)
      if (inNf >= 10) {
        variants.push(`${formatNumber(inUf)}uF`)
      } else {
        variants.push(`${formatNumber(inPf)}pF`)
        variants.push(`${formatNumber(inUf)}uF`)
      }
      variants.push(`${formatNumber(inNf)}n`)
      const rkm = toRkmForm(inNf, 'n')
      if (rkm) variants.push(rkm)
    } else {
      variants.push(`${formatNumber(inUf)}uF`)
      if (inUf < 10) {
        variants.push(`${formatNumber(inNf)}nF`)
      }
      const rkm = toRkmForm(inUf, 'u')
      if (rkm) variants.push(rkm)
    }
  } else if (parsed.domain === 'res') {
    const inOhms = parsed.baseValue
    if (inOhms === 0) {
      variants.push('0R', '0Ω')
    } else if (inOhms < 1000) {
      variants.push(`${formatNumber(inOhms)}R`)
      const rkm = toRkmForm(inOhms, 'R')
      if (rkm) variants.push(rkm)
      variants.push(`${formatNumber(inOhms)}Ω`)
    } else if (inOhms < 1_000_000) {
      const inK = inOhms / 1000
      variants.push(`${formatNumber(inK)}k`)
      const rkm = toRkmForm(inK, 'k')
      if (rkm) variants.push(rkm)
      variants.push(`${formatNumber(inK)}kΩ`)
    } else {
      const inM = inOhms / 1_000_000
      variants.push(`${formatNumber(inM)}M`)
      const rkm = toRkmForm(inM, 'M')
      if (rkm) variants.push(rkm)
      variants.push(`${formatNumber(inM)}MΩ`)
    }
  } else {
    const inNh = parsed.baseValue
    const inUh = inNh / 1000
    const inMh = inNh / 1_000_000
    if (inNh < 1000) {
      variants.push(`${formatNumber(inNh)}nH`)
      if (inNh >= 10) variants.push(`${formatNumber(inUh)}uH`)
    } else if (inNh < 1_000_000) {
      variants.push(`${formatNumber(inUh)}uH`)
      const rkm = toRkmForm(inUh, 'u')
      if (rkm) variants.push(`${rkm}H`)
    } else {
      variants.push(`${formatNumber(inMh)}mH`)
    }
  }
  return variants
}

const REEL_SUFFIX_RE =
  /(?:\s*T\/R\d*|[-_/]T\/?R\d*|[-_]?TR\d+|[-_]TR|[-_]E3|[-_](?:7|13))$/i

function stripReelSuffix(mpn: string): string {
  let current = mpn.trim()
  while (true) {
    const next = current.replace(REEL_SUFFIX_RE, '').trim()
    if (next === current || next.length < 3) break
    current = next
  }
  return current
}

function buildMpnFallbacks(mpn: string): string[] {
  const results: string[] = [mpn]
  const stripped = stripReelSuffix(mpn)
  results.push(stripped)

  let current = stripped
  while (current.includes('-')) {
    const lastDash = current.lastIndexOf('-')
    const candidate = current.slice(0, lastDash)
    if (candidate.length < 3) break
    results.push(candidate)
    current = candidate
  }

  // Strip trailing letter grade (e.g. SMBJ15A -> SMBJ15)
  const noTrailingLetters = current.replace(/[A-Za-z]+$/, '')
  if (
    noTrailingLetters !== current &&
    noTrailingLetters.length >= 3 &&
    /[A-Za-z]/.test(noTrailingLetters)
  ) {
    results.push(noTrailingLetters)
    current = noTrailingLetters
  }

  // Strip trailing digits (e.g. SMBJ15 -> SMBJ)
  const noTrailingDigits = current.replace(/\d+$/, '')
  if (
    noTrailingDigits !== current &&
    noTrailingDigits.length >= 3 &&
    /[A-Za-z]{3,}/.test(noTrailingDigits)
  ) {
    results.push(noTrailingDigits)
  }

  return dedupeQueries(results)
}

export function buildQueryPlan(input: QueryPlanInput): NormalizedQueryPlan {
  const rawName = input.rawName?.trim() || ''
  const rawValue = input.value?.trim() || ''
  const rawFootprint = input.footprint?.trim() || ''
  const rawMpn = input.mpn?.trim() || ''
  const rawQuery = input.query?.trim() || ''

  const hasStructuredFields = Boolean(rawName || rawValue || rawFootprint || rawMpn)
  const cleanFp = rawFootprint ? extractFootprint(rawFootprint) ?? rawFootprint : ''
  const defaultAutoQuery = (
    rawMpn || [rawValue || rawName, rawFootprint].filter(Boolean).join(' ')
  ).trim()
  const cleanAutoQuery = (
    rawMpn || [rawValue || rawName, cleanFp].filter(Boolean).join(' ')
  ).trim()

  if (
    rawQuery &&
    hasStructuredFields &&
    rawQuery !== defaultAutoQuery &&
    rawQuery !== cleanAutoQuery
  ) {
    return buildQueryPlan({ query: rawQuery })
  }

  const footprint =
    (rawFootprint ? extractFootprint(rawFootprint) : null) ??
    extractFootprint([rawValue, rawName, rawQuery].filter(Boolean).join(' ')) ??
    undefined

  const passiveMatch = extractPassiveFromInputs([rawValue, rawName, rawQuery])
  if (passiveMatch) {
    const { token, parsed } = passiveMatch
    const valueVariants = buildPassiveValueVariants(parsed)
    const queries: string[] = []
    if (rawMpn) queries.push(rawMpn)

    if (footprint) {
      for (const variant of valueVariants) {
        queries.push(`${variant} ${footprint}`)
      }
    }
    queries.push(valueVariants[0] ?? parsed.canonical)

    const normalizedKey = footprint
      ? `passive:${parsed.canonical}:${footprint.toLowerCase()}`
      : `passive:${parsed.canonical}`

    return {
      kind: 'passive',
      normalizedKey,
      valueToken: token,
      canonicalValue: parsed.canonical,
      footprint,
      ...(rawMpn ? { mpn: rawMpn } : {}),
      queries: dedupeQueries(queries)
    }
  }

  const mpn = rawMpn || extractMpnFromInputs([rawValue, rawName, rawQuery])
  if (mpn) {
    const mpnQueries = buildMpnFallbacks(mpn)
    const stripped = stripReelSuffix(mpn)
    if (footprint) {
      mpnQueries.push(`${stripped} ${footprint}`)
    }
    return {
      kind: 'ic',
      normalizedKey: `ic:${stripped.toLowerCase()}`,
      ...(footprint ? { footprint } : {}),
      mpn,
      queries: dedupeQueries(mpnQueries)
    }
  }

  const fallbackText = (
    rawQuery ||
    [rawName, rawValue, footprint ?? rawFootprint].filter(Boolean).join(' ')
  ).trim()

  return {
    kind: 'generic',
    normalizedKey: `generic:${fallbackText.toLowerCase().replace(/\s+/g, ' ')}`,
    ...(footprint ? { footprint } : {}),
    queries: dedupeQueries([fallbackText, rawName])
  }
}

const PACK_UNIT_AFTER_RE =
  /(?<![\p{L}\p{N}_.,-])([1-9]\d{0,4})\s*(?:con|cái|chiếc|pcs|pc|cặp)(?![\p{L}\p{N}_])/iu

const PACK_CONTAINER_BEFORE_RE =
  /(?<![\p{L}\p{N}_])(?:gói|dây|vỉ|combo|bộ|set|túi|bịch|hộp|pack|lot|lô)\s*(?:gồm|có|:)?\s*([1-9]\d{0,4})(?!\s*(?:pf|nf|uf|µf|μf|mf|nh|uh|mh|r|k|m|g|ω|\u2126|ohm|ohms|v|a|ma|w|mw|hz|khz|mhz|mm|cm)(?![\p{L}\p{N}_]))(?![\p{L}\p{N}_.\d])/iu

function parsePositivePackInt(raw: string | undefined): number | null {
  if (!raw) return null
  const num = Number.parseInt(raw, 10)
  if (!Number.isFinite(num) || num < 1 || num > 100_000) return null
  return num
}

export function parsePackSize(title: string): number {
  const clean = title.trim()
  if (!clean) return 1

  const afterMatch = clean.match(PACK_UNIT_AFTER_RE)
  if (afterMatch) {
    const parsed = parsePositivePackInt(afterMatch[1])
    if (parsed !== null) return parsed
  }

  const beforeMatch = clean.match(PACK_CONTAINER_BEFORE_RE)
  if (beforeMatch) {
    const rawNum = beforeMatch[1]
    if (!SMD_CHIP_CODES.has(rawNum)) {
      const parsed = parsePositivePackInt(rawNum)
      if (parsed !== null) return parsed
    }
  }

  return 1
}

export function calcOrderQty(
  bomQty: number,
  packSize: number,
  minOrderQty = 1,
  orderStep = 1
): number {
  if (!Number.isFinite(bomQty) || bomQty <= 0) return 0
  const safePack =
    Number.isFinite(packSize) && packSize >= 1 ? Math.floor(packSize) : 1
  const safeMin =
    Number.isFinite(minOrderQty) && minOrderQty > 1 ? Math.floor(minOrderQty) : 1
  const safeStep =
    Number.isFinite(orderStep) && orderStep > 1 ? Math.floor(orderStep) : 1
  const baseUnits = Math.ceil(bomQty / safePack)
  if (baseUnits <= safeMin) return safeMin
  return safeMin + Math.ceil((baseUnits - safeMin) / safeStep) * safeStep
}
