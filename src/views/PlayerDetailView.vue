<script setup lang="ts">
import { ArrowLeft, Refresh } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import 'element-plus/es/components/message-box/style/css'
import 'element-plus/es/components/message/style/css'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { editRebuildPlayerData, getRebuildPlayer, type RebuildPlayer, type RebuildPlayerDataEdit, type RebuildPlayerDataField } from '../api/adminRebuild'
import { ApiRequestError } from '../api/types'
import { useAuthStore } from '../stores/auth'
const route = useRoute(), router = useRouter()
const player = ref<RebuildPlayer | null>(null), loading = ref(false), errorMessage = ref('')
const auth = useAuthStore()
const canEdit = computed(() => auth.hasPermission('assets:adjust'))
const fieldOptions = {
  coins: { label: '金币', max: 99999999, min: 0 },
  energy: { label: '体力', max: 10, min: 0 },
  undo: { label: '撤回道具', max: 9999, min: 0 },
  refresh: { label: '刷新道具', max: 9999, min: 0 },
  hint: { label: '提示道具', max: 9999, min: 0 },
  noAd: { label: '免广告道具', max: 9999, min: 0 },
  currentLevel: { label: '当前关卡', max: 150, min: 1 },
} satisfies Record<RebuildPlayerDataField, { label: string; max: number; min: number }>
const fields = Object.keys(fieldOptions) as RebuildPlayerDataField[]
const editVisible = ref(false), editError = ref(''), submitting = ref(false)
const draft = ref({} as Record<RebuildPlayerDataField, string>)
const retryRequest = ref<RebuildPlayerDataEdit | null>(null)
function currentValues(value: RebuildPlayer) {
  return { coins: value.assets?.coins ?? 0, energy: value.assets?.energy ?? 10,
    undo: value.assets?.tools.undo ?? 0, refresh: value.assets?.tools.refresh ?? 0,
    hint: value.assets?.tools.hint ?? 0, noAd: value.assets?.tools.noAd ?? 0,
    currentLevel: value.progress?.currentLevel ?? 1 }
}
function fillDraft(value: RebuildPlayer) {
  const values = currentValues(value)
  draft.value = Object.fromEntries(fields.map(field => [field, String(values[field])])) as Record<RebuildPlayerDataField, string>
}
const changes = computed(() => {
  const result: Partial<Record<RebuildPlayerDataField, number>> = {}
  if (!player.value) return result
  const values = currentValues(player.value)
  for (const field of fields) if ((field === 'currentLevel' || player.value.assets) && Number(draft.value[field]) !== values[field]) result[field] = Number(draft.value[field])
  return result
})
const formValid = computed(() => !!player.value && fields.every(field => {
  if (field !== 'currentLevel' && !player.value!.assets) return true
  const raw = draft.value[field]?.trim() ?? '', value = Number(raw), option = fieldOptions[field]
  return /^\d+$/.test(raw) && Number.isSafeInteger(value) && value >= option.min && value <= option.max
}) && Object.keys(changes.value).length > 0)
let generation = 0
function isCurrent(ticket: number, id: string) { return ticket === generation && id === String(route.params.playerId) }
function openEdit() {
  if (!canEdit.value || !player.value || submitting.value) return
  if (!retryRequest.value) { fillDraft(player.value); editError.value = '' }
  editVisible.value = true
}
async function load() {
  const ticket = ++generation, id = String(route.params.playerId)
  player.value = null; loading.value = true; errorMessage.value = ''
  try {
    const value = await getRebuildPlayer(id)
    if (isCurrent(ticket, id)) {
      if (value.id !== id) throw new Error('返回的玩家与当前账号不一致')
      player.value = value
      if (editVisible.value && !retryRequest.value) fillDraft(value)
    }
  } catch (error) {
    if (ticket === generation) errorMessage.value = error instanceof Error ? error.message : '用户详情加载失败'
  } finally { if (ticket === generation) loading.value = false }
}
const canResetFirst = computed(() => !!player.value && (player.value.progress?.currentLevel ?? 1) === 1
  && !Object.keys(changes.value).length && !retryRequest.value && !submitting.value)
