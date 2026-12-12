import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../config/runtime', () => ({ runtimeConfig: { environment: 'test', apiBaseUrl: '' } }))
import { checkAdminEnvironment, login } from './adminAuth'
import { apiRequest } from './client'
function response(data: unknown, environment = 'test') {
  return new Response(JSON.stringify({ code: 0, msg: 'ok', data }), { status: 200, headers: { 'content-type': 'application/json', 'x-miao-environment': environment } })
}
describe('后台环境核对', () => {
  beforeEach(() => vi.restoreAllMocks())
  it('登录前拒绝把测试页面连接到正式服务', async () => {
    const fetch = vi.fn().mockResolvedValue(response({ environment: 'production', dataModel: 'rebuild-v1' }, 'production'))
    vi.stubGlobal('fetch', fetch)
    await expect(login('test.admin', 'password')).rejects.toThrow('环境')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('只接受新数据模型，匹配后才调用管理登录', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response({ environment: 'test', dataModel: 'legacy' }))
    vi.stubGlobal('fetch', fetch)
    await expect(checkAdminEnvironment()).rejects.toThrow('数据模型')
    fetch.mockResolvedValueOnce(response({ environment: 'test', dataModel: 'rebuild-v1' }))
      .mockResolvedValueOnce(response({ identity: { id: 'a', permissions: ['player:read'] }, expiresAt: 1 }))
    await expect(login('test.admin', 'password')).resolves.toMatchObject({ expiresAt: 1 })
    expect(fetch.mock.calls[2]?.[0]).toBe('/admin/v1/auth/login')
  })
  it('后续API响应环境不匹配也必须失败', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ items: [] }, 'production')))
    await expect(apiRequest('/admin/v1/players')).rejects.toThrow('环境')
  })
})
