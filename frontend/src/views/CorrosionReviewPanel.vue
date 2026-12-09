<template>
  <section class="review-panel" data-testid="corrosion-review-panel">
    <h3>涂层复测资料接收与凭据</h3>
    <p class="panel-desc">
      在评估单上点「接收复测文件」导入涂层检测导出的 CSV，核对结果落到对应评估台账；
      评估确认后，当次实际采用的涂层编号、版本和复核结果在此固化，可按评估登记编号查回。
    </p>

    <div v-if="latest" class="review-block" data-testid="latest-reception">
      <h4>最近接收：{{ latest.文件名 }}</h4>
      <p class="panel-desc">接收时刻 {{ latest.接收时刻 }} ・ 受理评估单 {{ latest.受理评估登记编号 }}</p>
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>涂层登记编号</th>
              <th>生效版本</th>
              <th>检测段落</th>
              <th>附注</th>
              <th>核对结果</th>
              <th>原因</th>
              <th>对应评估单</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in latest.items"
              :key="`${item.登记编号}|${item.生效版本}|${item.检测段落}`"
              :data-testid="`reception-item-${item.登记编号}`"
            >
              <td>{{ item.登记编号 }}</td>
              <td>{{ item.生效版本 }}</td>
              <td>{{ item.检测段落 }}</td>
              <td class="note-cell" :data-testid="`reception-note-${item.登记编号}`">{{ item.附注 || '—' }}</td>
              <td>{{ item.核对结果 }}</td>
              <td>{{ item.原因 || '—' }}</td>
              <td>{{ item.对应评估登记编号 ?? '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="review-block">
      <h4>按评估单查采用凭据</h4>
      <form class="review-query" @submit.prevent="queryCredential">
        <input
          v-model="credentialQuery"
          data-testid="credential-query"
          placeholder="评估登记编号，如 COR-CV-014"
        />
        <button class="btn" data-testid="credential-query-submit" type="submit">查询</button>
      </form>
      <div v-if="credentialResult" data-testid="credential-result">
        <p>
          评估 {{ credentialResult.reg }} ・ 当前状态
          <strong data-testid="credential-status">{{ credentialResult.status }}</strong>
          ・ 已接收资料 {{ credentialResult.materials.length }} 条
        </p>
        <template v-if="credentialResult.materials.length">
          <h5>已接收资料</h5>
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>涂层登记编号</th>
                  <th>生效版本</th>
                  <th>检测段落</th>
                  <th>附注</th>
                  <th>核对结果</th>
                  <th>接收时刻</th>
                </tr>
              </thead>
              <tbody data-testid="credential-materials">
                <tr
                  v-for="item in credentialResult.materials"
                  :key="`${item.登记编号}|${item.生效版本}|${item.检测段落}`"
                >
                  <td>{{ item.登记编号 }}</td>
                  <td>{{ item.生效版本 }}</td>
                  <td>{{ item.检测段落 }}</td>
                  <td class="note-cell">{{ item.附注 || '—' }}</td>
                  <td>{{ item.核对结果 }}</td>
                  <td>{{ item.接收时刻 }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <template v-if="credentialResult.credential">
          <h5>
            采用凭据（确认时刻
            <span data-testid="credential-confirm-time">{{ credentialResult.credential.确认时刻 }}</span>
            ）
          </h5>
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>涂层登记编号</th>
                  <th>生效版本</th>
                  <th>检测段落</th>
                  <th>附注</th>
                  <th>当时复核结果</th>
                  <th>接收时刻</th>
                </tr>
              </thead>
              <tbody data-testid="credential-adopted">
                <tr
                  v-for="item in credentialResult.credential.采用资料"
                  :key="`${item.登记编号}|${item.生效版本}|${item.检测段落}`"
                >
                  <td>{{ item.登记编号 }}</td>
                  <td>{{ item.生效版本 }}</td>
                  <td>{{ item.检测段落 }}</td>
                  <td class="note-cell">{{ item.附注 || '—' }}</td>
                  <td>{{ item.复核结果 }}</td>
                  <td>{{ item.接收时刻 }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <p v-else class="panel-desc" data-testid="credential-empty">该评估尚未确认，暂无采用凭据。</p>
      </div>
    </div>

    <div class="review-block">
      <h4>按涂层登记编号查接收记录</h4>
      <form class="review-query" @submit.prevent="queryReception">
        <input
          v-model="receptionQuery"
          data-testid="reception-query"
          placeholder="涂层登记编号，如 CT-CV-015"
        />
        <button class="btn" data-testid="reception-query-submit" type="submit">查询</button>
      </form>
      <div v-if="receptionResult.length" data-testid="reception-result">
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>接收时刻</th>
                <th>文件名</th>
                <th>涂层登记编号</th>
                <th>生效版本</th>
                <th>检测段落</th>
                <th>核对结果</th>
                <th>原因</th>
                <th>对应评估单</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(item, index) in receptionResult"
                :key="index"
                :data-testid="`reception-log-${item.登记编号}`"
              >
                <td>{{ item.接收时刻 }}</td>
                <td>{{ item.文件名 }}</td>
                <td>{{ item.登记编号 }}</td>
                <td>{{ item.生效版本 }}</td>
                <td>{{ item.检测段落 }}</td>
                <td>{{ item.核对结果 }}</td>
                <td>{{ item.原因 || '—' }}</td>
                <td>{{ item.对应评估登记编号 ?? '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <p v-else-if="receptionSearched" class="panel-desc" data-testid="reception-empty">
        没有查到该涂层登记编号的接收记录。
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'

import {
  getAssessmentCredential,
  latestReceptionEvent,
  listAssessmentMaterials,
  listEntries,
  queryReceptionByCoating,
} from '@/api/local-service'
import type { AssessmentCredential, ReceivedMaterial, ReceptionEvent } from '@/data/types'
import type { ReceptionLogEntry } from '@/data/review-store'

const props = defineProps<{ tick: number }>()

const latest = ref<ReceptionEvent | null>(null)
const credentialQuery = ref('')
const receptionQuery = ref('')
const receptionSearched = ref(false)
const credentialResult = ref<{
  reg: string
  status: string
  materials: ReceivedMaterial[]
  credential: AssessmentCredential | null
} | null>(null)
const receptionResult = ref<ReceptionLogEntry[]>([])

function refreshLatest() {
  latest.value = latestReceptionEvent() ?? null
}

function queryCredential() {
  const reg = credentialQuery.value.trim()
  if (!reg) {
    credentialResult.value = null
    return
  }
  const row = listEntries('corrosion').items.find((item) => String(item['登记编号'] ?? '') === reg)
  credentialResult.value = {
    reg,
    status: row ? String(row.status) : '未找到该评估单',
    materials: listAssessmentMaterials(reg),
    credential: getAssessmentCredential(reg) ?? null,
  }
}

function queryReception() {
  receptionSearched.value = true
  receptionResult.value = queryReceptionByCoating(receptionQuery.value)
}

onMounted(refreshLatest)
watch(
  () => props.tick,
  () => {
    refreshLatest()
    if (credentialQuery.value.trim()) queryCredential()
    if (receptionQuery.value.trim()) queryReception()
  },
)
</script>

<style scoped>
.review-panel {
  margin-top: 18px;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px;
}
.review-panel h3 {
  margin: 0 0 6px;
  font-size: 16px;
}
.review-panel h4 {
  margin: 14px 0 6px;
  font-size: 14px;
}
.review-panel h5 {
  margin: 10px 0 6px;
  font-size: 13px;
}
.panel-desc {
  color: var(--muted);
  font-size: 12px;
  margin: 4px 0;
}
.review-block {
  margin-top: 12px;
}
.review-query {
  display: flex;
  gap: 8px;
  margin: 8px 0;
}
.review-query input {
  flex: 0 1 280px;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 8px;
  font: inherit;
}
.note-cell {
  white-space: pre-wrap;
}
</style>
