/** 工作台的记录、分页结果与操作回执。 */

export type EntryRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  [field: string]: string | number | boolean
}

export type ModuleMeta = {
  key: string
  name: string
  entity: string
  desc: string
  fields: string[]
  statuses: string[]
  actions: string[]
  actionTargets: Record<string, string>
  hold?: { action: string; source: string; match_field: string; source_status: string; message: string } | null
  metrics: string[]
}

export type PageResult = {
  items: EntryRow[]
  total: number
  page: number
  size: number
}

export type ActionResult = {
  ok: boolean
  message: string
}

export type OverviewResult = {
  cards: { label: string; value: number }[]
  modules: { name: string; created: number; pending: number; abnormal: number }[]
}

/** 涂层复测资料的出处三要素：登记编号 + 生效版本 + 检测段落。 */
export type CoatingRef = {
  登记编号: string
  生效版本: string
  检测段落: string
}

/** 已接收到评估台账、等待复核员办理确认的涂层资料。 */
export type ReceivedMaterial = CoatingRef & {
  附注: string
  核对结果: string
  接收时刻: string
}

/** 评估确认时固化下来的采用资料，复核结果为接收当时的核对结论。 */
export type AdoptedMaterial = CoatingRef & {
  附注: string
  复核结果: string
  接收时刻: string
}

/** 已办成评估的采用凭据：一次确认形成，之后不改写。 */
export type AssessmentCredential = {
  评估登记编号: string
  确认时刻: string
  采用资料: AdoptedMaterial[]
}

/** 一次接收中某一行复测资料的核对结论。 */
export type ReceptionItem = CoatingRef & {
  附注: string
  对应评估登记编号: string | null
  核对结果: string
  原因: string
}

/** 一次复测文件接收事件。 */
export type ReceptionEvent = {
  id: number
  受理评估登记编号: string
  文件名: string
  接收时刻: string
  items: ReceptionItem[]
}

/** 腐蚀评估复核台账：接收记录、待办资料、已固化凭据。 */
export type ReviewState = {
  receptions: ReceptionEvent[]
  materials: Record<string, ReceivedMaterial[]>
  credentials: Record<string, AssessmentCredential>
}
