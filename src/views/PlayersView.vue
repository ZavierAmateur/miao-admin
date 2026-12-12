<script setup lang="ts">
import { Search } from '@element-plus/icons-vue'
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { listRebuildPlayers, type RebuildPlayer, type RebuildPlatform } from '../api/adminRebuild'
const router = useRouter()
const loading = ref(false)
const errorMessage = ref('')
const rows = ref<RebuildPlayer[]>([])
const nextCursor = ref<string | null>(null)
const cursorHistory = ref<string[]>([])
const filters = reactive<{ playerId: string; platform: '' | RebuildPlatform }>({ playerId: '', platform: '' })
async function load(cursor?: string) {
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await listRebuildPlayers({ playerId: filters.playerId.trim() || undefined, platform: filters.platform || undefined, cursor, limit: 20 })
    rows.value = result.items
    nextCursor.value = result.nextCursor
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : '用户列表加载失败' }
  finally { loading.value = false }
}
async function search() { cursorHistory.value = []; await load() }
async function nextPage() {
  if (!nextCursor.value) return
  cursorHistory.value.push(nextCursor.value)
  await load(nextCursor.value)
}
async function previousPage() { cursorHistory.value.pop(); await load(cursorHistory.value.at(-1)) }
function formatTime(value: number) { return value ? new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(value) : '--' }
onMounted(() => load())
</script>
<template>
  <section>
    <header class="page-heading"><h1>用户管理</h1><p>查看玩家资料、金币、体力、道具和游戏进度。</p></header>
    <el-card shadow="never" class="filter-card">
      <el-form inline @submit.prevent="search">
        <el-form-item label="用户 ID"><el-input v-model="filters.playerId" clearable placeholder="输入完整的8位用户 ID" style="width: 250px" /></el-form-item>
        <el-form-item label="平台"><el-select v-model="filters.platform" clearable placeholder="全部" style="width: 130px"><el-option label="微信" value="wechat" /><el-option label="抖音" value="douyin" /></el-select></el-form-item>
        <el-form-item><el-button type="primary" :icon="Search" :loading="loading" @click="search">查询</el-button></el-form-item>
      </el-form>
    </el-card>
    <el-alert v-if="errorMessage" :title="errorMessage" type="error" :closable="false" show-icon />
    <el-card shadow="never" class="table-card">
      <el-table v-loading="loading" :data="rows" empty-text="暂无玩家数据">
        <el-table-column prop="id" label="用户 ID" min-width="130" />
        <el-table-column label="昵称" min-width="130"><template #default="scope">{{ scope.row.profile?.nickName || '未设置' }}</template></el-table-column>
        <el-table-column label="头像" width="80"><template #default="scope"><el-avatar :size="36" :src="scope.row.profile?.avatarUrl || ''">猫</el-avatar></template></el-table-column>
        <el-table-column label="平台" width="80"><template #default="scope">{{ scope.row.platform === 'wechat' ? '微信' : '抖音' }}</template></el-table-column>
        <el-table-column label="金币" width="100"><template #default="scope">{{ scope.row.assets?.coins ?? '--' }}</template></el-table-column>
        <el-table-column label="体力" width="90"><template #default="scope">{{ scope.row.assets ? `${scope.row.assets.energy}/${scope.row.assets.energyMax}` : '--' }}</template></el-table-column>
        <el-table-column label="最高通关" width="100"><template #default="scope">{{ scope.row.progress?.highestClearedLevel ?? 0 }}</template></el-table-column>
        <el-table-column label="最近登录" min-width="170"><template #default="scope">{{ formatTime(scope.row.lastLoginAt) }}</template></el-table-column>
        <el-table-column label="操作" width="90" fixed="right"><template #default="scope"><el-button link type="primary" @click="router.push(`/players/${scope.row.id}`)">详情</el-button></template></el-table-column>
      </el-table>
      <div class="pager"><el-button :disabled="cursorHistory.length === 0 || loading" @click="previousPage">上一页</el-button><span>第 {{ cursorHistory.length + 1 }} 页</span><el-button :disabled="!nextCursor || loading" @click="nextPage">下一页</el-button></div>
    </el-card>
  </section>
</template>
<style scoped>
.filter-card { margin-bottom: 18px; }
.table-card { margin-top: 18px; }
.pager { display: flex; justify-content: flex-end; align-items: center; gap: 14px; margin-top: 18px; color: #6b7280; }
</style>
