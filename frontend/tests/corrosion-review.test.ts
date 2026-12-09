import { beforeEach, describe, expect, it } from 'vitest'

import {
  exportEntries,
  getAssessmentCredential,
  listAssessmentMaterials,
  listEntries,
  queryReceptionByCoating,
  receiveCoatingFile,
  runAction,
} from '@/api/local-service'
import { dropCache, saveRows } from '@/data/local-store'
import { dropReviewCache } from '@/data/review-store'
import type { EntryRow } from '@/data/types'
import { localStorageMock } from './helpers'

function corrosionRow(id: number, reg: string, segment: string, status = '待确认'): EntryRow {
  return {
    id,
    status,
    pending: status !== '已确认',
    abnormal: false,
    评估位置: segment,
    腐蚀等级: 'Ⅱ级',
    检测方法: '超声测厚',
    登记编号: reg,
    负责人: '复核员甲',
    生效版本: 'V1',
    附注: '',
  }
}

function coatingRow(id: number, reg: string, segment: string, status: string, note = ''): EntryRow {
  return {
    id,
    status,
    pending: status !== '已确认',
    abnormal: false,
    检测段落: segment,
    涂层类型: '环氧粉末',
    破损程度: '轻微',
    登记编号: reg,
    负责人: '经办人乙',
    生效版本: 'R1',
    附注: note,
  }
}

function seedMixedScenario() {
  saveRows('corrosion', [
    corrosionRow(6, 'COR-CV-014', '北台段'),
    corrosionRow(7, 'COR-CV-015', '南台段'),
  ])
  saveRows('coating', [
    coatingRow(6, 'CT-CV-014', '北台段', '已确认'),
    coatingRow(7, 'CT-CV-015', '南台段', '待确认'),
  ])
}

function simulateRefresh() {
  dropCache()
  dropReviewCache()
}

beforeEach(() => {
  localStorageMock.clear()
  simulateRefresh()
})

describe('涂层复测文件接收', () => {
  it('接收已确认复测资料落到评估台账，导入时评估仍是待确认', () => {
    saveRows('corrosion', [corrosionRow(1, 'COR-1', '段A')])
    saveRows('coating', [coatingRow(1, 'CT-1', '段A', '已确认')])

    const csv = exportEntries('coating').content
    const result = receiveCoatingFile(1, 'coating.csv', csv)
    expect(result.ok).toBe(true)
    expect(result.event?.items).toHaveLength(1)
    expect(result.event?.items[0].核对结果).toBe('符合接收要求')
    expect(result.event?.items[0].对应评估登记编号).toBe('COR-1')

    // 导入不推进评估状态
    const assessment = listEntries('corrosion').items.find((row) => row['登记编号'] === 'COR-1')
    expect(assessment?.status).toBe('待确认')

    // 接收结果落到评估台账，供复核员办理时核对
    const materials = listAssessmentMaterials('COR-1')
    expect(materials).toHaveLength(1)
    expect(materials[0].登记编号).toBe('CT-1')
    expect(materials[0].生效版本).toBe('R1')
    expect(materials[0].检测段落).toBe('段A')
  })

  it('CSV 里的英文逗号、引号和附注换行保留原文', () => {
    const note = '复测, 含"引号",\n换行也保留'
    saveRows('corrosion', [corrosionRow(1, 'COR-1', '段A')])
    saveRows('coating', [coatingRow(1, 'CT-1', '段A', '已确认', note)])

    const csv = exportEntries('coating').content
    const result = receiveCoatingFile(1, 'coating.csv', csv)
    expect(result.ok).toBe(true)
    expect(result.event?.items[0].附注).toBe(note)
    expect(listAssessmentMaterials('COR-1')[0].附注).toBe(note)
  })

  it('没有已接收资料时不允许确认评估', () => {
    saveRows('corrosion', [corrosionRow(1, 'COR-1', '段A')])
    saveRows('coating', [])
    const result = runAction('corrosion', 1, '确认记录')
    expect(result.ok).toBe(false)
    expect(result.message).toContain('没有已接收的涂层复测资料')
    expect(listEntries('corrosion').items[0].status).toBe('待确认')
  })

  it('确认后固化采用凭据，刷新后仍可按原单查回资料和版本', () => {
    saveRows('corrosion', [corrosionRow(1, 'COR-1', '段A')])
    saveRows('coating', [coatingRow(1, 'CT-1', '段A', '已确认')])
    receiveCoatingFile(1, 'coating.csv', exportEntries('coating').content)

    const confirmed = runAction('corrosion', 1, '确认记录')
    expect(confirmed.ok).toBe(true)

    simulateRefresh()
    const credential = getAssessmentCredential('COR-1')
    expect(credential).toBeDefined()
    expect(credential?.采用资料).toHaveLength(1)
    expect(credential?.采用资料[0].登记编号).toBe('CT-1')
    expect(credential?.采用资料[0].生效版本).toBe('R1')
    expect(credential?.采用资料[0].检测段落).toBe('段A')
    expect(credential?.采用资料[0].复核结果).toContain('符合接收要求')
  })

  it('已确认评估不能再接收复测资料', () => {
    saveRows('corrosion', [corrosionRow(1, 'COR-1', '段A', '已确认')])
    saveRows('coating', [coatingRow(1, 'CT-1', '段A', '已确认')])
    const result = receiveCoatingFile(1, 'coating.csv', exportEntries('coating').content)
    expect(result.ok).toBe(false)
    expect(result.message).toContain('凭据已冻结')
  })

  it('格式不符的文件被拒绝', () => {
    saveRows('corrosion', [corrosionRow(1, 'COR-1', '段A')])
    expect(receiveCoatingFile(1, 'bad.csv', '').ok).toBe(false)
    expect(receiveCoatingFile(1, 'bad.csv', '姓名,年龄\n张三,30').ok).toBe(false)
    expect(receiveCoatingFile(1, 'bad.csv', '"检测段落","登记编号","生效版本"').ok).toBe(false)
  })
})

