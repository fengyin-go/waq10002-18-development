import { describe, expect, it } from 'vitest'

import { parseCsv } from '@/api/csv'

// CSV 解析：英文逗号、引号、附注换行都要保留原文
describe('parseCsv', () => {
  it('解析基本行列', () => {
    expect(parseCsv('a,b,c\n1,2,3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ])
  })

  it('引号内的英文逗号不当成分隔符', () => {
    expect(parseCsv('"北台段,含逗号",R1')).toEqual([['北台段,含逗号', 'R1']])
  })

  it('成对双引号转义回单个引号', () => {
    expect(parseCsv('"他说 ""你好"" 吗",x')).toEqual([['他说 "你好" 吗', 'x']])
  })

  it('附注里的换行保留在单元格原文中', () => {
    const note = '第一行\n第二行\n第三行'
    expect(parseCsv(`"${note}",R1`)).toEqual([[note, 'R1']])
  })

  it('逗号、引号、换行同时出现时仍保留原文', () => {
    const note = '复测, 含"引号",\n换行结尾'
    const rows = parseCsv(`"id","附注"\n"1","${note.replace(/"/g, '""')}"`)
    expect(rows).toEqual([['id', '附注'], ['1', note]])
  })

  it('跳过 UTF-8 BOM', () => {
    expect(parseCsv('﻿a,b')).toEqual([['a', 'b']])
  })

  it('兼容 CRLF 换行', () => {
    expect(parseCsv('a,b\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
  })

  it('行尾换行不会产生幻影空行', () => {
    expect(parseCsv('a,b\n')).toEqual([['a', 'b']])
  })

  it('引号未闭合时报错', () => {
    expect(() => parseCsv('"没闭合,abc')).toThrow()
  })

  it('空文本返回空表', () => {
    expect(parseCsv('')).toEqual([])
  })
})
