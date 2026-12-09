import { MODULE_BY_KEY } from '@/data/modules'
import { allRows, listRows, resetRows, saveRows } from '@/data/local-store'
import {
  credentialFor,
  findReceptionItemsByCoating,
  freezeCredential,
  latestReception,
  loadReviewState,
  materialsFor,
  nextReceptionId,
  saveReviewState,
  type ReceptionLogEntry,
} from '@/data/review-store'
import type {
  ActionResult,
  AssessmentCredential,
  EntryRow,
  ModuleMeta,
  OverviewResult,
  PageResult,
  ReceivedMaterial,
  ReceptionEvent,
  ReceptionItem,
} from '@/data/types'
import { parseCsv } from '@/api/csv'
import { domainFor } from '@/domain'
import {
  ACCEPTED_RESULT,
  COATING_MODULE,
  COATING_REQUIRED_COLUMNS,
  CONFIRM_ACTION,
  MODULE as CORROSION_MODULE,
  checkCoatingLedger,
  coatingRefKey,
  findAssessmentForSegment,
} from '@/domain/corrosion'

// 会写进数据的「往回走」动作：命中就把这条记录标成异常态，看板上能一眼看出来。
const NEGATIVE_ACTIONS = ['撤回', '撤销', '作废', '拒绝', '驳回', '停用', '忽略', '下线', '回滚']

export function moduleMeta(key: string): ModuleMeta {
  const meta = MODULE_BY_KEY.get(key)
  if (!meta) {
    throw new Error(`没有登记名为 ${key} 的业务模块`)
  }
  return meta
}

export function filterRows(rows: EntryRow[], filters: Record<string, string>): EntryRow[] {
  const pairs = Object.entries(filters).filter(([, value]) => value.trim() !== '')
  if (pairs.length === 0) {
    return rows
  }
  return rows.filter((row) =>
    pairs.every(([field, value]) => String(row[field] ?? '').includes(value.trim())),
  )
}

export function listEntries(key: string, filters: Record<string, string> = {}): PageResult {
  const matched = filterRows(listRows(key), filters)
  return { items: matched, total: matched.length, page: 1, size: matched.length }
}

export function createEntry(key: string, values: Record<string, string>): ActionResult {
  const meta = moduleMeta(key)
  const missing = domainFor(key).validate(values)
  if (missing.length) {
    return { ok: false, message: `缺少必填字段：${missing.join('、')}` }
  }
  const rows = listRows(key)
  const id = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1
  const entry: EntryRow = {
    id,
    ...Object.fromEntries(meta.fields.map((field) => [field, values[field]?.trim() ?? ''])),
    status: meta.statuses[0],
    pending: true,
    abnormal: false,
  }
  saveRows(key, [...rows, entry])
  return { ok: true, message: `${meta.entity}已登记` }
}

export function runAction(key: string, id: number, action: string): ActionResult {
  const meta = moduleMeta(key)
  const target = domainFor(key).actionTarget(action)
  if (!target) {
    return { ok: false, message: `${meta.entity}没有登记「${action}」这个动作` }
  }
  const rows = listRows(key)
  const index = rows.findIndex((row) => Number(row.id) === id)
  if (index < 0) {
    return { ok: false, message: `没有找到编号为 ${id} 的${meta.entity}` }
  }
  const hold = meta.hold
  if (hold && action === hold.action) {
    const link = rows[index][hold.match_field]
    if (!link || listRows(hold.source).some(row => row[hold.match_field] === link && row.status === hold.source_status)) {
      return { ok: false, message: hold.message }
    }
  }
  // 腐蚀评估的确认必须有已接收且核对通过的涂层复测资料作依据。
  if (key === CORROSION_MODULE && action === CONFIRM_ACTION) {
    const reg = String(rows[index]['登记编号'] ?? '')
    if (materialsFor(reg).length === 0) {
      return { ok: false, message: `评估 ${reg} 还没有已接收的涂层复测资料，无法确认；请先接收涂层检测导出的复测文件` }
    }
  }
  const lastStatus = meta.statuses[meta.statuses.length - 1]
  const updated: EntryRow = {
    ...rows[index],
    status: target,
    pending: target !== lastStatus && target !== '已确认',
    abnormal: NEGATIVE_ACTIONS.some((verb) => action.startsWith(verb)),
  }
  const next = [...rows]
  next[index] = updated
  saveRows(key, next)
  // 确认成立的同时，把当次实际采用的涂层资料固化成凭据（一次形成，不再改写）。
  if (key === CORROSION_MODULE && action === CONFIRM_ACTION) {
    freezeCredential(String(updated['登记编号'] ?? ''), new Date().toISOString())
  }
  return { ok: true, message: `${meta.entity}已${action}，当前状态「${target}」` }
}

