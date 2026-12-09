import type { CoatingRef, EntryRow } from '@/data/types'

export const MODULE = 'corrosion'
export const ENTITY = '腐蚀评估'
export const NAME = '腐蚀评估'
export const OPERATION_TERM = "确认记录"
export const FIELDS = ["评估位置", "腐蚀等级", "检测方法", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["评估位置", "腐蚀等级", "检测方法"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认记录": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}

/* ---- 涂层复测文件接收：领域规则 ---- */

export const COATING_MODULE = 'coating'
export const CONFIRM_ACTION = '确认记录'
/** 复测 CSV 里标出出处所必需的涂层字段。 */
export const COATING_REQUIRED_COLUMNS = ['检测段落', '登记编号', '生效版本']
export const ACCEPTED_RESULT = '符合接收要求'

/** 出处三要素的去重键：同一份资料（编号 + 版本 + 段落）只登记一次。 */
export function coatingRefKey(ref: CoatingRef): string {
  return [ref.登记编号, ref.生效版本, ref.检测段落].join('')
}

/** 与涂层检测台账逐条核对：编号、版本、段落都要对得上，且台账里已确认。 */
export function checkCoatingLedger(ref: CoatingRef, coatingRows: EntryRow[]): { ok: boolean; 原因: string } {
  const sameReg = coatingRows.filter((row) => String(row['登记编号'] ?? '') === ref.登记编号)
  if (sameReg.length === 0) {
    return { ok: false, 原因: `涂层检测台账中没有登记编号 ${ref.登记编号}` }
  }
  const sameVersion = sameReg.filter((row) => String(row['生效版本'] ?? '') === ref.生效版本)
  if (sameVersion.length === 0) {
    return { ok: false, 原因: `${ref.登记编号} 的生效版本 ${ref.生效版本} 与涂层台账不符` }
  }
  const sameSegment = sameVersion.filter((row) => String(row['检测段落'] ?? '') === ref.检测段落)
  if (sameSegment.length === 0) {
    return { ok: false, 原因: `${ref.登记编号} 的检测段落 ${ref.检测段落} 与涂层台账不符` }
  }
  if (!sameSegment.some((row) => row.status === '已确认')) {
    return { ok: false, 原因: `涂层检测 ${ref.登记编号} 尚未在台账中确认` }
  }
  return { ok: true, 原因: '' }
}

/** 按检测段落找到对应的腐蚀评估单（优先还在办理的）。 */
export function findAssessmentForSegment(corrosionRows: EntryRow[], segment: string): EntryRow | undefined {
  const matched = corrosionRows.filter((row) => String(row['评估位置'] ?? '') === segment)
  return matched.find((row) => row.status === '待确认' || row.status === '草稿') ?? matched[0]
}
