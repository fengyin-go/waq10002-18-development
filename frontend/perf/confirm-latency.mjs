// 端到端验收：Chromium 六倍 CPU 降速。
// 场景一：保留 10000 条无关清管记录，连测五份独立有效复测文件 + 待确认评估，
//   记录「按下确认按钮 → 随后首次执行定时回调」的时延，取五个读数的中位数（要求 ≤ 95ms）；
//   每次刷新都能查回当次评估凭据，清管历史条数不减少。
// 场景二：混装文件 COR-CV-014 / COR-CV-015 全流程。
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

const FRONTEND = fileURLToPath(new URL('..', import.meta.url))
const DIST = join(FRONTEND, 'dist')
const TMP = join(FRONTEND, 'perf', '.tmp')
const CHROMIUM = process.env.CHROMIUM_PATH || '/usr/bin/chromium'
const CPU_THROTTLE = 6
const PIGGING_COUNT = 10000
const MEDIAN_LIMIT_MS = 95

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}

const failures = []
function check(name, cond, extra = '') {
  if (cond) {
    console.log(`  ✓ ${name}`)
  } else {
    failures.push(name)
    console.error(`  ✗ ${name}${extra ? ` —— ${extra}` : ''}`)
  }
}

function serveDist() {
  const server = createServer(async (req, res) => {
    try {
      let pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
      if (pathname === '/') pathname = '/index.html'
      const file = normalize(join(DIST, pathname))
      let data
      if (file.startsWith(DIST)) {
        try {
          data = await readFile(file)
        } catch {
          data = null
        }
      }
      if (!data) {
        // SPA 回退：/corrosion 等前端路由统一回 index.html
        data = await readFile(join(DIST, 'index.html'))
        res.writeHead(200, { 'content-type': MIME['.html'] })
      } else {
        res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' })
      }
      res.end(data)
    } catch (error) {
      res.writeHead(500)
      res.end(String(error))
    }
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }))
  })
}

function buildSeed() {
  const corrosionRows = []
  const coatingRows = []
  for (let i = 1; i <= 5; i++) {
    corrosionRows.push({
      id: i,
      status: '待确认',
      pending: true,
      abnormal: false,
      评估位置: `PERF段-${i}`,
      腐蚀等级: 'Ⅱ级',
      检测方法: '超声测厚',
      登记编号: `COR-PERF-${i}`,
      负责人: '复核员甲',
      生效版本: 'V1',
      附注: '',
    })
    coatingRows.push({
      id: i,
      status: '已确认',
      pending: false,
      abnormal: false,
      检测段落: `PERF段-${i}`,
      涂层类型: 'PERF涂层',
      破损程度: '轻微',
      登记编号: `CT-PERF-${i}`,
      负责人: '经办人乙',
      生效版本: 'R1',
      附注: i === 3 ? '复测, 含"引号",\n附注换行保留' : `第${i}次复测`,
    })
  }
  corrosionRows.push(
    { id: 6, status: '待确认', pending: true, abnormal: false, 评估位置: '北台段', 腐蚀等级: 'Ⅱ级', 检测方法: '超声测厚', 登记编号: 'COR-CV-014', 负责人: '复核员甲', 生效版本: 'V1', 附注: '' },
    { id: 7, status: '待确认', pending: true, abnormal: false, 评估位置: '南台段', 腐蚀等级: 'Ⅲ级', 检测方法: '超声测厚', 登记编号: 'COR-CV-015', 负责人: '复核员甲', 生效版本: 'V1', 附注: '' },
  )
  coatingRows.push(
    { id: 6, status: '已确认', pending: false, abnormal: false, 检测段落: '北台段', 涂层类型: 'CV复测涂层', 破损程度: '轻微', 登记编号: 'CT-CV-014', 负责人: '经办人乙', 生效版本: 'R1', 附注: '北台, 已确认' },
    { id: 7, status: '待确认', pending: true, abnormal: false, 检测段落: '南台段', 涂层类型: 'CV复测涂层', 破损程度: '中度', 登记编号: 'CT-CV-015', 负责人: '经办人乙', 生效版本: 'R1', 附注: '南台待确认' },
  )
  const piggingRows = Array.from({ length: PIGGING_COUNT }, (_, i) => ({
    id: i + 1,
    status: '已确认',
    pending: false,
    abnormal: false,
    清管器编号: `PIGG-${String(i + 1).padStart(5, '0')}`,
    收发站名称: `收发站${(i % 97) + 1}`,
    运行时刻: '2026-11-30T08:00:00.000Z',
    登记编号: `PIGG-${String(i + 1).padStart(5, '0')}`,
    负责人: '巡检三班',
    生效版本: 'R1',
    附注: '历史清管记录，与本次验收无关',
  }))
  return {
    'pipeline-patrol:entries:pigging': JSON.stringify(piggingRows),
    'pipeline-patrol:entries:corrosion': JSON.stringify(corrosionRows),
    'pipeline-patrol:entries:coating': JSON.stringify(coatingRows),
  }
}

