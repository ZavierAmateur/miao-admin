import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { reactive } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import PlayerDetailView from './PlayerDetailView.vue'
import { adjustRebuildPlayerAssets, getRebuildPlayer, type RebuildPlayer } from '../api/adminRebuild'
import { ApiRequestError } from '../api/types'
import { useAuthStore } from '../stores/auth'
const { route } = vi.hoisted(() => ({ route: { current: null as unknown } }))
vi.mock('vue-router', () => ({ useRoute: () => route.current, useRouter: () => ({ push: vi.fn() }) }))
vi.mock('../api/adminRebuild', () => ({ getRebuildPlayer: vi.fn(), adjustRebuildPlayerAssets: vi.fn() }))
const snapshot = (id: string): RebuildPlayer => ({ id, platform: 'wechat', appId: 'wx', createdAt: 1, lastLoginAt: 2, snapshotAt: 3, profile: { nickName: '玩家' + id, avatarUrl: '', updatedAt: 1 }, assets: null, progress: null })
describe('玩家详情账号隔离', () => {
  it('路由换玩家清空旧值，丢弃迟到响应，失败不显示旧账号资料', async () => {
    const state = reactive({ params: { playerId: '10000002' } })
    route.current = state
    let finishFirst!: (value: RebuildPlayer) => void
    vi.mocked(getRebuildPlayer).mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve }))
      .mockResolvedValueOnce(snapshot('10000003')).mockRejectedValueOnce(new Error('读取失败'))
    const wrapper = mount(PlayerDetailView, { global: { plugins: [createPinia()], directives: { loading: () => {} }, renderStubDefaultSlot: true, stubs: { ElCard: { template: '<div><slot name="header"/><slot/></div>' } } } })
    state.params.playerId = '10000003'
    await flushPromises()
    expect(wrapper.text()).toContain('玩家10000003')
    finishFirst(snapshot('10000002'))
    await flushPromises()
    expect(wrapper.text()).not.toContain('玩家10000002')
    state.params.playerId = '10000004'
    await flushPromises()
    expect(wrapper.text()).toContain('读取失败')
    expect(wrapper.text()).not.toContain('玩家10000003')
    wrapper.unmount()
  })
})

const withAssets = (id: string, coins = 20, adminRevision = 3, walletRevision = 12): RebuildPlayer => ({
  ...snapshot(id),
  assets: {
    coins, adminRevision, walletRevision,
    energy: 9, energyMax: 10, energyRecoverAt: 5000,
    tools: { undo: 1, refresh: 2, hint: 3, noAd: 4 },
  },
})

const adjustmentApi = vi.mocked(adjustRebuildPlayerAssets)
const detailApi = vi.mocked(getRebuildPlayer)
const adjustmentResult = (player: RebuildPlayer) => ({
  player,
  operation: { opId: 'request-123', asset: 'coins' as const, delta: -4, before: 20, after: 16, createdAt: 4 },
  alreadyApplied: false,
})

async function mountAssets({ writable = true, player = withAssets('10000002') } = {}) {
  adjustmentApi.mockReset()
  detailApi.mockReset().mockResolvedValue(player)
  const state = reactive({ params: { playerId: player.id } })
  route.current = state
  const pinia = createPinia()
  useAuthStore(pinia).setIdentity({
    id: 'admin-1', displayName: '测试运营', role: 'operator',
    permissions: writable ? ['player:read', 'assets:adjust'] : ['player:read'],
  })
  const wrapper = mount(PlayerDetailView, { global: { plugins: [pinia], directives: { loading: () => {} } } })
  await flushPromises()
  const button = (label: string) => {
    const match = wrapper.findAll('button').find(candidate => candidate.text().trim() === label)
    if (!match) throw new Error('缺少按钮：' + label)
    return match
  }
  async function fill() {
    await button('调整资产').trigger('click')
    await wrapper.get('input[type="radio"][value="decrease"]').setValue(true)
    await wrapper.get('input[aria-label="调整数量"]').setValue('4')
    await wrapper.get('textarea[aria-label="调整原因"]').setValue('  测试扣除  ')
  }
  return { wrapper, state, button, fill }
}

