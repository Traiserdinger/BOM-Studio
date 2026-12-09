import { randomUUID } from 'node:crypto'
import * as XLSX from 'xlsx'
import type { BomRow, ColumnMapping } from '../shared/types'
import { extractFootprint } from './query-normalizer'

export interface ParsedSheet {
  headers: string[]
  rawRows: Record<string, string>[]
  detectedMapping: ColumnMapping
  needsManualMapping: boolean
}

type MappingField = keyof ColumnMapping

const HEADER_ALIASES: Record<MappingField, readonly string[]> = {
  mpnCol: [
    'mpn',
    'part number',
    'ma linh kien',
    'manufacturer part',
    'manufacturer part number',
    'mfr part',
    'mfr part number'
  ],
  valueCol: ['value', 'comment', 'part', 'gia tri'],
  nameCol: [
    'ten linh kien',
    'linh kien',
    'name',
    'description',
    'part name',
    'component'
  ],
  footprintCol: ['pcb footprint', 'footprint', 'package', 'kieu chan', 'vo'],
  qtyCol: ['qty', 'quantity', 'so luong', 'sl'],
  designatorCol: ['designator', 'ref', 'reference', 'reference designator', 'ky hieu']
}

const MAPPING_FIELD_ORDER: readonly MappingField[] = [
  'mpnCol',
  'valueCol',
  'nameCol',
  'footprintCol',
  'qtyCol',
  'designatorCol'
]

function normalizeHeader(header: string): string {
  return header
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function matchesAliasWithBoundary(normalized: string, alias: string): boolean {
  if (normalized === alias) return true
  if (alias.length <= 2) return false
  const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`(?:^|\\s)${escaped}(?:\\s|$|\\(|#|:)`)
  return regex.test(normalized)
}

export function detectColumnMapping(headers: string[]): {
  mapping: ColumnMapping
  needsManualMapping: boolean
} {
  const mapping: ColumnMapping = {}
  const usedHeaders = new Set<string>()
  const normalizedEntries = headers.map((header) => ({
    raw: header,
    normalized: normalizeHeader(header)
  }))

  // Pass 1: exact normalized alias matches
  for (const field of MAPPING_FIELD_ORDER) {
    const aliases = HEADER_ALIASES[field]
    const match = normalizedEntries.find(
      (entry) => !usedHeaders.has(entry.raw) && aliases.includes(entry.normalized)
    )
    if (match) {
      mapping[field] = match.raw
      usedHeaders.add(match.raw)
    }
  }

  // Pass 2: word-boundary alias matches for remaining unmapped fields
  for (const field of MAPPING_FIELD_ORDER) {
    if (mapping[field]) continue
    const aliases = HEADER_ALIASES[field]
    const match = normalizedEntries.find(
      (entry) =>
        !usedHeaders.has(entry.raw) &&
        aliases.some((alias) => matchesAliasWithBoundary(entry.normalized, alias))
    )
    if (match) {
      mapping[field] = match.raw
      usedHeaders.add(match.raw)
    }
  }

  const hasIdentifier = Boolean(mapping.nameCol || mapping.valueCol || mapping.mpnCol)
  return {
    mapping,
    needsManualMapping: !hasIdentifier
  }
}

function readWorkbookFromBuffer(buffer: Buffer, fileName: string): XLSX.WorkBook {
  const lowerName = fileName.trim().toLowerCase()
  if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv')) {
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '')
    return XLSX.read(text, { type: 'string', raw: true })
  }
  return XLSX.read(buffer, { type: 'buffer' })
}

function isDividerLine(line: string): boolean {
  return /^[_=\-\s]+$/.test(line)
}

function parseCaptureCisBomText(text: string): ParsedSheet | null {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)

  let headerLineIdx = -1
  let headerCells: string[] = []
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (!line.includes('\t')) continue
    const cells = line.split('\t').map((c) => c.trim())
    const { mapping } = detectColumnMapping(cells)
    const matchedFields = Object.keys(mapping).length
    if (matchedFields >= 2 && (mapping.valueCol || mapping.nameCol || mapping.mpnCol)) {
      headerLineIdx = i
      headerCells = cells
      break
    }
  }

  if (headerLineIdx === -1) return null

  const headerColumns: Array<{ index: number; name: string }> = []
  const seenHeaders = new Set<string>()
  headerCells.forEach((name, index) => {
    if (!name || seenHeaders.has(name)) return
    seenHeaders.add(name)
    headerColumns.push({ index, name })
  })

  const headers = headerColumns.map((c) => c.name)
  const rawRows: Record<string, string>[] = []
  const normalizedHeaderSig = headerCells.map(normalizeHeader).join('\t')

  for (let i = headerLineIdx + 1; i < lines.length; i += 1) {
    const rawLine = lines[i]
    const trimmed = rawLine.trim()
    if (!trimmed || isDividerLine(trimmed)) continue
    if (/^bill of materials\b/i.test(trimmed)) continue

    const cells = rawLine.split('\t').map((c) => c.trim())
    if (cells.map(normalizeHeader).join('\t') === normalizedHeaderSig) {
      continue
    }

    // Continuation row (e.g. "\t\tC16,C18,C25") where leading Item/Qty cells are empty
    const isContinuation =
      rawRows.length > 0 &&
      (cells[0] ?? '') === '' &&
      (cells[1] ?? '') === '' &&
      cells.some((c) => c !== '')

    if (isContinuation) {
      const prev = rawRows[rawRows.length - 1]
      for (const col of headerColumns) {
        const extra = cells[col.index] ?? ''
        if (!extra) continue
        const existing = prev[col.name] ?? ''
        if (!existing) {
          prev[col.name] = extra
        } else if (existing.endsWith(',')) {
          prev[col.name] = `${existing}${extra}`
        } else {
          prev[col.name] = `${existing}, ${extra}`
        }
      }
      continue
    }

    const record: Record<string, string> = {}
    let hasNonEmptyValue = false
    for (const col of headerColumns) {
      const cellValue = cells[col.index] ?? ''
      record[col.name] = cellValue
      if (cellValue !== '') hasNonEmptyValue = true
    }

    if (hasNonEmptyValue) {
      rawRows.push(record)
    }
  }

  const { mapping, needsManualMapping } = detectColumnMapping(headers)
  return {
    headers,
    rawRows,
    detectedMapping: mapping,
    needsManualMapping
  }
}

