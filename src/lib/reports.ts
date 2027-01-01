import { isShow69Project } from './show69'
import type { TicketRecord } from '../types'
import { activeTickets, bySupplier, monthDateRange, summarise } from './stats'
import { isCarnivalProject, isKohLarnDayTripProject, ticketSettlementMode } from './project-rules'
import { getEffectivePersonCount, getRefundState } from './refunds'
import { isItemQuantity } from './quantity'
import { cleanProjectLabel, ticketDisplay } from './project-labels'
import { summariseQuantities } from './effective-quantities'
import { isBoxingProject } from './boxing'
import { isShow79Project, mainLedgerTickets } from './show79'
import { getBangkokDate, isValidCalendarDate } from './format'
import { buildReportCounts } from './report-counts'

export const monthlyLedgers = [
  { name: '69秀', label: '69秀', matches: isShow69Project },
  { name: '79秀', label: '79秀', matches: isShow79Project },
  { name: 'MAX 泰拳', label: '泰拳', matches: isBoxingProject },
  { name: '格兰岛跟团一日游', label: '格兰岛', matches: isKohLarnDayTripProject },
  { name: '东方嘉年华', label: '嘉年华', matches: isCarnivalProject }
]

export type ReportMode = 'day' | 'month' | 'range' | 'all'
export interface ReportQuery {
  mode: ReportMode
  date: string
  month: string
  startDate: string
  endDate: string
  supplierId: string
  projectName?: string
  guestName?: string
}

export type ReportShortcut = 'today' | 'this-month' | 'last-month'
export const reportShortcutQuery = (query: ReportQuery, shortcut: ReportShortcut, today = getBangkokDate()): ReportQuery => {
  if (!isValidCalendarDate(today)) throw new Error('当前日期无效，请重新选择报表日期。')
  const currentMonth = today.slice(0, 7)
  if (shortcut === 'today') return { ...query, mode: 'day', date: today, month: currentMonth, startDate: today, endDate: today }
  const previous = new Date(`${currentMonth}-01T00:00:00Z`)
  previous.setUTCMonth(previous.getUTCMonth() - 1)
  const month = shortcut === 'last-month' ? previous.toISOString().slice(0, 7) : currentMonth
  const range = monthDateRange(month)
  return { ...query, mode: 'month', month, date: shortcut === 'last-month' ? range.start : today, startDate: range.start, endDate: range.end }
}

const isCalendarDate = (value: string) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(value)) return false
  const day = Number(value.slice(8))
  return day >= 1 && day <= Number(monthDateRange(value.slice(0, 7)).end.slice(8))
}

