// 通用 CSV 解析：按 RFC 4180 处理引号包裹的单元格。
// 单元格里的英文逗号、成对出现的英文引号（"" 转义）以及附注中的换行都保留原文。

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  let hasContent = false
  let i = 0
  // 跳过 UTF-8 BOM
  if (text.charCodeAt(0) === 0xfeff) i = 1
  for (; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
      continue
    }
    if (ch === '"') {
      inQuotes = true
      hasContent = true
    } else if (ch === ',') {
      row.push(cell)
      cell = ''
      hasContent = true
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      hasContent = false
    } else {
      cell += ch
      hasContent = true
    }
  }
  if (inQuotes) {
    throw new Error('CSV 引号未闭合，文件可能不完整')
  }
  if (hasContent || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}
