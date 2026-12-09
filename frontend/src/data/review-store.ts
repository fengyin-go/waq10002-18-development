import type { AssessmentCredential, ReceivedMaterial, ReceptionEvent, ReviewState } from './types'

// 腐蚀评估复核台账的本地持久化：接收事件、待确认资料、已固化凭据。
// 与业务记录分键存放，数据量只随接收次数增长，读写都很小。
const REVIEW_STORAGE_KEY = 'pipeline-patrol:corrosion-review'

const EMPTY_STATE: ReviewState = { receptions: [], materials: {}, credentials: {} }

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function storageAvailable(): boolean {
  return typeof window !== 'undefined' && !!window.localStorage
}

function normalize(value: Partial<ReviewState> | null | undefined): ReviewState {
  return {
    receptions: Array.isArray(value?.receptions) ? (value!.receptions as ReceptionEvent[]) : [],
    materials: value?.materials && typeof value.materials === 'object' ? value.materials : {},
    credentials: value?.credentials && typeof value.credentials === 'object' ? value.credentials : {},
  }
}

let cache: ReviewState | null = null

export function loadReviewState(): ReviewState {
  if (cache !== null) return cache
  if (storageAvailable()) {
    const raw = window.localStorage.getItem(REVIEW_STORAGE_KEY)
    if (raw !== null) {
      try {
        cache = normalize(JSON.parse(raw) as Partial<ReviewState>)
        return cache
      } catch {
        // 数据损坏则重新起一份空台账
      }
    }
  }
  cache = clone(EMPTY_STATE)
  return cache
}

export function saveReviewState(state: ReviewState): void {
  cache = state
  if (storageAvailable()) {
    window.localStorage.setItem(REVIEW_STORAGE_KEY, JSON.stringify(state))
  }
}

/** 清掉内存缓存，下次读取重新走 localStorage（模拟刷新页面）。 */
export function dropReviewCache(): void {
  cache = null
}

export function nextReceptionId(state: ReviewState): number {
  return Math.max(0, ...state.receptions.map((event) => Number(event.id) || 0)) + 1
}

export function materialsFor(assessmentReg: string): ReceivedMaterial[] {
  return loadReviewState().materials[assessmentReg] ?? []
}

export function credentialFor(assessmentReg: string): AssessmentCredential | undefined {
  return loadReviewState().credentials[assessmentReg]
}

export function latestReception(): ReceptionEvent | undefined {
  const { receptions } = loadReviewState()
  return receptions[receptions.length - 1]
}

/**
 * 评估确认时把当前已接收资料固化成采用凭据。
 * 凭据一次形成、不再改写：已存在的凭据原样返回。
 */
export function freezeCredential(assessmentReg: string, confirmedAt: string): AssessmentCredential | undefined {
  const state = loadReviewState()
  const existing = state.credentials[assessmentReg]
  if (existing) return existing
  const materials = state.materials[assessmentReg] ?? []
  if (materials.length === 0) return undefined
  const credential: AssessmentCredential = {
    评估登记编号: assessmentReg,
    确认时刻: confirmedAt,
    采用资料: materials.map((material) => ({
      登记编号: material.登记编号,
      生效版本: material.生效版本,
      检测段落: material.检测段落,
      附注: material.附注,
      复核结果: material.核对结果,
      接收时刻: material.接收时刻,
    })),
  }
  state.credentials[assessmentReg] = credential
  saveReviewState(state)
  return credential
}

export type ReceptionLogEntry = {
  接收时刻: string
  文件名: string
  受理评估登记编号: string
  登记编号: string
  生效版本: string
  检测段落: string
  附注: string
  对应评估登记编号: string | null
  核对结果: string
  原因: string
}

/** 经办人按涂层登记编号查接收记录：哪条没被接收、原因是什么。 */
export function findReceptionItemsByCoating(coatingReg: string): ReceptionLogEntry[] {
  const keyword = coatingReg.trim()
  if (!keyword) return []
  const entries: ReceptionLogEntry[] = []
  for (const event of loadReviewState().receptions) {
    for (const item of event.items) {
      if (!item.登记编号.includes(keyword)) continue
      entries.push({
        接收时刻: event.接收时刻,
        文件名: event.文件名,
        受理评估登记编号: event.受理评估登记编号,
        登记编号: item.登记编号,
        生效版本: item.生效版本,
        检测段落: item.检测段落,
        附注: item.附注,
        对应评估登记编号: item.对应评估登记编号,
        核对结果: item.核对结果,
        原因: item.原因,
      })
    }
  }
  return entries
}