export function parseBomBuffer(buffer: Buffer, fileName: string): ParsedSheet {
  const lowerName = fileName.trim().toLowerCase()
  if (lowerName.endsWith('.bom') || lowerName.endsWith('.txt')) {
    const cisParsed = parseCaptureCisBomText(buffer.toString('utf8'))
    if (cisParsed) {
      return cisParsed
    }
  }

  const workbook = readWorkbookFromBuffer(buffer, fileName)
  const firstSheetName = workbook.SheetNames[0]
  if (!firstSheetName) {
    return {
      headers: [],
      rawRows: [],
      detectedMapping: {},
      needsManualMapping: true
    }
  }

  const sheet = workbook.Sheets[firstSheetName]
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false
  })

  const headerRowIndex = matrix.findIndex((row) =>
    row.some((cell) => String(cell ?? '').replace(/^\uFEFF/, '').trim() !== '')
  )

  if (headerRowIndex === -1) {
    return {
      headers: [],
      rawRows: [],
      detectedMapping: {},
      needsManualMapping: true
    }
  }

  const rawHeaderRow = matrix[headerRowIndex]
  const headerColumns: Array<{ index: number; name: string }> = []
  const seenHeaders = new Set<string>()

  rawHeaderRow.forEach((cell, index) => {
    const name = String(cell ?? '').replace(/^\uFEFF/, '').trim()
    if (!name || seenHeaders.has(name)) return
    seenHeaders.add(name)
    headerColumns.push({ index, name })
  })

  const headers = headerColumns.map((col) => col.name)
  const rawRows: Record<string, string>[] = []

  for (let i = headerRowIndex + 1; i < matrix.length; i += 1) {
    const row = matrix[i]
    const record: Record<string, string> = {}
    let hasNonEmptyValue = false

    for (const col of headerColumns) {
      const cellValue = String(row[col.index] ?? '').trim()
      record[col.name] = cellValue
      if (cellValue !== '') {
        hasNonEmptyValue = true
      }
    }

    if (hasNonEmptyValue) {
      rawRows.push(record)
    }
  }

  const { mapping, needsManualMapping } = detectColumnMapping(headers)
  return {
    headers,
    rawRows,
    detectedMapping: mapping,
    needsManualMapping
  }
}

function parseQty(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim()
  if (!cleaned) return 1
  const num = Number(cleaned)
  if (!Number.isFinite(num) || num <= 0) return 1
  return Math.round(num)
}

function readMappedField(rawRow: Record<string, string>, colName?: string): string {
  if (!colName) return ''
  return (rawRow[colName] ?? '').trim()
}

export function buildBomRows(
  rawRows: Record<string, string>[],
  mapping: ColumnMapping
): BomRow[] {
  const rows: BomRow[] = []

  for (const rawRow of rawRows) {
    const mpn = readMappedField(rawRow, mapping.mpnCol)
    const value = readMappedField(rawRow, mapping.valueCol)
    const rawName = readMappedField(rawRow, mapping.nameCol)

    if (!mpn && !value && !rawName) {
      continue
    }

    const designator = readMappedField(rawRow, mapping.designatorCol)
    const footprint = readMappedField(rawRow, mapping.footprintCol)
    const bomQty = parseQty(readMappedField(rawRow, mapping.qtyCol))

    const primaryDescriptor = value || rawName
    const cleanFootprint = footprint ? extractFootprint(footprint) ?? footprint : ''
    const query = mpn || [primaryDescriptor, cleanFootprint].filter(Boolean).join(' ')

    rows.push({
      id: randomUUID(),
      designator,
      rawName,
      value,
      footprint,
      mpn,
      query,
      bomQty,
      packSize: 1,
      orderQty: bomQty,
      matchStatus: 'pending',
      selectedProduct: null,
      candidatesByShop: {},
      pushStatus: 'unpushed',
      confirmedByUser: false
    })
  }

  return rows
}
