import { getBangkokDate } from './format'
import type { SyncConflictRecord, SyncConflictReason, SyncConflictTable } from './sync-conflicts'

const format = 'ticket-ledger-sync-conflicts' as const
const tables: readonly SyncConflictTable[] = ['tickets', 'projects', 'suppliers', 'ticket_refunds']
const reasons: readonly SyncConflictReason[] = ['remote_newer', 'refund_locked', 'upload_rejected']
export const maxConflictBackupBytes = 4 * 1024 * 1024

type Field = [string, string]
interface BackupRow {
  table: SyncConflictTable
  reason: SyncConflictReason
  recordId: string
  capturedAt: string
  fields: Field[]
}
interface ConflictBackup {
  format: typeof format
  version: 1
  accountId: string
  exportedAt: string
  rows: BackupRow[]
}

const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const nonempty = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const date = (v: unknown): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v))
const badFile = () => new Error('这不是有效的同步冲突备份。')

export function createSyncConflictBackup(records: SyncConflictRecord[], accountId: string, snapshotFields: (row: SyncConflictRecord) => Field[], exportedAt = new Date().toISOString()): ConflictBackup {
  if (!accountId) throw new Error('请先打开原账本账号。')
  const rows = records.filter(row => !row.resolvedAt && row.userId === accountId && row.localRecord.userId === accountId && row.localRecord.id === row.recordId)
    .map(row => {
      const local = row.localRecord
      // Do not use refund details from other owners or records.
      const safeLocal = 'issueDate' in local ? { ...local, refunds: local.refunds?.every(refund => refund.userId === accountId && refund.ticketId === local.id) ? local.refunds : undefined } : local
      return { table: row.table, reason: row.reason, recordId: row.recordId, capturedAt: row.createdAt, fields: snapshotFields({ ...row, localRecord: safeLocal, remoteRecord: null }) }
    })
  if (!rows.length) throw new Error('当前账号没有可备份的待核对记录。')
  return { format, version: 1, accountId, exportedAt, rows }
}

export function parseSyncConflictBackup(text: string, accountId: string): ConflictBackup {
  if (!accountId) throw new Error('请先打开原账本账号。')
  if (new Blob([text]).size > maxConflictBackupBytes) throw new Error('备份文件超过 4 MB，无法预览。')
  let raw: unknown
  try { raw = JSON.parse(text.replace(/^\uFEFF/, '')) } catch { throw badFile() }
  if (!object(raw) || raw.format !== format || raw.version !== 1 || !date(raw.exportedAt) || !Array.isArray(raw.rows)) throw badFile()
  if (raw.accountId !== accountId) throw new Error('备份所属账号与当前账本不同，不能预览。')
  const rows = raw.rows.map((row: unknown): BackupRow => {
    if (!object(row) || !tables.includes(row.table as SyncConflictTable) || !reasons.includes(row.reason as SyncConflictReason) || !nonempty(row.recordId) || !date(row.capturedAt) || !Array.isArray(row.fields) || !row.fields.length || row.fields.length > 64) throw badFile()
    const fields = row.fields.map((field: unknown): Field => {
      if (!Array.isArray(field) || field.length !== 2 || !nonempty(field[0]) || typeof field[1] !== 'string') throw badFile()
      return [field[0], field[1]]
    })
    return { table: row.table as SyncConflictTable, reason: row.reason as SyncConflictReason, recordId: row.recordId, capturedAt: row.capturedAt, fields }
  })
  if (!rows.length) throw badFile()
  return { format, version: 1, accountId, exportedAt: raw.exportedAt, rows }
}

export function downloadSyncConflictBackup(backup: ConflictBackup) {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' })
  if (blob.size > maxConflictBackupBytes) throw new Error('备份超过 4 MB，请先单独复制部分记录再处理。')
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `ticket-ledger-sync-conflicts-${getBangkokDate()}.json`
  try { document.body.append(link); link.click() }
  finally { link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000) }
}
