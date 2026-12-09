import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type {
  BomRow,
  EnrichedSpec,
  EnrichmentSettings,
  LearnedMapping,
  SavedBom
} from '../shared/types'

const WORKSPACE_FILE = 'workspace.json'
const SAVED_BOMS_FILE = 'saved-boms.json'
const LEARNED_MAPPINGS_FILE = 'learned-mappings.json'
const ENRICHMENT_SETTINGS_FILE = 'enrichment-settings.json'
const ENRICHMENT_CACHE_FILE = 'enrichment-cache.json'

export const DEFAULT_ENRICHMENT_SETTINGS: EnrichmentSettings = {
  enableWebLookup: true,
  geminiApiKey: ''
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isBomRowArray(value: unknown): value is BomRow[] {
  return Array.isArray(value) && value.every(isRecord)
}

function isSavedBomArray(value: unknown): value is SavedBom[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        isRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.updatedAt === 'string' &&
        Array.isArray(item.rows)
    )
  )
}

function isLearnedMappingMap(value: unknown): value is Record<string, LearnedMapping> {
  return isRecord(value) && Object.values(value).every(isRecord)
}

function isEnrichmentSettings(value: unknown): value is EnrichmentSettings {
  return (
    isRecord(value) &&
    typeof value.enableWebLookup === 'boolean' &&
    typeof value.geminiApiKey === 'string'
  )
}

function isEnrichedSpec(value: unknown): value is EnrichedSpec {
  return (
    isRecord(value) &&
    Array.isArray(value.shopQueries) &&
    value.shopQueries.every((q) => typeof q === 'string') &&
    (value.source === 'offline' || value.source === 'web' || value.source === 'gemini') &&
    typeof value.updatedAt === 'string'
  )
}

function isEnrichmentCacheMap(value: unknown): value is Record<string, EnrichedSpec> {
  return isRecord(value) && Object.values(value).every(isEnrichedSpec)
}

function compareUpdatedAtDesc(a: SavedBom, b: SavedBom): number {
  const timeDiff = Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
    return timeDiff
  }
  return b.updatedAt.localeCompare(a.updatedAt)
}

/**
 * Atomic JSON file persistence for the current BOM workspace, saved BOM
 * history, and user-confirmed learned part mappings.
 */
export class LocalStore {
  constructor(private readonly baseDir: string) {
    fs.mkdirSync(this.baseDir, { recursive: true })
  }

  loadWorkspace(): BomRow[] {
    return this.readJsonSafe(WORKSPACE_FILE, [], isBomRowArray)
  }

  saveWorkspace(rows: BomRow[]): void {
    this.writeJsonAtomic(WORKSPACE_FILE, rows)
  }

  listSavedBoms(): SavedBom[] {
    const boms = this.readJsonSafe(SAVED_BOMS_FILE, [], isSavedBomArray)
    return [...boms].sort(compareUpdatedAtDesc)
  }

  saveBomProject(name: string, rows: BomRow[], id?: string): SavedBom {
    const boms = this.readJsonSafe(SAVED_BOMS_FILE, [], isSavedBomArray)
    const projectId = id && id.length > 0 ? id : crypto.randomUUID()
    const saved: SavedBom = {
      id: projectId,
      name,
      updatedAt: new Date().toISOString(),
      rows: [...rows]
    }

    const existingIndex = boms.findIndex((item) => item.id === projectId)
    const nextBoms =
      existingIndex >= 0
        ? boms.map((item, idx) => (idx === existingIndex ? saved : item))
        : [...boms, saved]

    nextBoms.sort(compareUpdatedAtDesc)
    this.writeJsonAtomic(SAVED_BOMS_FILE, nextBoms)
    return saved
  }

  deleteSavedBom(id: string): void {
    const boms = this.readJsonSafe(SAVED_BOMS_FILE, [], isSavedBomArray)
    const nextBoms = boms.filter((item) => item.id !== id)
    this.writeJsonAtomic(SAVED_BOMS_FILE, nextBoms)
  }

  loadLearnedMappings(): Record<string, LearnedMapping> {
    return this.readJsonSafe(LEARNED_MAPPINGS_FILE, {}, isLearnedMappingMap)
  }

  upsertLearnedMapping(mapping: LearnedMapping): void {
    const mappings = this.loadLearnedMappings()
    mappings[mapping.normalizedKey] = mapping
    this.writeJsonAtomic(LEARNED_MAPPINGS_FILE, mappings)
  }

  deleteLearnedMapping(normalizedKey: string): void {
    const mappings = this.loadLearnedMappings()
    delete mappings[normalizedKey]
    this.writeJsonAtomic(LEARNED_MAPPINGS_FILE, mappings)
  }

  loadEnrichmentSettings(): EnrichmentSettings {
    const loaded = this.readJsonSafe(
      ENRICHMENT_SETTINGS_FILE,
      DEFAULT_ENRICHMENT_SETTINGS,
      isEnrichmentSettings
    )
    return {
      enableWebLookup: loaded.enableWebLookup,
      geminiApiKey: loaded.geminiApiKey
    }
  }

  saveEnrichmentSettings(settings: EnrichmentSettings): void {
    this.writeJsonAtomic(ENRICHMENT_SETTINGS_FILE, {
      enableWebLookup: settings.enableWebLookup,
      geminiApiKey: settings.geminiApiKey
    })
  }

  loadEnrichmentCache(): Record<string, EnrichedSpec> {
    return this.readJsonSafe(ENRICHMENT_CACHE_FILE, {}, isEnrichmentCacheMap)
  }

  upsertEnrichmentCache(key: string, spec: EnrichedSpec): void {
    const cache = this.loadEnrichmentCache()
    cache[key] = spec
    this.writeJsonAtomic(ENRICHMENT_CACHE_FILE, cache)
  }

  clearEnrichmentCache(): void {
    this.writeJsonAtomic(ENRICHMENT_CACHE_FILE, {})
  }

  private readJsonSafe<T>(
    fileName: string,
    fallback: T,
    isValid: (value: unknown) => value is T
  ): T {
    try {
      const raw = fs.readFileSync(path.join(this.baseDir, fileName), 'utf8')
      const parsed: unknown = JSON.parse(raw)
      return isValid(parsed) ? parsed : fallback
    } catch {
      return fallback
    }
  }

  private writeJsonAtomic(fileName: string, data: unknown): void {
    fs.mkdirSync(this.baseDir, { recursive: true })
    const targetPath = path.join(this.baseDir, fileName)
    const tempPath = path.join(
      this.baseDir,
      `.${fileName}.${process.pid}.${crypto.randomUUID()}.tmp`
    )

    try {
      fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8')
      fs.renameSync(tempPath, targetPath)
    } catch (error) {
      try {
        fs.rmSync(tempPath, { force: true })
      } catch {
        // Ignore temp file cleanup errors after write/rename failure.
      }
      throw error
    }
  }
}
