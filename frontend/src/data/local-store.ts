import { SEED_ROWS } from './seed'
import type { EntryRow } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
// 各模块按 `pipeline-patrol:entries:<模块>` 分键落盘：
// 单个模块的写入只序列化本模块的记录，不会被别的大模块（比如上万条清管记录）拖慢。
// 旧版整包键 `pipeline-patrol:entries` 在首次读取时自动迁移到分键。
const LEGACY_STORAGE_KEY = 'pipeline-patrol:entries'
const MODULE_KEY_PREFIX = 'pipeline-patrol:entries:'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function storageAvailable(): boolean {
  return typeof window !== 'undefined' && !!window.localStorage
}

function moduleStorageKeyOf(key: string): string {
  return `${MODULE_KEY_PREFIX}${key}`
}

let legacyChecked = false

function migrateLegacyStorage(): void {
  if (legacyChecked || !storageAvailable()) return
  legacyChecked = true
  const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY)
  if (raw === null) return
  try {
    const parsed = JSON.parse(raw) as Record<string, EntryRow[]>
    for (const [key, rows] of Object.entries(parsed)) {
      if (window.localStorage.getItem(moduleStorageKeyOf(key)) === null) {
        window.localStorage.setItem(moduleStorageKeyOf(key), JSON.stringify(rows))
      }
    }
  } catch {
    // 旧数据损坏就放弃迁移，对应模块回到示例数据
  }
  window.localStorage.removeItem(LEGACY_STORAGE_KEY)
}

function readModuleRows(key: string): EntryRow[] {
  if (storageAvailable()) {
    migrateLegacyStorage()
    const raw = window.localStorage.getItem(moduleStorageKeyOf(key))
    if (raw !== null) {
      try {
        return JSON.parse(raw) as EntryRow[]
      } catch {
        // 该模块数据损坏，回到示例数据
      }
    }
  }
  return clone(SEED_ROWS[key] ?? [])
}

const cache: Record<string, EntryRow[]> = {}
const loaded = new Set<string>()

export function listRows(key: string): EntryRow[] {
  if (!loaded.has(key)) {
    cache[key] = readModuleRows(key)
    loaded.add(key)
  }
  return cache[key]
}

export function allRows(): Record<string, EntryRow[]> {
  for (const key of Object.keys(SEED_ROWS)) {
    listRows(key)
  }
  return cache
}

export function saveRows(key: string, rows: EntryRow[]): void {
  cache[key] = rows
  loaded.add(key)
  if (storageAvailable()) {
    window.localStorage.setItem(moduleStorageKeyOf(key), JSON.stringify(rows))
  }
}

export function resetRows(key: string): EntryRow[] {
  const rows = clone(SEED_ROWS[key] ?? [])
  saveRows(key, rows)
  return rows
}

/** 清掉内存缓存，下次读取重新走 localStorage（模拟刷新页面）。 */
export function dropCache(): void {
  for (const key of Object.keys(cache)) {
    delete cache[key]
  }
  loaded.clear()
  legacyChecked = false
}

export function storageKey(): string {
  return LEGACY_STORAGE_KEY
}

export function moduleStorageKey(key: string): string {
  return moduleStorageKeyOf(key)
}
