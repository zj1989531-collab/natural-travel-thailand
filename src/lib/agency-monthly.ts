import type { TicketRecord } from '../types'
import { getTicketAmounts } from './ticket-amounts'
import { isShow79Project } from './show79'
import { cleanProjectLabel } from './project-labels'
import { isValidCalendarDate } from './format'

export function agencyMonthly(tickets: TicketRecord[], month: string) {
  const groups = new Map<string, Map<string, { income: number; cost: number; profit: number }>>()
  let pending = 0
  for (const t of tickets) {
    if (t.deletedAt || !t.issueDate.startsWith(month + '-') || !isValidCalendarDate(t.issueDate)) continue
    if (t.syncStatus !== 'synced') pending++
    const name = cleanProjectLabel(t.projectName) || '未分类项目'
    const sub = t.subItemName?.trim() || '—'
    if (!groups.has(name)) groups.set(name, new Map())
    const packages = groups.get(name)!
    const line = packages.get(sub) ?? { income: 0, cost: 0, profit: 0 }
    const net = getTicketAmounts(t)
    line.income += Math.round(net.agentPriceThb * 100)
    line.cost += Math.round(net.costThb * 100)
    line.profit += Math.round(net.profitThb * 100)
    packages.set(sub, line)
  }
  let ticketProfit = 0, medicineIncome = 0, first = 0
  const details: Record<string, string | number>[] = []
  const projects = Array.from(groups, ([name, packages]) => {
    const medicine = name.normalize('NFKC').replace(/\s+/g, '') === '药品'
    const special = isShow79Project(name)
    let income = 0, cost = 0, profit = 0
    for (const [sub, row] of packages) {
      income += row.income
      cost += row.cost
      profit += row.profit
      details.push({ 项目: name, '子项 / 套餐': sub, 收入: row.income / 100, 成本: medicine ? '' : row.cost / 100, 票务利润: medicine ? '' : row.profit / 100, '票务利润+药品收入': medicine ? '' : row.profit / 100 })
    }
    if (medicine) medicineIncome += income
    else ticketProfit += profit
    const amount = medicine ? income : profit
    const share = Math.round(amount * (special ? 40 : 50) / 100)
    first += share
    return { 项目: name, '子项 / 套餐': '全部', 收入: income / 100, 成本: medicine ? '' : cost / 100, 票务利润: medicine ? '' : profit / 100, '票务利润+药品收入': amount / 100, 分成比例: special ? '40% / 60%' : '50% / 50%', '小胖 / jimmy': share / 100, 大狗二狗合计: (amount - share) / 100 }
  })
  const total = ticketProfit + medicineIncome
  return { month, pending, projects, details, total: total / 100, first: first / 100, second: (total - first) / 100, ticketProfit: ticketProfit / 100, medicineIncome: medicineIncome / 100 }
}
