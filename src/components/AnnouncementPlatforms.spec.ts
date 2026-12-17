import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AnnouncementPlatforms from './AnnouncementPlatforms.vue'

const options = [
  { value: 'wechat', label: '微信' },
  { value: 'douyin', label: '抖音' },
  { value: 'extra', label: '其他渠道' },
]

describe('公告投放平台', () => {
  it('列表可以从单个平台切换为全部，再直接改为指定平台', async () => {
    const wrapper = mount(AnnouncementPlatforms, {
      props: { options, modelValue: ['wechat'], inline: true },
      attachTo: document.body,
    })
    await wrapper.get('.el-select__wrapper').trigger('click')
    await flushPromises()
    const entries = Array.from(document.querySelectorAll<HTMLElement>('.el-select-dropdown__item'))
    expect(entries.map(item => item.textContent?.trim())).toEqual(['全部', '微信', '抖音', '其他渠道'])
    entries[0]!.click()
    expect(wrapper.emitted('update:modelValue')).toEqual([[['wechat', 'douyin', 'extra']]])
    await wrapper.setProps({ modelValue: ['douyin', 'extra', 'wechat'] })
    await flushPromises()
    expect(wrapper.get('.el-select__selection').text()).toContain('全部')
    entries[0]!.click()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([[]])
    entries[2]!.click()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['douyin']])
    wrapper.unmount()
  })

  it('编辑时支持全选、单独取消和动态增加平台，只有主动全选才扩大范围', async () => {
    const wrapper = mount(AnnouncementPlatforms, {
      props: { options, modelValue: ['wechat'] },
    })
    const boxes = wrapper.findAll('input[type="checkbox"]')
    expect(wrapper.findAll('.el-checkbox')[0]!.text()).toBe('全部')
    await boxes[0]!.setValue(true)
    expect(wrapper.emitted('update:modelValue')).toEqual([[['wechat', 'douyin', 'extra']]])
    await wrapper.setProps({ modelValue: options.map(o => o.value) })
    await boxes[1]!.setValue(false)
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['douyin', 'extra']])
    await wrapper.setProps({ options: [...options, { value: 'new', label: '新增' }] })
    expect((boxes[0]!.element as HTMLInputElement).checked).toBe(false)
    expect(wrapper.emitted('update:modelValue')).toHaveLength(2)
    wrapper.unmount()
  })
})
