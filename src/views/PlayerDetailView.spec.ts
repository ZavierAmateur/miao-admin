import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { reactive } from 'vue'
import { ElMessageBox } from 'element-plus'
import { describe, expect, it, vi } from 'vitest'
import PlayerDetailView from './PlayerDetailView.vue'
import { editRebuildPlayerData, getRebuildPlayer, type RebuildPlayer } from '../api/adminRebuild'
import { ApiRequestError } from '../api/types'
import { useAuthStore } from '../stores/auth'
const { route } = vi.hoisted(() => ({ route: { current: null as unknown } }))
vi.mock('vue-router', () => ({ useRoute: () => route.current, useRouter: () => ({ push: vi.fn() }) }))
vi.mock('../api/adminRebuild', () => ({ getRebuildPlayer: vi.fn(), editRebuildPlayerData: vi.fn() }))
const snapshot = (id: string, coins = 300, currentLevel = 19): RebuildPlayer => ({
  id, platform: 'wechat', appId: 'wx', createdAt: 1, lastLoginAt: 2, snapshotAt: 3,
  profile: { nickName: '玩家' + id, avatarUrl: '', updatedAt: 1 },
  assets: { coins, adminRevision: 3, walletRevision: 12, energy: 9, energyMax: 10, energyRecoverAt: 5000, tools: { undo: 1, refresh: 2, hint: 3, noAd: 4 } },
  progress: { highestClearedLevel: currentLevel - 1, currentLevel, saveUpdatedAt: 2 },
})
const editApi = vi.mocked(editRebuildPlayerData), detailApi = vi.mocked(getRebuildPlayer)
const confirmed = 'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>
async function setup(writable = true) {
  const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(confirmed)
  editApi.mockReset(); detailApi.mockReset().mockResolvedValue(snapshot('10000002'))
  const state = reactive({ params: { playerId: '10000002' } }); route.current = state
  const pinia = createPinia()
  useAuthStore(pinia).setIdentity({ id: 'admin-1', displayName: '运营', role: 'admin', permissions: writable ? ['player:read', 'assets:adjust'] : ['player:read'] })
  const wrapper = mount(PlayerDetailView, { global: { plugins: [pinia], directives: { loading: () => {} } } })
  await flushPromises()
  const button = (label: string) => { const item = wrapper.findAll('button').find(b => b.text().trim() === label); if (!item) throw Error('缺少按钮：' + label); return item }
  const open = async () => { await button('编辑用户数据').trigger('click'); await flushPromises() }
  return { wrapper, state, button, open, confirm }
}
describe('编辑用户数据', () => {
  it('取消跳关时保留草稿且不提交资产，重新确认只提交一次', async () => {
    const f = await setup(); await f.open()
    await f.wrapper.get('input[aria-label="当前关卡"]').setValue('25')
    await f.wrapper.get('input[aria-label="金币"]').setValue('500')
    f.confirm.mockRejectedValueOnce('cancel')
    await f.button('保存').trigger('click'); await flushPromises()
    expect(f.confirm).toHaveBeenCalledTimes(1)
    expect(f.confirm.mock.calls[0]?.[0]).toMatch(/19.*25.*存档.*失效/)
    expect(editApi).not.toHaveBeenCalled()
    expect((f.wrapper.get('input[aria-label="金币"]').element as HTMLInputElement).value).toBe('500')
    editApi.mockResolvedValue({ player: snapshot('10000002', 500, 25), alreadyApplied: false })
    await Promise.all([f.button('保存').trigger('click'), f.button('保存').trigger('click')]); await flushPromises()
    expect(f.confirm).toHaveBeenCalledTimes(2); expect(editApi).toHaveBeenCalledTimes(1)
    expect(editApi.mock.calls[0]?.[1].changes).toEqual({ currentLevel: 25, coins: 500 })
    f.wrapper.unmount()
  })
  it('确认框打开时切换用户，旧确认不会提交', async () => {
    const f = await setup(); await f.open()
    await f.wrapper.get('input[aria-label="当前关卡"]').setValue('25')
    let proceed!: () => void
    f.confirm.mockImplementationOnce(() => new Promise(resolve => { proceed = () => resolve(confirmed) }))
    await f.button('保存').trigger('click'); expect(f.confirm).toHaveBeenCalledTimes(1)
    detailApi.mockResolvedValueOnce(snapshot('10000003')); f.state.params.playerId = '10000003'
    proceed(); await flushPromises(); expect(editApi).not.toHaveBeenCalled(); f.wrapper.unmount()
  })
  it('已确认推进关卡后重试同一次保存，无需再次确认', async () => {
    const f = await setup(); await f.open()
    await f.wrapper.get('input[aria-label="当前关卡"]').setValue('25')
    editApi.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ player: snapshot('10000002', 300, 25), alreadyApplied: true })
    await f.button('保存').trigger('click'); await flushPromises()
    await f.button('重试保存').trigger('click'); await flushPromises()
    expect(f.confirm).toHaveBeenCalledTimes(1); expect(editApi.mock.calls[1]).toEqual(editApi.mock.calls[0])
    f.wrapper.unmount()
  })
  it('入口位于资料区，移除旧入口，预填所有数值且未改动不允许保存', async () => {
    const f = await setup(); expect(f.wrapper.text()).not.toContain('调整资产'); await f.open()
    for (const [label, value] of [['金币', '300'], ['体力', '9'], ['撤回道具', '1'], ['刷新道具', '2'], ['提示道具', '3'], ['免广告道具', '4'], ['当前关卡', '19']])
      expect((f.wrapper.get(`input[aria-label="${label}"]`).element as HTMLInputElement).value).toBe(value)
    expect(f.button('保存').attributes('disabled')).toBeDefined(); f.wrapper.unmount()
    const readonly = await setup(false); expect(readonly.wrapper.text()).not.toContain('编辑用户数据'); readonly.wrapper.unmount()
  })
  it('只发送改过的目标值，成功后更新详情并关闭弹窗', async () => {
    const f = await setup(); await f.open()
    await f.wrapper.get('input[aria-label="金币"]').setValue('500'); await f.wrapper.get('input[aria-label="当前关卡"]').setValue('25')
    editApi.mockResolvedValue({ player: snapshot('10000002', 500, 25), alreadyApplied: false })
    await f.button('保存').trigger('click'); await flushPromises()
    expect(editApi).toHaveBeenCalledWith('10000002', {opId: expect.any(String), changes: {coins: 500, currentLevel: 25}, expected: {adminRevision: 3, walletRevision: 12, values: {coins: 300, currentLevel: 19}}})
    expect(f.wrapper.text()).toMatch(/金币\s*500/); expect(f.wrapper.text()).toContain('第 25 关'); f.wrapper.unmount()
  })
  it('禁止关卡小数、空值和越界数量，原关卡不变时可编辑资产', async () => {
    const f = await setup(); await f.open(); const level = f.wrapper.get('input[aria-label="当前关卡"]')
    for (const value of ['-1', '0', '151', '20.5', '']) { await level.setValue(value); expect(f.button('保存').attributes('disabled')).toBeDefined() }
    await level.setValue('19'); await f.wrapper.get('input[aria-label="金币"]').setValue('0'); expect(f.button('保存').attributes('disabled')).toBeUndefined()
    await f.wrapper.get('input[aria-label="体力"]').setValue('11'); expect(f.button('保存').attributes('disabled')).toBeDefined()
    expect(editApi).not.toHaveBeenCalled(); f.wrapper.unmount()
  })
  it('重复点击只提交一次，网络失败后字段冻结并用同一意图重试', async () => {
    const f = await setup(); await f.open(); await f.wrapper.get('input[aria-label="金币"]').setValue('500')
    let reject!: (error: Error) => void
    editApi.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail })).mockResolvedValueOnce({ player: snapshot('10000002', 500), alreadyApplied: true })
    await Promise.all([f.button('保存').trigger('click'), f.button('保存').trigger('click')]); expect(editApi).toHaveBeenCalledTimes(1)
    expect(f.confirm).not.toHaveBeenCalled(); reject(new TypeError('Failed to fetch')); await flushPromises()
    expect(f.wrapper.get('input[aria-label="金币"]').attributes('disabled')).toBeDefined()
    await f.button('重试保存').trigger('click'); await flushPromises(); expect(editApi.mock.calls[1]).toEqual(editApi.mock.calls[0]); f.wrapper.unmount()
  })
  it('冲突时读取新值并清空旧意图，重新编辑后才能保存，不自动重提旧值', async () => {
    const f = await setup(); await f.open(); await f.wrapper.get('input[aria-label="当前关卡"]').setValue('25')
    detailApi.mockResolvedValueOnce(snapshot('10000002', 330, 30)); editApi.mockRejectedValueOnce(new ApiRequestError(409, 'ADMIN_PLAYER_DATA_CONFLICT', '用户数据已变化，请刷新后重新编辑'))
    await f.button('保存').trigger('click'); await flushPromises()
    expect((f.wrapper.get('input[aria-label="当前关卡"]').element as HTMLInputElement).value).toBe('30'); expect(f.button('保存').attributes('disabled')).toBeDefined()
    expect(editApi).toHaveBeenCalledTimes(1); await f.wrapper.get('input[aria-label="当前关卡"]').setValue('31')
    editApi.mockResolvedValue({ player: snapshot('10000002', 330, 31), alreadyApplied: false }); await f.button('保存').trigger('click'); await flushPromises()
    expect(editApi.mock.calls[1]?.[1].opId).not.toBe(editApi.mock.calls[0]?.[1].opId); f.wrapper.unmount()
  })
  it('切换用户清空弹窗，忽略旧请求回包和迟到的详情', async () => {
    const f = await setup(); await f.open(); await f.wrapper.get('input[aria-label="金币"]').setValue('500')
    let finish!: (value: {player: RebuildPlayer; alreadyApplied: boolean}) => void
    editApi.mockImplementationOnce(() => new Promise(resolve => { finish = resolve })); await f.button('保存').trigger('click')
    detailApi.mockResolvedValueOnce(snapshot('10000003', 50)); f.state.params.playerId = '10000003'; await flushPromises()
    finish({ player: snapshot('10000002', 500), alreadyApplied: false }); await flushPromises()
    expect(f.wrapper.text()).toContain('玩家10000003'); expect(f.wrapper.text()).not.toContain('玩家10000002'); expect(f.wrapper.text()).toMatch(/金币\s*50/)
    f.wrapper.unmount()
  })
  it('未初始化资产也能编辑进度，不把默认资产写回服务器', async () => {
    const f = await setup(); detailApi.mockResolvedValueOnce({...snapshot('10000002'), assets: null, progress: null})
    await f.button('刷新').trigger('click'); await flushPromises(); await f.open()
    expect(f.wrapper.get('input[aria-label="金币"]').attributes('disabled')).toBeDefined(); await f.wrapper.get('input[aria-label="当前关卡"]').setValue('5')
    editApi.mockResolvedValue({player:{...snapshot('10000002', 0, 5), assets:null},alreadyApplied:false}); await f.button('保存').trigger('click'); await flushPromises()
    expect(editApi.mock.calls[0]?.[1].changes).toEqual({currentLevel:5}); f.wrapper.unmount()
  })
})

it('回退到第1关必须确认，并能在第1关再次重置引导', async()=>{
 const f=await setup();await f.open();
 editApi.mockResolvedValue({player:snapshot('10000002',300,1),alreadyApplied:false});
 await f.wrapper.get('input[aria-label="当前关卡"]').setValue('1')
 await f.button('保存').trigger('click');await flushPromises()
 expect(f.confirm.mock.calls[0]?.[0]).toMatch(/19.*1.*新手引导/)
 expect(editApi.mock.calls[0]?.[1].changes).toEqual({currentLevel:1})
 await f.open();await f.button('重置新手引导').trigger('click');await flushPromises()
 expect(editApi.mock.calls[1]?.[1].changes).toEqual({currentLevel:1})
 f.wrapper.unmount()
})