describe('混装文件：COR-CV-014 与 COR-CV-015', () => {
  it('有效原件先办、未确认涂层不得入账、补交后不重复登记', () => {
    seedMixedScenario()

    // 第一次送审：CT-CV-014 已确认，CT-CV-015 还未确认
    const mixedCsv = exportEntries('coating', { 登记编号: 'CT-CV-01' }).content
    const first = receiveCoatingFile(6, 'coating.csv', mixedCsv)
    expect(first.ok).toBe(true)
    const firstItems = Object.fromEntries(first.event!.items.map((item) => [item.登记编号, item]))
    expect(firstItems['CT-CV-014'].核对结果).toBe('符合接收要求')
    expect(firstItems['CT-CV-014'].对应评估登记编号).toBe('COR-CV-014')
    expect(firstItems['CT-CV-015'].核对结果).toBe('未接收')
    expect(firstItems['CT-CV-015'].原因).toContain('尚未')
    expect(firstItems['CT-CV-015'].对应评估登记编号).toBe('COR-CV-015')

    // 经办人按原编号查明哪条未被接收、为什么
    const log = queryReceptionByCoating('CT-CV-015')
    expect(log).toHaveLength(1)
    expect(log[0].核对结果).toBe('未接收')
    expect(log[0].原因).toContain('尚未')

    // 有效的原件可以先办：COR-CV-014 确认成立
    const confirm014 = runAction('corrosion', 6, '确认记录')
    expect(confirm014.ok).toBe(true)
    const cred014 = getAssessmentCredential('COR-CV-014')
    expect(cred014?.采用资料).toHaveLength(1)
    expect(cred014?.采用资料[0].登记编号).toBe('CT-CV-014')
    expect(cred014?.采用资料[0].生效版本).toBe('R1')
    const confirmTime014 = cred014!.确认时刻

    // 未确认的 CT-CV-015 不得成为任何已确认评估的依据
    const confirm015 = runAction('corrosion', 7, '确认记录')
    expect(confirm015.ok).toBe(false)
    expect(listEntries('corrosion').items.find((row) => row['登记编号'] === 'COR-CV-015')?.status).toBe('待确认')

    // 涂层检测复核通过 CT-CV-015，重新导出并补交
    expect(runAction('coating', 7, '确认记录').ok).toBe(true)
    const resubmittedCsv = exportEntries('coating', { 登记编号: 'CT-CV-01' }).content
    const second = receiveCoatingFile(7, 'coating.csv', resubmittedCsv)
    expect(second.ok).toBe(true)
    const secondItems = Object.fromEntries(second.event!.items.map((item) => [item.登记编号, item]))
    expect(secondItems['CT-CV-015'].核对结果).toBe('符合接收要求')
    // 先前有效的 CT-CV-014 不重复记成新资料
    expect(secondItems['CT-CV-014'].核对结果).toBe('已采用不重复登记')
    expect(listAssessmentMaterials('COR-CV-014')).toHaveLength(1)
    // 也不改写已经形成的原凭据
    expect(getAssessmentCredential('COR-CV-014')!.确认时刻).toBe(confirmTime014)
    expect(getAssessmentCredential('COR-CV-014')!.采用资料).toHaveLength(1)

    // 继续办原待办：COR-CV-015 确认成立
    const confirm015Again = runAction('corrosion', 7, '确认记录')
    expect(confirm015Again.ok).toBe(true)

    // 两笔评估都能按原单查到实际采用的涂层编号、版本和当时的复核结果
    simulateRefresh()
    const final014 = getAssessmentCredential('COR-CV-014')
    expect(final014?.采用资料[0].登记编号).toBe('CT-CV-014')
    expect(final014?.采用资料[0].生效版本).toBe('R1')
    expect(final014?.采用资料[0].复核结果).toContain('符合接收要求')
    expect(final014!.确认时刻).toBe(confirmTime014)
    const final015 = getAssessmentCredential('COR-CV-015')
    expect(final015?.采用资料[0].登记编号).toBe('CT-CV-015')
    expect(final015?.采用资料[0].生效版本).toBe('R1')
    expect(final015?.采用资料[0].复核结果).toContain('符合接收要求')
  })

  it('同一份文件重复送审，待确认评估的资料不重复登记', () => {
    saveRows('corrosion', [corrosionRow(1, 'COR-1', '段A')])
    saveRows('coating', [coatingRow(1, 'CT-1', '段A', '已确认')])
    const csv = exportEntries('coating').content
    receiveCoatingFile(1, 'coating.csv', csv)
    const again = receiveCoatingFile(1, 'coating.csv', csv)
    expect(again.event?.items[0].核对结果).toBe('重复资料')
    expect(listAssessmentMaterials('COR-1')).toHaveLength(1)
  })
})
