<script setup lang="ts">
import { ArrowLeft, Refresh } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  adjustRebuildPlayerAssets,
  getRebuildPlayer,
  type RebuildAsset,
  type RebuildAssetAdjustment,
  type RebuildPlayer,
} from '../api/adminRebuild'
import { ApiRequestError } from '../api/types'
import { useAuthStore } from '../stores/auth'
const route = useRoute(), router = useRouter()
const player = ref<RebuildPlayer | null>(null), loading = ref(false), errorMessage = ref('')
const auth = useAuthStore()
const canAdjust = computed(() => auth.hasPermission('assets:adjust'))
const assetOptions = {
  coins: { label: '金币', max: 99999999 },
  energy: { label: '体力', max: 10 },
  undo: { label: '撤回道具', max: 9999 },
  refresh: { label: '刷新道具', max: 9999 },
  hint: { label: '提示道具', max: 9999 },
  noAd: { label: '免广告道具', max: 9999 },
} satisfies Record<RebuildAsset, { label: string; max: number }>

const adjustmentVisible = ref(false)
const adjustmentAsset = ref<RebuildAsset>('coins')
const adjustmentDirection = ref<'increase' | 'decrease'>('increase')
const adjustmentQuantity = ref('')
const adjustmentReason = ref('')
const adjustmentError = ref('')
const submitting = ref(false)
const retryRequest = ref<RebuildAssetAdjustment | null>(null)

const balance = computed(() => {
  const assets = player.value?.assets
  const asset = adjustmentAsset.value
  if (asset === 'coins') return assets?.coins ?? 0
  if (asset === 'energy') return assets?.energy ?? assetOptions.energy.max
  return assets?.tools[asset] ?? 0
})
const maxBalance = computed(() => assetOptions[adjustmentAsset.value].max)
const quantity = computed(() => Number(adjustmentQuantity.value.trim()))
const quantityValid = computed(() => /^\d+$/.test(adjustmentQuantity.value.trim())
  && Number.isSafeInteger(quantity.value) && quantity.value > 0)
const delta = computed(() => adjustmentDirection.value === 'increase' ? quantity.value : -quantity.value)
const nextBalance = computed(() => balance.value + delta.value)
const withinLimits = computed(() => quantityValid.value && nextBalance.value >= 0 && nextBalance.value <= maxBalance.value)
const reason = computed(() => adjustmentReason.value.trim())
const formValid = computed(() => withinLimits.value && reason.value.length >= 2 && reason.value.length <= 200)

let generation = 0

function isCurrent(ticket: number, id: string) {
  return ticket === generation && id === String(route.params.playerId)
}

function openAdjustment() {
  if (!canAdjust.value || !player.value || submitting.value) return
  if (!retryRequest.value) {
    adjustmentAsset.value = 'coins'
    adjustmentDirection.value = 'increase'
    adjustmentQuantity.value = ''
    adjustmentReason.value = ''
    adjustmentError.value = ''
  }
  adjustmentVisible.value = true
}
async function load() {
  const ticket = ++generation
  const id = String(route.params.playerId)
  player.value = null
  loading.value = true
  errorMessage.value = ''
  try {
    const value = await getRebuildPlayer(id)
    if (isCurrent(ticket, id)) {
      if (value.id !== id) throw new Error('返回的玩家与当前账号不一致')
      player.value = value
    }
  } catch (error) {
    if (ticket === generation) errorMessage.value = error instanceof Error ? error.message : '用户详情加载失败'
  } finally { if (ticket === generation) loading.value = false }
}
async function submitAdjustment() {
  const activePlayer = player.value
  if (!canAdjust.value || !activePlayer || !adjustmentVisible.value || submitting.value || loading.value) return
  const ticket = generation
  const id = activePlayer.id
  if (!isCurrent(ticket, id) || (!retryRequest.value && !formValid.value)) return
  let request = retryRequest.value
  if (!request) {
    const asset = adjustmentAsset.value
    const adjustment = {
      delta: delta.value,
      reason: reason.value,
      opId: globalThis.crypto.randomUUID(),
      expectedRevision: activePlayer.assets?.adminRevision ?? 0,
    }
    request = asset === 'coins'
      ? { ...adjustment, asset, expectedWalletRevision: activePlayer.assets?.walletRevision ?? 0 }
      : { ...adjustment, asset }
  }

  submitting.value = true
  adjustmentError.value = ''
  let refresh = false
  try {
    const result = await adjustRebuildPlayerAssets(id, request)
    if (!isCurrent(ticket, id)) return
    if (result.player.id !== id || result.player.platform !== activePlayer.platform) {
      throw new Error('返回的玩家与当前账号不一致')
    }
    player.value = result.player
    retryRequest.value = null
    adjustmentVisible.value = false
    const { before, after } = result.operation
    ElMessage.success(`${assetOptions[request.asset].label}已调整（${before} → ${after}）`)
  } catch (error) {
    if (!isCurrent(ticket, id)) return
    if (error instanceof ApiRequestError && error.status === 409 && error.code !== 'ENVIRONMENT_MISMATCH') {
      retryRequest.value = null
      adjustmentError.value = `${error.message}。请核对刷新后的余额，再确认调整。`
      refresh = true
    } else if (error instanceof ApiRequestError && error.status >= 400 && error.status < 500
      && error.status !== 408 && error.code !== 'ENVIRONMENT_MISMATCH') {
      retryRequest.value = null
      adjustmentError.value = error.message
    } else {
      // A timeout or server error can occur after the write. Reuse the full intent.
      retryRequest.value = request
      adjustmentError.value = error instanceof ApiRequestError && error.code === 'ENVIRONMENT_MISMATCH'
        ? error.message
        : '暂未确认调整结果。重试将继续查询或完成本次操作。'
    }
  } finally {
    if (isCurrent(ticket, id)) submitting.value = false
  }
  if (refresh) await load()
}

