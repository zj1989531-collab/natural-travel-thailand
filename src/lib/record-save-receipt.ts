import type { SyncStatus } from '../types'

const key = 'ticket-profit-ledger:record-save-receipt'
type ReceiptStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export interface RecordSaveReceipt {
  id: string
  accountId: string
  kind: 'new' | 'edit'
  savedAt: number
}

export function stageRecordSaveReceipt(storage: () => ReceiptStorage, receipt: RecordSaveReceipt): boolean {
  try {
    storage().setItem(key, JSON.stringify(receipt))
    return true
  } catch {
    return false
  }
}

// The receipt holds no guest information or financial amounts. Read it once,
// and never show a previous account's receipt after a fresh sign-in.
export function takeRecordSaveReceipt(storage: () => ReceiptStorage, accountId: string, now = Date.now()): RecordSaveReceipt | null {
  try {
    const store = storage()
    const raw = store.getItem(key)
    if (!raw) return null
    store.removeItem(key)
    const data: Partial<RecordSaveReceipt> | null = JSON.parse(raw)
    if (!accountId || !data || typeof data.id !== 'string' || !data.id || data.accountId !== accountId ||
        (data.kind !== 'new' && data.kind !== 'edit') || typeof data.savedAt !== 'number' ||
        !Number.isFinite(data.savedAt) || now < data.savedAt || now - data.savedAt > 120_000) return null
    return { id: data.id, accountId, kind: data.kind, savedAt: data.savedAt }
  } catch {
    return null
  }
}

export function recordSaveStatus(cloud: boolean, status?: SyncStatus): string {
  if (!status) return '已完成本机保存，但刷新后未找到这条记录。请先核对，不要重复录入。'
  if (!cloud) return '记录已保存在当前设备。'
  if (status === 'synced') return '已同步到云端。'
  if (status === 'error') return '已保存在本机，同步未完成，请查看同步状态。'
  return '已保存在本机，待同步到云端。'
}
