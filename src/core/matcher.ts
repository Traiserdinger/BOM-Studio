import {
  DEFAULT_SHOP_PRIORITY,
  type BomRow,
  type EnrichedSpec,
  type LearnedMapping,
  type ProductCandidate,
  type ShopId
} from '../shared/types'
import {
  buildQueryPlan,
  calcOrderQty,
  canonicalizePassiveValue,
  extractFootprint,
  type NormalizedQueryPlan
} from './query-normalizer'

export type SearchFn = (shop: ShopId, query: string) => Promise<ProductCandidate[]>

export interface CandidateEvaluation {
  confidence: 'exact' | 'loose' | 'none'
  sufficientStock: boolean
  orderQty: number
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function tokenizePassiveTitle(title: string): string[] {
  return title
    .split(/[\s/,()[\];|:]+/)
    .map((t) => t.trim().replace(/\.+$/, ''))
    .filter(Boolean)
}

function evaluatePassiveConfidence(
  plan: NormalizedQueryPlan,
  title: string
): 'exact' | 'loose' | 'none' {
  const tokens = tokenizePassiveTitle(title)
  let valueMatches = false

  for (const token of tokens) {
    if (canonicalizePassiveValue(token) === plan.canonicalValue) {
      valueMatches = true
      break
    }
  }

  if (!valueMatches) {
    for (let i = 0; i < tokens.length - 1; i++) {
      const pair = `${tokens[i]} ${tokens[i + 1]}`
      if (canonicalizePassiveValue(pair) === plan.canonicalValue) {
        valueMatches = true
        break
      }
    }
  }

  if (plan.footprint) {
    const candidateFootprint = extractFootprint(title)
    const footprintMatches = candidateFootprint === plan.footprint
    if (valueMatches && footprintMatches) return 'exact'
    if (valueMatches || footprintMatches) return 'loose'
    return 'none'
  }

  if (valueMatches) return 'exact'
  if (
    plan.valueToken &&
    plan.valueToken.length >= 2 &&
    title.toLowerCase().includes(plan.valueToken.toLowerCase())
  ) {
    return 'loose'
  }
  return 'none'
}

function evaluateIcConfidence(
  plan: NormalizedQueryPlan,
  title: string
): 'exact' | 'loose' | 'none' {
  const baseMpn = plan.normalizedKey.startsWith('ic:')
    ? plan.normalizedKey.slice(3)
    : ''
  const exactTargets = Array.from(
    new Set(
      [plan.mpn, baseMpn]
        .map((s) => s?.trim() ?? '')
        .filter((s) => s.length > 0)
    )
  )

  for (const target of exactTargets) {
    const exactRe = new RegExp(
      `(?<![A-Za-z0-9])${escapeRegExp(target)}(?![A-Za-z0-9])`,
      'i'
    )
    if (exactRe.test(title)) {
      return 'exact'
    }
  }

  const loosePrefixes = new Set<string>(exactTargets)
  for (const q of plan.queries) {
    const trimmed = q.trim()
    if (trimmed.length >= 3 && !trimmed.includes(' ')) {
      loosePrefixes.add(trimmed)
    }
  }

  for (const prefix of loosePrefixes) {
    const prefixRe = new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(prefix)}`, 'i')
    if (prefixRe.test(title)) {
      return 'loose'
    }
  }

  return 'none'
}

function tokenizeUnicodeWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

function evaluateGenericTokens(
  queryText: string,
  title: string
): 'exact' | 'loose' | 'none' {
  const queryTokens = Array.from(new Set(tokenizeUnicodeWords(queryText)))
  if (queryTokens.length === 0) return 'none'

  const titleTokens = new Set(tokenizeUnicodeWords(title))
  let matches = 0
  for (const token of queryTokens) {
    if (titleTokens.has(token)) {
      matches += 1
    }
  }

  if (matches === queryTokens.length) return 'exact'
  if (matches > 0) return 'loose'
  return 'none'
}

function evaluateGenericConfidence(
  plan: NormalizedQueryPlan,
  title: string
): 'exact' | 'loose' | 'none' {
  return evaluateGenericTokens(plan.queries[0] ?? '', title)
}

function scoreEnrichmentMatch(
  title: string,
  enrichedSpec?: EnrichedSpec | null
): number {
  if (!enrichedSpec) return 0
  let score = 0

  if (enrichedSpec.mounting === 'SMD') {
    if (/(?:^|[^\p{L}\p{N}])(?:SMD|SMT|dán)(?=$|[^\p{L}\p{N}])/iu.test(title)) {
      score += 2
    }
  } else if (enrichedSpec.mounting === 'THT') {
    if (/(?:^|[^\p{L}\p{N}])(?:THT|DIP|cắm)(?=$|[^\p{L}\p{N}])/iu.test(title)) {
      score += 2
    }
  }

  if (enrichedSpec.voltage) {
    const voltRe = new RegExp(
      `(?<![0-9.])${escapeRegExp(enrichedSpec.voltage.trim())}(?![A-Za-z0-9])`,
      'i'
    )
    if (voltRe.test(title)) {
      score += 2
    }
  }

  if (enrichedSpec.dimensions) {
    const parts = enrichedSpec.dimensions
      .trim()
      .split(/[x×*]/i)
      .map((p) => p.trim())
      .filter(Boolean)
    if (parts.length === 2) {
      const dimRe = new RegExp(
        `(?<![0-9.])${escapeRegExp(parts[0])}\\s*[x×*]\\s*${escapeRegExp(parts[1])}(?![0-9])`,
        'i'
      )
      if (dimRe.test(title)) {
        score += 4
      }
    }
  }

  if (enrichedSpec.packageName) {
    const pkgConfidence = evaluateGenericTokens(enrichedSpec.packageName, title)
    if (pkgConfidence === 'exact') {
      score += 2
    }
  }

  return score
}

export function evaluateCandidate(
  plan: NormalizedQueryPlan,
  candidate: ProductCandidate,
  bomQty: number,
  enrichedSpec?: EnrichedSpec | null
): CandidateEvaluation {
  const orderQty = calcOrderQty(
    bomQty,
    candidate.packSize,
    candidate.minOrderQty,
    candidate.orderStep
  )
  const sufficientStock =
    candidate.inStock &&
    (candidate.stockCount === null || candidate.stockCount >= orderQty)

  let confidence: 'exact' | 'loose' | 'none' = 'none'
  if (plan.kind === 'passive') {
    confidence = evaluatePassiveConfidence(plan, candidate.title)
  } else if (plan.kind === 'ic') {
    confidence = evaluateIcConfidence(plan, candidate.title)
  } else {
    confidence = evaluateGenericConfidence(plan, candidate.title)
  }

  if (
    confidence === 'none' &&
    plan.kind !== 'passive' &&
    enrichedSpec &&
    enrichedSpec.shopQueries.length > 0
  ) {
    confidence = evaluateGenericTokens(enrichedSpec.shopQueries[0], candidate.title)
    if (confidence === 'none' && enrichedSpec.packageName) {
      confidence = evaluateGenericTokens(enrichedSpec.packageName, candidate.title)
    }
  }

  return { confidence, sufficientStock, orderQty }
}

interface EvaluatedCandidate {
  candidate: ProductCandidate
  evaluation: CandidateEvaluation
  shopIndex: number
}

function previewTier(evalResult: CandidateEvaluation): number {
  const { confidence, sufficientStock } = evalResult
  if (confidence === 'exact' && sufficientStock) return 6
  if (confidence === 'exact') return 4
  if (confidence === 'loose' && sufficientStock) return 5
  if (confidence === 'loose') return 3
  if (sufficientStock) return 2
  return 0
}

function previewRank(item: EvaluatedCandidate): number {
  const tier = previewTier(item.evaluation)
  // Boost in-stock items over out-of-stock within loose/exact/none tiers
  return tier * 2 + (item.candidate.inStock ? 1 : 0)
}

function totalPrice(candidate: ProductCandidate, orderQty: number): number {
  return candidate.priceVnd * orderQty
}

function isBetterExactCandidate(
  candidate: ProductCandidate,
  evaluation: CandidateEvaluation,
  best: { candidate: ProductCandidate; evaluation: CandidateEvaluation },
  enrichedSpec?: EnrichedSpec | null
): boolean {
  const candidateSpecScore = scoreEnrichmentMatch(candidate.title, enrichedSpec)
  const bestSpecScore = scoreEnrichmentMatch(best.candidate.title, enrichedSpec)
  if (candidateSpecScore !== bestSpecScore) {
    return candidateSpecScore > bestSpecScore
  }

  const candidatePriced = candidate.priceVnd > 0
  const bestPriced = best.candidate.priceVnd > 0
  if (candidatePriced !== bestPriced) {
    return candidatePriced
  }
  return (
    totalPrice(candidate, evaluation.orderQty) <
    totalPrice(best.candidate, best.evaluation.orderQty)
  )
}

function pickBestExact(
  candidates: ProductCandidate[],
  plan: NormalizedQueryPlan,
  bomQty: number,
  enrichedSpec?: EnrichedSpec | null
): { candidate: ProductCandidate; evaluation: CandidateEvaluation } | null {
  let best: { candidate: ProductCandidate; evaluation: CandidateEvaluation } | null =
    null
  for (const candidate of candidates) {
    const evaluation = evaluateCandidate(plan, candidate, bomQty, enrichedSpec)
    if (evaluation.confidence !== 'exact' || !evaluation.sufficientStock) continue
    if (!best || isBetterExactCandidate(candidate, evaluation, best, enrichedSpec)) {
      best = { candidate, evaluation }
    }
  }
  return best
}

function pickBestPreview(
  items: EvaluatedCandidate[],
  enrichedSpec?: EnrichedSpec | null
): EvaluatedCandidate | null {
  if (items.length === 0) return null
  let best = items[0]
  for (let i = 1; i < items.length; i++) {
    const current = items[i]
    const currentRank = previewRank(current)
    const bestRank = previewRank(best)
    if (currentRank > bestRank) {
      best = current
      continue
    }
    if (currentRank === bestRank) {
      const currentSpecScore = scoreEnrichmentMatch(current.candidate.title, enrichedSpec)
      const bestSpecScore = scoreEnrichmentMatch(best.candidate.title, enrichedSpec)
      if (currentSpecScore !== bestSpecScore) {
        if (currentSpecScore > bestSpecScore) best = current
        continue
      }
      const currentTotal = totalPrice(current.candidate, current.evaluation.orderQty)
      const bestTotal = totalPrice(best.candidate, best.evaluation.orderQty)
      if (currentTotal < bestTotal) {
        best = current
      } else if (currentTotal === bestTotal && current.shopIndex < best.shopIndex) {
        best = current
      }
    }
  }
  return best
}

const RAW_CAD_QUERY_RE =
  /(?:^|[\s_-])(?:cap_eee|diom\d|indpm\d|fusc\d|jst_sm\d|amass_xt)/i

function isRawCadFootprint(footprint: string): boolean {
  const trimmed = footprint.trim()
  if (!trimmed) return false
  if (RAW_CAD_QUERY_RE.test(trimmed)) return true
  if (trimmed.includes('_') && /[A-Za-z]/.test(trimmed) && /\d/.test(trimmed)) return true
  return false
}

function queryContainsRawCad(query: string, rawFootprint: string): boolean {
  const cleanQuery = query.trim()
  if (!cleanQuery) return false
  if (RAW_CAD_QUERY_RE.test(cleanQuery)) return true
  if (
    isRawCadFootprint(rawFootprint) &&
    cleanQuery.toLowerCase().includes(rawFootprint.trim().toLowerCase())
  ) {
    return true
  }
  return false
}

function combineEnrichedQueries(
  enrichedQueries: string[],
  planQueries: string[],
  rawFootprint: string
): string[] {
  const seen = new Set<string>()
  const combined: string[] = []
  const add = (q: string): void => {
    const clean = q.trim()
    if (!clean) return
    const key = clean.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    combined.push(clean)
  }

  for (const q of enrichedQueries) add(q)
  for (const q of planQueries) {
    if (queryContainsRawCad(q, rawFootprint)) continue
    add(q)
  }
  return combined
}

function mergeUniqueCandidates(
  existing: ProductCandidate[],
  seenIds: Set<string>,
  incoming: ProductCandidate[]
): void {
  for (const candidate of incoming) {
    if (seenIds.has(candidate.productId)) continue
    seenIds.add(candidate.productId)
    existing.push(candidate)
  }
}

export async function matchBomRow(
  row: BomRow,
  deps: {
    search: SearchFn
    priority?: readonly ShopId[]
    learnedMappings?: Record<string, LearnedMapping>
    enrich?: (row: BomRow) => Promise<EnrichedSpec | null>
  }
): Promise<BomRow> {
  let enrichedSpec: EnrichedSpec | null = row.enrichedSpec ?? null
  if (deps.enrich) {
    try {
      enrichedSpec = await deps.enrich(row)
    } catch {
      enrichedSpec = row.enrichedSpec ?? null
    }
  }

  const basePlan = buildQueryPlan(row)
  const hasEnrichedQueries = Boolean(enrichedSpec && enrichedSpec.shopQueries.length > 0)
  const plan: NormalizedQueryPlan = hasEnrichedQueries
    ? {
        ...basePlan,
        queries: combineEnrichedQueries(
          enrichedSpec!.shopQueries,
          basePlan.queries,
          row.footprint
        )
      }
    : basePlan

  const nextQuery =
    hasEnrichedQueries &&
    (!row.query.trim() || queryContainsRawCad(row.query, row.footprint))
      ? enrichedSpec!.shopQueries[0]
      : row.query

  const enrichedRowPatch: Partial<BomRow> = {
    query: nextQuery,
    ...(enrichedSpec ? { enrichedSpec } : {})
  }

  const priority = deps.priority ?? DEFAULT_SHOP_PRIORITY
  const candidatesByShop: Partial<Record<ShopId, ProductCandidate[]>> = {}

  const learned = deps.learnedMappings?.[plan.normalizedKey]
  if (learned) {
    const learnedShopCandidates: ProductCandidate[] = []
    const seenIds = new Set<string>()
    let matchedLearned: { candidate: ProductCandidate; orderQty: number } | null = null

    for (const query of plan.queries) {
      const results = await deps.search(learned.shop, query)
      mergeUniqueCandidates(learnedShopCandidates, seenIds, results)

      const mappedCandidate = learnedShopCandidates.find(
        (c) => c.productId === learned.productId
      )
      if (mappedCandidate) {
        const evalResult = evaluateCandidate(
          plan,
          mappedCandidate,
          row.bomQty,
          enrichedSpec
        )
        if (evalResult.sufficientStock) {
          matchedLearned = {
            candidate: mappedCandidate,
            orderQty: evalResult.orderQty
          }
          break
        }
      }
    }

    candidatesByShop[learned.shop] = learnedShopCandidates

    if (matchedLearned) {
      return {
        ...row,
        ...enrichedRowPatch,
        packSize: matchedLearned.candidate.packSize,
        orderQty: matchedLearned.orderQty,
        matchStatus: 'exact',
        selectedProduct: matchedLearned.candidate,
        candidatesByShop,
        confirmedByUser: false
      }
    }
  }

  for (const shop of priority) {
    let shopCandidates = candidatesByShop[shop]
    if (!shopCandidates) {
      shopCandidates = []
      const seenIds = new Set<string>()

      for (const query of plan.queries) {
        const results = await deps.search(shop, query)
        mergeUniqueCandidates(shopCandidates, seenIds, results)

        if (pickBestExact(shopCandidates, plan, row.bomQty, enrichedSpec)) {
          break
        }
      }

      candidatesByShop[shop] = shopCandidates
    }

    const exact = pickBestExact(shopCandidates, plan, row.bomQty, enrichedSpec)
    if (exact) {
      return {
        ...row,
        ...enrichedRowPatch,
        packSize: exact.candidate.packSize,
        orderQty: exact.evaluation.orderQty,
        matchStatus: 'exact',
        selectedProduct: exact.candidate,
        candidatesByShop,
        confirmedByUser: false
      }
    }
  }

  const allEvaluated: EvaluatedCandidate[] = []
  const shopOrder: ShopId[] = [...priority]
  if (learned && !shopOrder.includes(learned.shop)) {
    shopOrder.push(learned.shop)
  }

  shopOrder.forEach((shop, shopIndex) => {
    const list = candidatesByShop[shop] ?? []
    for (const candidate of list) {
      allEvaluated.push({
        candidate,
        evaluation: evaluateCandidate(plan, candidate, row.bomQty, enrichedSpec),
        shopIndex
      })
    }
  })

  const bestPreview = pickBestPreview(allEvaluated, enrichedSpec)
  if (!bestPreview) {
    return {
      ...row,
      ...enrichedRowPatch,
      packSize: 1,
      orderQty: calcOrderQty(row.bomQty, 1),
      matchStatus: 'unmatched',
      selectedProduct: null,
      candidatesByShop,
      confirmedByUser: false
    }
  }

  return {
    ...row,
    ...enrichedRowPatch,
    packSize: bestPreview.candidate.packSize,
    orderQty: bestPreview.evaluation.orderQty,
    matchStatus: 'needs_confirmation',
    selectedProduct: bestPreview.candidate,
    candidatesByShop,
    confirmedByUser: false
  }
}
