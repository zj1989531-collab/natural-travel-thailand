import type { TicketRecord } from '../types'
import { getRefundState } from './refunds'

export interface ReportCounts {
  accountingRecordCount: number
  effectiveOrderCount: number
  refundedOrderCount: number
}

// Detail rows stay in accounting totals; lines sharing an order group count once as an order.
export const buildReportCounts = (records: TicketRecord[]): ReportCounts => {
  const countedOrders = new Set<string>()
  const countedRefundedOrders = new Set<string>()
  return records.reduce((counts, ticket) => {
    if (ticket.deletedAt) return counts
    const refund = getRefundState(ticket)
    const orderKey = ticket.orderGroupId ? `group:${ticket.orderGroupId}` : `ticket:${ticket.id}`
    counts.accountingRecordCount++
    if (ticket.entryMode !== 'profit_only' && !refund.full && !countedOrders.has(orderKey)) {
      countedOrders.add(orderKey)
      counts.effectiveOrderCount++
    }
    if (refund.active.length && !countedRefundedOrders.has(orderKey)) {
      countedRefundedOrders.add(orderKey)
      counts.refundedOrderCount++
    }
    return counts
  }, { accountingRecordCount: 0, effectiveOrderCount: 0, refundedOrderCount: 0 })
}