export const buildReport = (tickets: TicketRecord[], query: ReportQuery) => {
  const guestName = (query.guestName ?? '').trim()
  const guestSearch = guestName.normalize('NFKC').toLocaleLowerCase()
  const ledger = query.mode === 'month' && monthlyLedgers.find(item => item.name === query.projectName)
  const active = activeTickets(ledger ? tickets.filter(t => ledger.matches(t.projectName)) : mainLedgerTickets(tickets)).filter((ticket) => isCalendarDate(ticket.issueDate))
  const allDates = active.map((ticket) => ticket.issueDate).sort()
  const range = query.mode === 'all' ? { start: allDates[0] ?? query.date, end: allDates.at(-1) ?? query.date }
    : query.mode === 'month' ? monthDateRange(query.month)
    : query.mode === 'day' ? { start: query.date, end: query.date }
      : { start: query.startDate, end: query.endDate }
  if (!isCalendarDate(range.start) || !isCalendarDate(range.end)) throw new Error('请选择有效的报表日期。')
  if (range.start > range.end) throw new Error('开始日期不能晚于结束日期。')

  const selected = active.filter((ticket) =>
    isCalendarDate(ticket.issueDate) && ticket.issueDate >= range.start && ticket.issueDate <= range.end &&
    (!query.supplierId || ticket.supplierId === query.supplierId) &&
    (!guestSearch || (ticket.guestName ?? '').normalize('NFKC').toLocaleLowerCase().includes(guestSearch)) &&
    (ledger || !query.projectName || cleanProjectLabel(ticket.projectName || '未分类项目') === cleanProjectLabel(query.projectName)))
    .map(ticketDisplay)
    .sort((a, b) => a.issueDate.localeCompare(b.issueDate) || (a.issueTime ?? '').localeCompare(b.issueTime ?? '') || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
  const monthlyRecords = selected.filter((ticket) => ticketSettlementMode(ticket) === 'monthly')
  const monthlyIds = new Set(monthlyRecords.map((ticket) => ticket.id))
  const records = query.mode === 'day' ? selected.filter((ticket) => !monthlyIds.has(ticket.id)) : selected
  const headcountRecords = records.filter((ticket) => ticket.entryMode !== 'profit_only' && !getRefundState(ticket).full && !isItemQuantity(ticket))
  const knownHeadcounts = headcountRecords.filter((ticket) => getEffectivePersonCount(ticket) != null)
  // Quantity queries include monthly-settlement tickets even in a daily report.
  // A manual commission is not a ticket; missing headcount is never guessed.
  const quantityRecords = selected.filter((ticket) => ticket.entryMode !== 'profit_only' && !getRefundState(ticket).full && !isItemQuantity(ticket))
  const itemRecords = selected.filter((ticket) => ticket.entryMode !== 'profit_only' && !getRefundState(ticket).full && isItemQuantity(ticket))
  const itemDays = new Map<string, { date: string; recordCount: number; quantityCount: number; unknownCount: number; items: string[] }>()
  for (const ticket of itemRecords) {
    const row = itemDays.get(ticket.issueDate) ?? { date: ticket.issueDate, recordCount: 0, quantityCount: 0, unknownCount: 0, items: [] }
    row.recordCount++
    const itemName = ticket.subItemName?.trim() || ticket.projectName?.trim() || '未命名商品'
    if (!row.items.includes(itemName)) row.items.push(itemName)
    const count = getEffectivePersonCount(ticket)
    if (Number.isInteger(count) && (count ?? 0) > 0) row.quantityCount += count!
    else row.unknownCount++
    itemDays.set(ticket.issueDate, row)
  }
  const itemQuantityDays = [...itemDays.values()]
  const dailyQuantities = new Map<string, { date: string; recordCount: number; peopleCount: number; unknownCount: number; projects: string[] }>()
  const passengerOrders = new Set<string>()
  for (const ticket of quantityRecords) {
    const row = dailyQuantities.get(ticket.issueDate) ?? { date: ticket.issueDate, recordCount: 0, peopleCount: 0, unknownCount: 0, projects: [] }
    const key = ticket.issueDate + ':' + (ticket.orderGroupId || ticket.id)
    if (!passengerOrders.has(key)) row.recordCount++
    passengerOrders.add(key)
    const projectName = ticket.projectName?.trim() || '未分类项目'
    if (!row.projects.includes(projectName)) row.projects.push(projectName)
    const people = getEffectivePersonCount(ticket)
    if (Number.isInteger(people) && (people ?? 0) > 0) row.peopleCount += people!
    else row.unknownCount++
    dailyQuantities.set(ticket.issueDate, row)
  }
  const quantityDays = [...dailyQuantities.values()]
  const roundSummary = (items: TicketRecord[]) => {
    const total = summarise(items)
    return { ...total, agentPriceThb: Math.round(total.agentPriceThb * 100) / 100, costThb: Math.round(total.costThb * 100) / 100, profitThb: Math.round(total.profitThb * 100) / 100 }
  }
  return {
    mode: query.mode,
    title: ledger ? ledger.label + ' · ' + query.month + ' 月报' : query.mode === 'day' ? '出票盈利日报' : query.mode === 'month' ? '出票盈利月报' : query.mode === 'all' ? '出票盈利累计报表' : '出票盈利区间报表',
    ...range,
    supplierId: query.supplierId,
    projectName: cleanProjectLabel(query.projectName ?? ''),
    guestName,
    effectiveQuantity: summariseQuantities(selected),
    itemQuantity: { recordCount: itemRecords.length, quantityCount: itemQuantityDays.reduce((sum, day) => sum + day.quantityCount, 0), unknownCount: itemQuantityDays.reduce((sum, day) => sum + day.unknownCount, 0), days: itemQuantityDays },
    quantity: {
      recordCount: passengerOrders.size,
      peopleCount: quantityDays.reduce((sum, day) => sum + day.peopleCount, 0),
      unknownCount: quantityDays.reduce((sum, day) => sum + day.unknownCount, 0),
      days: quantityDays
    },
    records,
    monthlyRecords,
    counts: buildReportCounts(records),
    monthlyCounts: buildReportCounts(monthlyRecords),
    summary: roundSummary(records),
    monthlySummary: roundSummary(monthlyRecords),
    supplierStats: bySupplier(records).map((supplier) => ({ ...supplier, ...buildReportCounts(records.filter((ticket) => ticket.supplierId === supplier.supplierId)) })),
    recordedPeople: knownHeadcounts.reduce((total, ticket) => total + getEffectivePersonCount(ticket)!, 0),
    unknownHeadcounts: headcountRecords.length - knownHeadcounts.length
  }
}

export type LedgerReport = ReturnType<typeof buildReport>
