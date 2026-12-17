<script setup lang="ts">
import { computed } from 'vue'
import type { AnnouncementChannel, AnnouncementPlatform } from '../api/adminAnnouncements'

const props = defineProps<{
  options: readonly AnnouncementChannel[]
  modelValue: readonly AnnouncementPlatform[]
  inline?: boolean
  disabled?: boolean
  loading?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [platforms: AnnouncementPlatform[]] }>()

const values = computed(() => props.options.map(option => option.value))
const allSelected = computed(() => values.value.length > 0 && values.value.every(value => props.modelValue.includes(value)))

// 列表用一个标签显示全部。保存时始终发送实际渠道，避免新渠道上线后扩大旧公告的投放范围。
const allTag = '__all__'
const inlineValue = computed(() => allSelected.value ? [allTag] : props.modelValue)
function selectInline(selected: string[]) {
  const channels = selected.filter(value => value !== allTag)
  if (selected.includes(allTag) && !allSelected.value) {
    emit('update:modelValue', [...values.value])
  } else {
    emit('update:modelValue', channels)
  }
}
</script>

<template>
  <el-select
    v-if="inline" size="small" multiple collapse-tags collapse-tags-tooltip
    :model-value="inlineValue"
    :disabled="disabled || !values.length" :loading="loading"
    @change="selectInline"
  >
    <el-option label="全部" :value="allTag" />
    <el-option v-for="option in options" :key="option.value" :label="option.label" :value="option.value" />
  </el-select>
  <div v-else class="platforms">
    <el-checkbox
      :model-value="allSelected" :indeterminate="modelValue.length > 0 && !allSelected"
      :disabled="disabled || !values.length"
      @change="emit('update:modelValue', $event ? [...values] : [])"
    >
      全部
    </el-checkbox>
    <el-checkbox-group
      :model-value="[...modelValue]" :disabled="disabled"
      @update:model-value="emit('update:modelValue', $event as string[])"
    >
      <el-checkbox v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</el-checkbox>
    </el-checkbox-group>
  </div>
</template>

<style scoped>
.platforms {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
}
</style>
