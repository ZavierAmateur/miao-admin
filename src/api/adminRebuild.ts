import { apiRequest } from './client'
export type RebuildPlatform = 'wechat' | 'douyin'
export interface RebuildPlayer {
  readonly id: string
  readonly platform: RebuildPlatform
  readonly appId: string
  readonly createdAt: number
  readonly lastLoginAt: number
  readonly snapshotAt: number
  readonly profile: { readonly nickName: string; readonly avatarUrl: string; readonly updatedAt: number } | null
  readonly assets: {
    readonly coins: number; readonly walletRevision: number; readonly adminRevision: number
    readonly energy: number; readonly energyMax: number; readonly energyRecoverAt: number
    readonly tools: { readonly undo: number; readonly refresh: number; readonly hint: number; readonly noAd: number }
  } | null
  readonly progress: { readonly highestClearedLevel: number; readonly currentLevel: number; readonly saveUpdatedAt: number } | null
}
export function listRebuildPlayers(query: { playerId?: string; platform?: RebuildPlatform; cursor?: string; limit?: number } = {}) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== '') params.set(key, String(value))
  return apiRequest<{ items: RebuildPlayer[]; nextCursor: string | null }>(`/admin/v1/players?${params}`)
}
export function getRebuildPlayer(playerId: string) {
  return apiRequest<RebuildPlayer>(`/admin/v1/players/${encodeURIComponent(playerId)}`)
}

export type RebuildAsset = 'coins' | 'energy' | 'undo' | 'refresh' | 'hint' | 'noAd'

export type RebuildAssetAdjustment = {
  readonly delta: number
  readonly reason: string
  readonly opId: string
  readonly expectedRevision: number
} & (
  | { readonly asset: 'coins'; readonly expectedWalletRevision: number }
  | { readonly asset: Exclude<RebuildAsset, 'coins'>; readonly expectedWalletRevision?: never }
)

export interface RebuildAssetAdjustmentResult {
  readonly player: RebuildPlayer
  readonly operation: {
    readonly opId: string
    readonly asset: RebuildAsset
    readonly delta: number
    readonly before: number
    readonly after: number
    readonly createdAt: number
  }
  readonly alreadyApplied: boolean
}

export function adjustRebuildPlayerAssets(playerId: string, adjustment: RebuildAssetAdjustment) {
  return apiRequest<RebuildAssetAdjustmentResult>(`/admin/v1/players/${encodeURIComponent(playerId)}/assets/adjust`, {
    method: 'POST',
    body: adjustment,
  })
}

export type RebuildPlayerDataField = RebuildAsset | 'currentLevel'
export interface RebuildPlayerDataEdit {
  readonly opId: string
  readonly changes: Partial<Record<RebuildPlayerDataField, number>>
  readonly expected: {
    readonly adminRevision: number
    readonly walletRevision: number
    readonly values: Partial<Record<RebuildPlayerDataField, number>>
  }
}
export function editRebuildPlayerData(playerId: string, input: RebuildPlayerDataEdit) {
  return apiRequest<{ readonly player: RebuildPlayer; readonly alreadyApplied: boolean }>(`/admin/v1/players/${encodeURIComponent(playerId)}/data`, {
    method: 'POST', body: input,
  })
}