describe('玩家资产调整', () => {
  it('只向具备资产写权限的管理员展示入口', async () => {
    const authorized = await mountAssets()
    expect(authorized.button('调整资产').exists()).toBe(true)
    authorized.wrapper.unmount()
    const readonly = await mountAssets({ writable: false })
    expect(readonly.wrapper.text()).toContain('金币')
    expect(readonly.wrapper.findAll('button').some(button => button.text().trim() === '调整资产')).toBe(false)
    readonly.wrapper.unmount()
  })

  it('预览扣除后余额，用预期版本提交并以响应更新金币', async () => {
    const { wrapper, button, fill } = await mountAssets()
    const updated = withAssets('10000002', 16, 4, 13)
    adjustmentApi.mockResolvedValue(adjustmentResult(updated))
    await fill()
    expect(wrapper.text()).toMatch(/20\s*→\s*16/)
    await button('确认调整').trigger('click')
    await flushPromises()
    expect(adjustmentApi).toHaveBeenCalledWith('10000002', {
      asset: 'coins', delta: -4, reason: '测试扣除', expectedRevision: 3, expectedWalletRevision: 12,
      opId: expect.stringMatching(/^[a-zA-Z0-9-]{8,64}$/),
    })
    expect(wrapper.text()).toMatch(/金币\s*16/)
    expect(wrapper.text()).not.toContain('后台金币调整')
    wrapper.unmount()
  })

  it('禁止提交小数、越界金额以及空白原因', async () => {
    const { wrapper, button, fill } = await mountAssets()
    await fill()
    const quantity = wrapper.get('input[aria-label="调整数量"]')
    const reason = wrapper.get('textarea[aria-label="调整原因"]')
    await quantity.setValue('1.5')
    expect(button('确认调整').attributes('disabled')).toBeDefined()
    await quantity.setValue('21')
    expect(button('确认调整').attributes('disabled')).toBeDefined()
    await quantity.setValue('20')
    await reason.setValue('  ')
    expect(button('确认调整').attributes('disabled')).toBeDefined()
    expect(adjustmentApi).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('拦截重复提交，网络失败后用同一操作的原版本和标识重试', async () => {
    const { wrapper, button, fill } = await mountAssets()
    let reject!: (error: Error) => void
    adjustmentApi.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail }))
      .mockResolvedValueOnce({ ...adjustmentResult(withAssets('10000002', 16, 4, 13)), alreadyApplied: true })
    await fill()
    const confirm = button('确认调整')
    await Promise.all([confirm.trigger('click'), confirm.trigger('click')])
    expect(adjustmentApi).toHaveBeenCalledTimes(1)
    reject(new TypeError('Failed to fetch'))
    await flushPromises()
    await button('重试调整').trigger('click')
    await flushPromises()
    expect(adjustmentApi).toHaveBeenCalledTimes(2)
    expect(adjustmentApi.mock.calls[1]).toEqual(adjustmentApi.mock.calls[0])
    expect(wrapper.text()).toMatch(/金币\s*16/)
    wrapper.unmount()
  })

  it('遇到409只读刷新余额，重新确认后才用新版本发起调整', async () => {
    const { wrapper, button, fill } = await mountAssets()
    const updated = withAssets('10000002', 19, 3, 15)
    detailApi.mockResolvedValueOnce(updated)
    adjustmentApi.mockRejectedValueOnce(new ApiRequestError(409, 'ASSET_REVISION_CONFLICT', '资产版本已变化'))
      .mockResolvedValueOnce(adjustmentResult(withAssets('10000002', 15, 4, 16)))
    await fill()
    await button('确认调整').trigger('click')
    await flushPromises()
    expect(detailApi).toHaveBeenCalledTimes(2)
    expect(adjustmentApi).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toMatch(/19\s*→\s*15/)
    await button('确认调整').trigger('click')
    await flushPromises()
    expect(adjustmentApi.mock.calls[1]?.[1]).toMatchObject({ expectedRevision: 3, expectedWalletRevision: 15, delta: -4 })
    expect(adjustmentApi.mock.calls[1]?.[1].opId).not.toBe(adjustmentApi.mock.calls[0]?.[1].opId)
    wrapper.unmount()
  })

  it('切换账号后忽略旧账号的调整回包', async () => {
    const { wrapper, state, button, fill } = await mountAssets()
    let finish!: (value: ReturnType<typeof adjustmentResult>) => void
    adjustmentApi.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    await fill()
    await button('确认调整').trigger('click')
    detailApi.mockResolvedValueOnce(withAssets('10000003', 50))
    state.params.playerId = '10000003'
    await flushPromises()
    finish(adjustmentResult(withAssets('10000002', 16, 4, 13)))
    await flushPromises()
    expect(wrapper.text()).toContain('玩家10000003')
    expect(wrapper.text()).toMatch(/金币\s*50/)
    expect(wrapper.text()).not.toContain('玩家10000002')
    expect(wrapper.find('textarea[aria-label="调整原因"]').exists()).toBe(false)
    expect(button('调整资产').exists()).toBe(true)
    wrapper.unmount()
  })
})