async function main() {
  console.log('== 构建生产版本 ==')
  execFileSync('npm', ['run', 'build'], { cwd: FRONTEND, stdio: 'inherit' })

  await mkdir(TMP, { recursive: true })
  const { server, port } = await serveDist()
  const base = `http://127.0.0.1:${port}`
  console.log(`== 静态服务 ${base} ==`)

  const browser = await puppeteer.launch({
    executablePath: CHROMIUM,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  })

  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1366, height: 900 })
    const cdp = await page.createCDPSession()
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE })
    console.log(`== Chromium ${await browser.version()}，CPU 降速 ${CPU_THROTTLE} 倍 ==`)

    // 播种：10000 条清管记录 + 5 组独立待确认评估/已确认涂层 + COR-CV-014/015 场景数据。
    // 只在首次注入，之后页面刷新不重复播种，避免覆盖业务写入。
    const seed = buildSeed()
    await page.evaluateOnNewDocument((seedData) => {
      if (localStorage.getItem('pipeline-patrol:entries:pigging')) return
      for (const [key, value] of Object.entries(seedData)) {
        localStorage.setItem(key, value)
      }
    }, seed)
    // 截获导出按钮产生的 CSV Blob，等价于经办人下载到的文件。
    await page.evaluateOnNewDocument(() => {
      window.__csvBlobs = []
      const original = URL.createObjectURL.bind(URL)
      URL.createObjectURL = (blob) => {
        window.__csvBlobs.push(blob)
        return original(blob)
      }
    })

    const setInput = async (selector, value) => {
      await page.$eval(selector, (el, v) => {
        el.value = v
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }, value)
    }
    const textOf = (selector) => page.$eval(selector, (el) => el.textContent ?? '')
    const waitForText = async (selector, text) => {
      await page.waitForFunction(
        (sel, expected) => {
          const el = document.querySelector(sel)
          return !!el && (el.textContent ?? '').includes(expected)
        },
        { timeout: 15000 },
        selector,
        text,
      )
    }
    const exportCoatingCsv = async (filterField, filterValue, filename) => {
      await page.goto(`${base}/coating`, { waitUntil: 'networkidle0' })
      await page.waitForSelector('[data-testid="export"]')
      await setInput(`[data-testid="filter-${filterField}"]`, filterValue)
      await page.evaluate(() => {
        window.__csvBlobs = []
      })
      await page.click('[data-testid="export"]')
      await page.waitForFunction(() => window.__csvBlobs.length > 0, { timeout: 15000 })
      const content = await page.evaluate(() => window.__csvBlobs[window.__csvBlobs.length - 1].text())
      const path = join(TMP, filename)
      await writeFile(path, content, 'utf-8')
      return path
    }
    const receiveFile = async (corrosionId, filePath, coatingReg) => {
      await page.goto(`${base}/corrosion`, { waitUntil: 'networkidle0' })
      await page.waitForSelector(`[data-testid="receive-file-${corrosionId}"]`)
      const input = await page.$(`[data-testid="receive-file-${corrosionId}"]`)
      await input.uploadFile(filePath)
      await page.waitForSelector(`[data-testid="reception-item-${coatingReg}"]`, { timeout: 15000 })
    }
    const piggingCount = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('pipeline-patrol:entries:pigging')).length)
    // 按下确认按钮 → 随后首次执行定时回调（setTimeout(0)）的时延
    const measureConfirm = async (corrosionId) => {
      const testid = `action-${corrosionId}-确认记录`
      await page.waitForSelector(`[data-testid="${testid}"]`)
      await page.evaluate((tid) => {
        window.__timing = {}
        window.addEventListener(
          'click',
          (ev) => {
            if (!ev.target.closest(`[data-testid="${tid}"]`)) return
            const t0 = performance.now()
            setTimeout(() => {
              window.__timing.setTimeoutMs = performance.now() - t0
            }, 0)
            requestAnimationFrame(() => {
              window.__timing.rafMs = performance.now() - t0
            })
          },
          { capture: true, once: true },
        )
      }, testid)
      await page.click(`[data-testid="${testid}"]`)
      await page.waitForFunction(() => window.__timing && window.__timing.setTimeoutMs != null, { timeout: 15000 })
      return page.evaluate(() => window.__timing)
    }
    const queryCredential = async (reg) => {
      await setInput('[data-testid="credential-query"]', reg)
      await page.click('[data-testid="credential-query-submit"]')
      await page.waitForSelector('[data-testid="credential-result"]', { timeout: 15000 })
    }

    console.log(`\n== 场景一：五份独立复测文件逐次接收实办（清管记录 ${PIGGING_COUNT} 条）==`)
    const latencies = []
    for (let i = 1; i <= 5; i++) {
      const file = await exportCoatingCsv('检测段落', `PERF段-${i}`, `perf-${i}.csv`)
      await receiveFile(i, file, `CT-PERF-${i}`)
      const itemText = await textOf(`[data-testid="reception-item-CT-PERF-${i}"]`)
      check(`第 ${i} 份文件接收核对通过`, itemText.includes('符合接收要求'))
      if (i === 3) {
        const noteText = await textOf('[data-testid="reception-note-CT-PERF-3"]')
        check(
          '第 3 份文件附注的逗号/引号/换行保留原文',
          noteText.includes('复测, 含"引号",') && noteText.includes('\n附注换行保留'),
          JSON.stringify(noteText),
        )
      }
      const timing = await measureConfirm(i)
      latencies.push(timing.setTimeoutMs)
      console.log(`  第 ${i} 次确认时延：${timing.setTimeoutMs.toFixed(1)} ms（rAF 参考 ${String(timing.rafMs?.toFixed(1))} ms）`)
      await page.waitForFunction(
        (id) => document.querySelector(`[data-testid="row-${id}"]`)?.getAttribute('data-status') === '已确认',
        { timeout: 15000 },
        i,
      )
      // 每次刷新均能查回此次评估凭据
      await page.reload({ waitUntil: 'networkidle0' })
      await page.waitForSelector('[data-testid="corrosion-review-panel"]')
      await queryCredential(`COR-PERF-${i}`)
      const adopted = await textOf('[data-testid="credential-adopted"]')
      check(`第 ${i} 次刷新后查回凭据（CT-PERF-${i} / R1）`, adopted.includes(`CT-PERF-${i}`) && adopted.includes('R1'))
      const count = await piggingCount()
      check(`第 ${i} 次后清管历史条数不减少`, count === PIGGING_COUNT, `实际 ${count}`)
    }
    const sorted = [...latencies].sort((a, b) => a - b)
    const median = sorted[Math.floor(sorted.length / 2)]
    console.log(`  五个读数：${latencies.map((v) => v.toFixed(1)).join(' / ')} ms，居中 ${median.toFixed(1)} ms`)
    check(`确认时延居中读数 ≤ ${MEDIAN_LIMIT_MS} ms`, median <= MEDIAN_LIMIT_MS, `居中 ${median.toFixed(1)} ms`)

    console.log('\n== 场景二：混装文件 COR-CV-014 / COR-CV-015 ==')
    // 第一次送审：北台 CT-CV-014 已确认，南台 CT-CV-015 还未确认
    const mixed1 = await exportCoatingCsv('涂层类型', 'CV复测', 'mixed-1.csv')
    await receiveFile(6, mixed1, 'CT-CV-014')
    const item014 = await textOf('[data-testid="reception-item-CT-CV-014"]')
    const item015 = await textOf('[data-testid="reception-item-CT-CV-015"]')
    check('接收时看明白：北台 CT-CV-014 符合接收要求', item014.includes('符合接收要求'))
    check('接收时看明白：南台 CT-CV-015 未接收（尚未确认）', item015.includes('未接收') && item015.includes('尚未'))

    // 有效的原件先办：确认 COR-CV-014
    const mixedTiming = await measureConfirm(6)
    console.log(`  COR-CV-014 确认时延：${mixedTiming.setTimeoutMs.toFixed(1)} ms`)
    await page.waitForFunction(
      () => document.querySelector('[data-testid="row-6"]')?.getAttribute('data-status') === '已确认',
      { timeout: 15000 },
    )
    check('COR-CV-014 凭有效原件先办确认', true)
    await queryCredential('COR-CV-014')
    const adopted014 = await textOf('[data-testid="credential-adopted"]')
    check('COR-CV-014 凭据采用 CT-CV-014 R1', adopted014.includes('CT-CV-014') && adopted014.includes('R1'))
    const confirmTime014 = await textOf('[data-testid="credential-confirm-time"]')

    // 未确认的 CT-CV-015 不得成为任何已确认评估的依据
    await page.click('[data-testid="action-7-确认记录"]')
    await page.waitForFunction(
      () => {
        const el = document.querySelector('.error-text')
        return !!el && (el.textContent ?? '').includes('没有已接收的涂层复测资料')
      },
      { timeout: 15000 },
    )
    const status7 = await page.$eval('[data-testid="row-7"]', (el) => el.getAttribute('data-status'))
    check('COR-CV-015 确认被拦下，状态仍是待确认', status7 === '待确认', `实际 ${status7}`)

    // 经办人按原编号查明哪条未被接收、为什么
    await setInput('[data-testid="reception-query"]', 'CT-CV-015')
    await page.click('[data-testid="reception-query-submit"]')
    await page.waitForSelector('[data-testid="reception-log-CT-CV-015"]', { timeout: 15000 })
    const log015 = await textOf('[data-testid="reception-log-CT-CV-015"]')
    check('按 CT-CV-015 查到未接收记录与原因', log015.includes('未接收') && log015.includes('尚未'))

    // 涂层检测复核通过 CT-CV-015，重新导出并补交
    await page.goto(`${base}/coating`, { waitUntil: 'networkidle0' })
    await page.waitForSelector('[data-testid="action-7-确认记录"]')
    await page.click('[data-testid="action-7-确认记录"]')
    await page.waitForFunction(
      () => document.querySelector('[data-testid="row-7"]')?.getAttribute('data-status') === '已确认',
      { timeout: 15000 },
    )
    check('涂层检测 CT-CV-015 复核通过', true)
    const mixed2 = await exportCoatingCsv('涂层类型', 'CV复测', 'mixed-2.csv')
    await receiveFile(7, mixed2, 'CT-CV-015')
    const resub014 = await textOf('[data-testid="reception-item-CT-CV-014"]')
    const resub015 = await textOf('[data-testid="reception-item-CT-CV-015"]')
    check('补交后 CT-CV-015 符合接收要求', resub015.includes('符合接收要求'))
    check('先前有效的 CT-CV-014 不重复记成新资料', resub014.includes('已采用不重复登记'))

    // 已经形成的原凭据不被改写
    await queryCredential('COR-CV-014')
    const confirmTime014After = await textOf('[data-testid="credential-confirm-time"]')
    check('COR-CV-014 原凭据确认时刻未被改写', confirmTime014After === confirmTime014, `${confirmTime014} -> ${confirmTime014After}`)
    const adopted014Count = await page.$$eval('[data-testid="credential-adopted"] tr', (rows) => rows.length)
    check('COR-CV-014 凭据仍只有一份采用资料', adopted014Count === 1, `实际 ${adopted014Count}`)

    // 继续办原待办：COR-CV-015 确认成立
    await measureConfirm(7)
    await page.waitForFunction(
      () => document.querySelector('[data-testid="row-7"]')?.getAttribute('data-status') === '已确认',
      { timeout: 15000 },
    )
    check('COR-CV-015 补交后确认成立', true)

    // 两笔评估最后都能按原单查到实际采用的涂层编号、版本和当时的复核结果
    await page.reload({ waitUntil: 'networkidle0' })
    await page.waitForSelector('[data-testid="corrosion-review-panel"]')
    await queryCredential('COR-CV-014')
    const final014 = await textOf('[data-testid="credential-adopted"]')
    check(
      '刷新后 COR-CV-014 查到 CT-CV-014 / R1 / 当时复核结果',
      final014.includes('CT-CV-014') && final014.includes('R1') && final014.includes('符合接收要求'),
    )
    await queryCredential('COR-CV-015')
    const final015 = await textOf('[data-testid="credential-adopted"]')
    check(
      '刷新后 COR-CV-015 查到 CT-CV-015 / R1 / 当时复核结果',
      final015.includes('CT-CV-015') && final015.includes('R1') && final015.includes('符合接收要求'),
    )
    const finalPigging = await piggingCount()
    check('清管历史条数全程不减少', finalPigging === PIGGING_COUNT, `实际 ${finalPigging}`)

    console.log('\n== 汇总 ==')
    console.log(`确认时延五个读数（ms）：${latencies.map((v) => v.toFixed(1)).join(', ')}；居中 ${median.toFixed(1)} ms（上限 ${MEDIAN_LIMIT_MS} ms）`)
    if (failures.length) {
      console.error(`未通过 ${failures.length} 项：${failures.join('；')}`)
      process.exitCode = 1
    } else {
      console.log('全部验收项通过。')
    }
  } finally {
    await browser.close()
    server.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