async function submitEdit(resetFirst = false) {
  const activePlayer = player.value
  if (!canEdit.value || !activePlayer || !editVisible.value || submitting.value || loading.value) return
  const ticket = generation, id = activePlayer.id
  if (!isCurrent(ticket, id) || (resetFirst ? !canResetFirst.value : !retryRequest.value && !formValid.value)) return
  const values = currentValues(activePlayer)
  const updated = resetFirst ? { currentLevel: 1 } : { ...changes.value }
  const request = retryRequest.value ?? {
    opId: globalThis.crypto.randomUUID(), changes: updated,
    expected: { adminRevision: activePlayer.assets?.adminRevision ?? 0, walletRevision: activePlayer.assets?.walletRevision ?? 0,
      values: Object.fromEntries(Object.keys(updated).map(key => [key, values[key as RebuildPlayerDataField]])) },
  }
  submitting.value = true; editError.value = ''
  let refresh = false
  try {
    if (!retryRequest.value && request.changes.currentLevel !== undefined) {
      try {
        const target = request.changes.currentLevel
        const action = target === 1 ? '重置新手引导' : target < values.currentLevel ? '回退关卡' : '推进关卡'
        const extra = target === 1 ? '将从头播放新手引导。' : target < values.currentLevel && target <= 5 ? '将重新播放对应的新手引导。' : ''
        await ElMessageBox.confirm(
          `玩家 ${id} 将从第 ${values.currentLevel} 关调整到第 ${target} 关。原关卡的续玩存档将失效。${extra}确认保存本次修改吗？`,
          `确认${action}`,
          { type: 'warning', confirmButtonText: '确认修改', cancelButtonText: '取消', closeOnClickModal: false },
        )
      } catch { return }
      if (!isCurrent(ticket, id) || !canEdit.value || !editVisible.value) return
    }
    const result = await editRebuildPlayerData(id, request)
    if (!isCurrent(ticket, id)) return
    if (result.player.id !== id || result.player.platform !== activePlayer.platform) throw new Error('返回的玩家与当前账号不一致')
    player.value = result.player; retryRequest.value = null; editVisible.value = false
    ElMessage.success('用户数据已保存')
  } catch (error) {
    if (!isCurrent(ticket, id)) return
    if (error instanceof ApiRequestError && error.status === 409 && error.code !== 'ENVIRONMENT_MISMATCH') {
      retryRequest.value = null; editError.value = `${error.message}。请重新编辑后保存。`; refresh = true
    } else if (error instanceof ApiRequestError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.code !== 'ENVIRONMENT_MISMATCH') {
      retryRequest.value = null; editError.value = error.message
    } else {
      retryRequest.value = request
      editError.value = error instanceof ApiRequestError && error.code === 'ENVIRONMENT_MISMATCH'
        ? error.message : '暂未确认保存结果，请重试本次保存。'
    }
  } finally { if (isCurrent(ticket, id)) submitting.value = false }
  if (refresh) await load()
}
function time(value?: number) { return value ? new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'medium' }).format(value) : '--' }
watch(() => route.params.playerId, () => {
  editVisible.value = false; submitting.value = false; retryRequest.value = null; editError.value = ''
  void load()
}, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => { generation++ })
</script>
<template>
  <section v-loading="loading">
    <el-button text :icon="ArrowLeft" @click="router.push('/players')">返回用户列表</el-button>
    <header class="page-heading"><h1>用户详情 · {{ route.params.playerId }}</h1><el-button :icon="Refresh" :loading="loading" :disabled="submitting || !!retryRequest" @click="load">刷新</el-button></header>
    <el-alert v-if="errorMessage" :title="errorMessage" type="error" :closable="false" show-icon />
    <template v-if="player">
      <el-card shadow="never">
        <template #header><strong>玩家资料</strong></template>
        <div class="profile"><el-avatar :size="64" :src="player.profile?.avatarUrl || ''">猫</el-avatar><strong>{{ player.profile?.nickName || '未设置昵称' }}</strong><el-button v-if="canEdit" type="primary" plain :disabled="submitting" @click="openEdit">编辑用户数据</el-button></div>
        <el-descriptions :column="2" border>
          <el-descriptions-item label="用户 ID">{{ player.id }}</el-descriptions-item><el-descriptions-item label="平台">{{ player.platform === 'wechat' ? '微信' : '抖音' }}</el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ time(player.createdAt) }}</el-descriptions-item><el-descriptions-item label="最近登录">{{ time(player.lastLoginAt) }}</el-descriptions-item>
        </el-descriptions>
      </el-card>
      <el-card shadow="never">
        <template #header>
          <div class="assets-heading">
            <div><strong>玩家资产</strong><small> · 查询时间 {{ time(player.snapshotAt) }}</small></div>
          </div>
        </template>
        <el-descriptions v-if="player.assets" :column="3" border>
          <el-descriptions-item label="金币">{{ player.assets.coins }}</el-descriptions-item>
          <el-descriptions-item label="当前体力">{{ player.assets.energy }} / {{ player.assets.energyMax }}</el-descriptions-item><el-descriptions-item label="下次恢复">{{ player.assets.energy === player.assets.energyMax ? '体力已满' : time(player.assets.energyRecoverAt) }}</el-descriptions-item>
          <el-descriptions-item label="撤回道具">{{ player.assets.tools.undo }}</el-descriptions-item><el-descriptions-item label="刷新道具">{{ player.assets.tools.refresh }}</el-descriptions-item><el-descriptions-item label="提示道具">{{ player.assets.tools.hint }}</el-descriptions-item><el-descriptions-item label="免广告道具">{{ player.assets.tools.noAd }}</el-descriptions-item>
        </el-descriptions>
        <el-empty v-else description="玩家尚未初始化云端资产" :image-size="64" />
      </el-card>
      <el-card shadow="never">
        <template #header><strong>游戏进度</strong></template>
        <el-descriptions v-if="player.progress" :column="3" border><el-descriptions-item label="最高已通关">第 {{ player.progress.highestClearedLevel }} 关</el-descriptions-item><el-descriptions-item label="当前关卡">第 {{ player.progress.currentLevel }} 关</el-descriptions-item><el-descriptions-item label="进度更新时间">{{ time(player.progress.saveUpdatedAt) }}</el-descriptions-item></el-descriptions>
        <el-empty v-else description="暂无云端通关记录" :image-size="64" />
      </el-card>
    </template>
    <el-dialog
      v-if="canEdit"
      :key="String(route.params.playerId)"
      v-model="editVisible"
      title="编辑用户数据"
      width="min(480px, calc(100vw - 32px))"
      :close-on-click-modal="false"
      :close-on-press-escape="!submitting"
      :show-close="!submitting"
    >
      <el-alert v-if="editError" :title="editError" type="error" show-icon :closable="false" />
      <el-form label-width="110px" class="edit-form" @submit.prevent="submitEdit()">
        <el-form-item v-for="(option, field) in fieldOptions" :key="field" :label="option.label">
          <el-input
            v-model="draft[field]" :aria-label="option.label" inputmode="numeric"
            :disabled="submitting || !!retryRequest || (field !== 'currentLevel' && !player?.assets)"
          />
        </el-form-item>
      </el-form>
      <small>关卡可向前或向后调整。调到第 1 关会重置新手引导。</small>
      <template #footer>
        <el-button v-if="canResetFirst" type="warning" plain @click="submitEdit(true)">重置新手引导</el-button>
        <el-button :disabled="submitting" @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" :disabled="!player || loading || (!retryRequest && !formValid)" @click="submitEdit()">
          {{ retryRequest ? '重试保存' : '保存' }}
        </el-button>
      </template>
    </el-dialog>
  </section>
</template>
<style scoped>
.page-heading { display: flex; justify-content: space-between; align-items: center; }
.el-card { margin-top: 18px; }
.assets-heading { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.edit-form { margin-top: 18px; }
.profile { display: flex; gap: 18px; align-items: center; margin-bottom: 18px; }
small { color: #6b7280; font-weight: normal; }
</style>
