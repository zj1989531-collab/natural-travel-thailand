import { describe, expect, it } from 'vitest'
import { recordSaveStatus, stageRecordSaveReceipt, takeRecordSaveReceipt, type RecordSaveReceipt } from './record-save-receipt'

const storage = () => {
  const map = new Map<string, string>()
  return () => ({
    setItem: (k: string, v: string) => { map.set(k, v) },
    getItem: (k: string) => map.get(k) ?? null,
    removeItem: (k: string) => { map.delete(k) }
  })
}
const item: RecordSaveReceipt = { id: 'order', accountId: 'owner', kind: 'new', savedAt: 50_000 }

describe('record save receipts', () => {
  it('can be consumed exactly once by the same account', () => {
    const s = storage()
    expect(stageRecordSaveReceipt(s, item)).toBe(true)
    expect(takeRecordSaveReceipt(s, 'owner', 50_001)).toEqual(item)
    expect(takeRecordSaveReceipt(s, 'owner', 50_002)).toBeNull()
  })

  it('does not show a previous, unrecognized, or expired receipt', () => {
    const s = storage()
    stageRecordSaveReceipt(s, item)
    expect(takeRecordSaveReceipt(s, 'other', 50_001)).toBeNull()
    stageRecordSaveReceipt(s, item)
    expect(takeRecordSaveReceipt(s, 'owner', 170_001)).toBeNull()
    stageRecordSaveReceipt(s, { ...item, kind: 'invalid' } as unknown as RecordSaveReceipt)
    expect(takeRecordSaveReceipt(s, 'owner', 50_001)).toBeNull()
  })

  it('does not reload via a receipt if storage is unavailable', () => {
    const blocked = () => { throw new Error('unavailable') }
    expect(stageRecordSaveReceipt(blocked, item)).toBe(false)
    expect(takeRecordSaveReceipt(blocked, 'owner')).toBeNull()
  })

  it('distinguishes saved, pending, failed sync, and missing records', () => {
    expect(recordSaveStatus(false, 'synced')).toBe('记录已保存在当前设备。')
    expect(recordSaveStatus(true, 'pending')).toMatch('待同步')
    expect(recordSaveStatus(true, 'synced')).toBe('已同步到云端。')
    expect(recordSaveStatus(true, 'error')).toMatch('同步未完成')
    expect(recordSaveStatus(true)).toMatch('不要重复录入')
  })
})
