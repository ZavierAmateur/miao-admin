import { runtimeConfig } from '../config/runtime'
import { ApiRequestError } from './types'
import { apiRequest } from './client'
import type { AdminIdentity } from '../stores/auth'

interface AuthResponse {
  readonly identity: AdminIdentity
  readonly expiresAt: number
}

export async function checkAdminEnvironment(): Promise<void> {
  const value = await apiRequest<{ environment: string; dataModel: string }>('/admin/v1/environment')
  if (runtimeConfig.environment !== 'development' && value.environment !== runtimeConfig.environment) throw new ApiRequestError(409, 'ENVIRONMENT_MISMATCH', '后台环境不匹配，请检查服务配置')
  if (value.dataModel !== 'rebuild-v1') throw new ApiRequestError(409, 'DATA_MODEL_MISMATCH', '后台数据模型不匹配，请检查服务版本')
}

export async function login(account: string, password: string): Promise<AuthResponse> {
  await checkAdminEnvironment()
  return apiRequest('/admin/v1/auth/login', { method: 'POST', body: { account, password } })
}

export async function getCurrentAdmin(): Promise<AuthResponse> {
  await checkAdminEnvironment()
  return apiRequest('/admin/v1/auth/me')
}

export function logout(): Promise<{ readonly loggedOut: true }> {
  return apiRequest('/admin/v1/auth/logout', { method: 'POST' })
}