export function resetModule(key: string): PageResult {
  resetRows(key)
  return listEntries(key)
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+@-]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

export function exportEntries(
  key: string,
  filters: Record<string, string> = {},
): { filename: string; content: string } {
  const meta = moduleMeta(key)
  const header = ['id', ...meta.fields, 'status']
  const lines = [header.map(csvCell).join(',')]
  for (const row of filterRows(listRows(key), filters)) {
    lines.push([row.id, ...meta.fields.map((field) => row[field] ?? ''), row.status].map(csvCell).join(','))
  }
  return { filename: `${meta.key}.csv`, content: `\uFEFF${lines.join('\n')}` }
}

export function downloadEntries(key: string, filters: Record<string, string> = {}): void {
  const { filename, content } = exportEntries(key, filters)
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

export function loadOverview(): OverviewResult {
  const rows = allRows()
  const modules = [...MODULE_BY_KEY.values()].map((meta) => {
    const entries = rows[meta.key] ?? []
    return {
      name: meta.name,
      created: entries.length,
      pending: entries.filter((row) => row.pending).length,
      abnormal: entries.filter((row) => row.abnormal).length,
    }
  })
  const cards = [
    { label: '业务模块', value: modules.length },
    { label: '登记总量', value: modules.reduce((sum, item) => sum + item.created, 0) },
    { label: '待处理', value: modules.reduce((sum, item) => sum + item.pending, 0) },
    { label: '异常量', value: modules.reduce((sum, item) => sum + item.abnormal, 0) },
  ]
  return { cards, modules }
}


export function getOverview() {
  const all = allRows()
  const segments = all['segment'] || []
  const findings = all['finding'] || []
  const repairs = all['repair'] || []
  const pendingFindings = findings.filter(f => f.pending).length
  const pendingRepairs = repairs.filter(r => r.pending).length
  return {
    totalSegments: segments.length,
    confirmedSegments: segments.filter(s => s.status === '已确认').length,
    pendingFindings,
    pendingRepairs,
  }
}

/* ---- 腐蚀评估：涂层复测文件接收 ---- */

export type ReceptionResult = ActionResult & { event?: ReceptionEvent }

/**
 * 复核员从某张评估单接收涂层检测导出的复测 CSV。
 * 逐行与涂层台账核对：符合要求的落到对应评估的待办资料里，
 * 不符合的记下原因；评估状态保持「待确认」，只能由复核员办理确认推进。
 */
export function receiveCoatingFile(assessmentId: number, filename: string, text: string): ReceptionResult {
  const corrosionRows = listRows(CORROSION_MODULE)
  const target = corrosionRows.find((row) => Number(row.id) === assessmentId)
  if (!target) {
    return { ok: false, message: `没有找到编号为 ${assessmentId} 的腐蚀评估` }
  }
  const targetReg = String(target['登记编号'] ?? '')
  if (target.status === '已确认' || target.status === '已撤回') {
    return { ok: false, message: `评估 ${targetReg} 已${target.status}，凭据已冻结，不能再接收复测资料` }
  }
  let table: string[][]
  try {
    table = parseCsv(text)
  } catch (error) {
    return { ok: false, message: `复测文件解析失败：${error instanceof Error ? error.message : String(error)}` }
  }
  if (table.length === 0) {
    return { ok: false, message: '复测文件是空的，请使用涂层检测导出的 CSV' }
  }
  const header = table[0]
  const columnOf = (name: string) => header.indexOf(name)
  const missing = COATING_REQUIRED_COLUMNS.filter((name) => columnOf(name) < 0)
  if (missing.length > 0) {
    return { ok: false, message: `复测文件缺少涂层检测字段：${missing.join('、')}，请使用涂层检测导出的 CSV` }
  }
  const noteColumn = columnOf('附注')
  const dataRows = table.slice(1).filter((cells) => cells.some((cell) => cell.trim() !== ''))
  if (dataRows.length === 0) {
    return { ok: false, message: '复测文件里没有数据行' }
  }

  const state = loadReviewState()
  const coatingRows = listRows(COATING_MODULE)
  const receivedAt = new Date().toISOString()
  const items: ReceptionItem[] = []
  let accepted = 0

  for (const cells of dataRows) {
    const ref = {
      登记编号: (cells[columnOf('登记编号')] ?? '').trim(),
      生效版本: (cells[columnOf('生效版本')] ?? '').trim(),
      检测段落: (cells[columnOf('检测段落')] ?? '').trim(),
    }
    // 附注保留原文：不裁剪、不改写，里面的逗号、引号、换行原样落账。
    const 附注 = noteColumn >= 0 ? (cells[noteColumn] ?? '') : ''
    const matched = findAssessmentForSegment(corrosionRows, ref.检测段落)
    const matchedReg = matched ? String(matched['登记编号'] ?? '') : null
    const ledger = checkCoatingLedger(ref, coatingRows)
    let 核对结果 = ''
    let 原因 = ''
    if (!ledger.ok) {
      核对结果 = '未接收'
      原因 = ledger.原因
    } else if (!matched || !matchedReg) {
      核对结果 = '未接收'
      原因 = `没有评估位置为「${ref.检测段落}」的腐蚀评估单`
    } else {
      const key = coatingRefKey(ref)
      const credential = state.credentials[matchedReg]
      if (credential && credential.采用资料.some((item) => coatingRefKey(item) === key)) {
        // 同一份资料已随评估确认采用：不重复登记，也不改写已形成的原凭据。
        核对结果 = '已采用不重复登记'
        原因 = '该资料已随评估确认采用，原凭据保持不变'
      } else if (matched.status === '已确认' || matched.status === '已撤回') {
        核对结果 = '未接收'
        原因 = `评估 ${matchedReg} 已${matched.status}，凭据已冻结`
      } else if ((state.materials[matchedReg] ?? []).some((item) => coatingRefKey(item) === key)) {
        核对结果 = '重复资料'
        原因 = '该资料已在评估的接收记录中，不重复登记'
      } else {
        核对结果 = ACCEPTED_RESULT
        const material: ReceivedMaterial = {
          ...ref,
          附注,
          核对结果: `${ACCEPTED_RESULT}（涂层台账已确认）`,
          接收时刻: receivedAt,
        }
        ;(state.materials[matchedReg] ??= []).push(material)
        accepted++
      }
    }
    items.push({ ...ref, 附注, 对应评估登记编号: matchedReg, 核对结果, 原因 })
  }

  const event: ReceptionEvent = {
    id: nextReceptionId(state),
    受理评估登记编号: targetReg,
    文件名: filename,
    接收时刻: receivedAt,
    items,
  }
  state.receptions.push(event)
  saveReviewState(state)
  const rejected = items.filter((item) => item.核对结果 === '未接收').length
  return {
    ok: true,
    message: `接收完成：${accepted} 条符合接收要求，${rejected} 条未接收；评估状态保持「待确认」，待复核员办理确认`,
    event,
  }
}

export function latestReceptionEvent(): ReceptionEvent | undefined {
  return latestReception()
}

/** 复核员办理评估时核对：该评估已接收、等待采用的涂层资料。 */
export function listAssessmentMaterials(assessmentReg: string): ReceivedMaterial[] {
  return materialsFor(assessmentReg)
}

/** 已办成的评估按原单登记编号查回当次实际采用的资料和版本。 */
export function getAssessmentCredential(assessmentReg: string): AssessmentCredential | undefined {
  return credentialFor(assessmentReg)
}

/** 经办人按涂层登记编号查接收记录：哪条未被接收、为什么。 */
export function queryReceptionByCoating(coatingReg: string): ReceptionLogEntry[] {
  return findReceptionItemsByCoating(coatingReg)
}