function time(value?: number) { return value ? new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'medium' }).format(value) : '--' }
watch(() => route.params.playerId, () => {
  adjustmentVisible.value = false
  submitting.value = false
  retryRequest.value = null
  adjustmentError.value = ''
  void load()
}, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => { generation++ })
</script>
<template>
  <section v-loading="loading">
    <el-button text :icon="ArrowLeft" @click="router.push('/players')">返回用户列表</el-button>
    <header class="page-heading"><h1>用户详情 · {{ route.params.playerId }}</h1><el-button :icon="Refresh" :loading="loading" :disabled="submitting" @click="load">刷新</el-button></header>
    <el-alert v-if="errorMessage" :title="errorMessage" type="error" :closable="false" show-icon />
    <template v-if="player">
      <el-card shadow="never">
        <template #header><strong>玩家资料</strong></template>
        <div class="profile"><el-avatar :size="64" :src="player.profile?.avatarUrl || ''">猫</el-avatar><strong>{{ player.profile?.nickName || '未设置昵称' }}</strong></div>
        <el-descriptions :column="2" border>
          <el-descriptions-item label="用户 ID">{{ player.id }}</el-descriptions-item><el-descriptions-item label="平台">{{ player.platform === 'wechat' ? '微信' : '抖音' }}</el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ time(player.createdAt) }}</el-descriptions-item><el-descriptions-item label="最近登录">{{ time(player.lastLoginAt) }}</el-descriptions-item>
        </el-descriptions>
      </el-card>
      <el-card shadow="never">
        <template #header>
          <div class="assets-heading">
            <div><strong>玩家资产</strong><small> · 查询时间 {{ time(player.snapshotAt) }}</small></div>
            <el-button v-if="canAdjust" size="small" type="primary" plain :disabled="submitting" @click="openAdjustment">
              调整资产
            </el-button>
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
      v-if="canAdjust"
      :key="String(route.params.playerId)"
      v-model="adjustmentVisible"
      title="调整资产"
      width="min(480px, calc(100vw - 32px))"
      :close-on-click-modal="false"
      :close-on-press-escape="!submitting"
      :show-close="!submitting"
    >
      <el-alert v-if="adjustmentError" :title="adjustmentError" type="error" show-icon :closable="false" />
      <el-form label-position="top" class="adjustment-form" @submit.prevent="submitAdjustment">
        <el-form-item label="资产" required>
          <el-select v-model="adjustmentAsset" aria-label="资产" :disabled="submitting || !!retryRequest">
            <el-option v-for="(option, asset) in assetOptions" :key="asset" :label="option.label" :value="asset" />
          </el-select>
        </el-form-item>
        <el-form-item label="操作" required>
          <el-radio-group v-model="adjustmentDirection" aria-label="操作" :disabled="submitting || !!retryRequest">
            <el-radio value="increase">增加</el-radio>
            <el-radio value="decrease">扣除</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="数量" required>
          <el-input
            v-model="adjustmentQuantity"
            aria-label="调整数量"
            inputmode="numeric"
            placeholder="输入正整数"
            :disabled="submitting || !!retryRequest"
          />
        </el-form-item>
        <el-form-item label="原因" required>
          <el-input
            v-model="adjustmentReason"
            aria-label="调整原因"
            type="textarea"
            :rows="2"
            maxlength="200"
            show-word-limit
            placeholder="填写 2–200 字"
            :disabled="submitting || !!retryRequest"
          />
        </el-form-item>
      </el-form>
      <div v-if="player && !retryRequest" class="adjustment-preview" aria-live="polite">
        <div>余额预览 <strong>{{ balance }} → {{ withinLimits ? nextBalance : '—' }}</strong></div>
        <small :class="{ 'limit-error': quantityValid && !withinLimits }">允许余额 0–{{ maxBalance }}</small>
        <small v-if="!player.assets"> · 按初始资产预览</small>
      </div>
      <template #footer>
        <el-button :disabled="submitting" @click="adjustmentVisible = false">{{ retryRequest ? '关闭' : '取消' }}</el-button>
        <el-button
          type="primary"
          :loading="submitting"
          :disabled="!player || loading || (!retryRequest && !formValid)"
          @click="submitAdjustment"
        >
          {{ retryRequest ? '重试调整' : '确认调整' }}
        </el-button>
      </template>
    </el-dialog>
  </section>
</template>
<style scoped>
.page-heading { display: flex; justify-content: space-between; align-items: center; }
.el-card { margin-top: 18px; }
.assets-heading { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.adjustment-form { margin-top: 16px; }
.adjustment-preview { padding: 10px 12px; border-radius: 6px; background: var(--el-fill-color-light); }
.adjustment-preview strong { margin-left: 8px; }
.limit-error { color: var(--el-color-danger); }
.profile { display: flex; gap: 18px; align-items: center; margin-bottom: 18px; }
small { color: #6b7280; font-weight: normal; }
</style>
