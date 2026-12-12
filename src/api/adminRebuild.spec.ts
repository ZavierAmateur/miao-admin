import { afterEach, describe, expect, it, vi } from 'vitest'
import { adjustRebuildPlayerAssets } from './adminRebuild'

vi.mock('../config/runtime', () => ({ runtimeConfig: { environment: 'test', apiBaseUrl: '' } }))
afterEach(() => vi.unstubAllGlobals())

describe('后台资产调整 API', () => {
  it('发送带会话和版本的 JSON 请求，并返回调整后的玩家及操作信息', async () => {
    const request = { asset: 'noAd', delta: -2, reason: '误发撤回', opId: 'request-123', expectedRevision: 8 } as const
    const response = {
      player: {
        id: '10000003', platform: 'douyin', appId: 'tt', createdAt: 1, lastLoginAt: 2, snapshotAt: 3,
        profile: null, progress: null,
        assets: {
          coins: 16, adminRevision: 9, walletRevision: 4,
          energy: 9, energyMax: 10, energyRecoverAt: 1000,
          tools: { undo: 0, refresh: 0, hint: 0, noAd: 1 },
        },
      },
      operation: { opId: 'request-123', asset: 'noAd', delta: -2, before: 3, after: 1, createdAt: 3 },
      alreadyApplied: false,
    }
    const fetch = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ code: 0, msg: 'ok', data: response }),
      { headers: { 'content-type': 'application/json', 'x-miao-environment': 'test' } },
    ))
    vi.stubGlobal('fetch', fetch)

    await expect(adjustRebuildPlayerAssets('10000003', request)).resolves.toEqual(response)
    expect(fetch).toHaveBeenCalledWith('/admin/v1/players/10000003/assets/adjust', expect.objectContaining({
      method: 'POST', credentials: 'include', body: JSON.stringify(request),
      headers: expect.any(Headers),
    }))
    expect(fetch.mock.calls[0]?.[1].headers.get('content-type')).toBe('application/json')
  })
})
