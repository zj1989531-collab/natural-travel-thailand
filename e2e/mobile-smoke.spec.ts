import { expect, test } from '@playwright/test'

test('mobile home, record form and primary navigation remain usable', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('票务盈利簿')).toBeVisible()

  const navigation = page.getByRole('navigation', { name: '主导航' })
  for (const name of ['概览', '记录', '新增出票记录', '月结票', '报表']) await expect(navigation.getByRole('button', { name, exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '新增出票记录' })).toBeVisible()

  await page.getByRole('button', { name: '新增出票记录' }).click()
  await expect(page.getByRole('heading', { name: '新增出票记录' })).toBeVisible()

  await page.getByRole('button', { name: '取消' }).click()
  await page.getByRole('button', { name: /月结票/ }).click()
  await expect(page.getByRole('button', { name: /^69秀 / })).toBeVisible()

  await navigation.getByRole('button', { name: '报表', exact: true }).click()
  await expect(navigation.getByRole('button', { name: '报表', exact: true })).toHaveAttribute('aria-current', 'page')
})

test('an available update waits for an open order draft', async ({ page }) => {
  await page.addInitScript(() => {
    window.addEventListener('ticket-profit-ledger:apply-update', event => {
      event.stopImmediatePropagation()
      document.documentElement.dataset.testUpdateApplied = 'yes'
    }, { capture: true })
  })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: '新增出票记录' }).click()
  const draft = page.getByRole('textbox', { name: /客户姓名/ })
  await draft.fill('离线草稿测试')
  await page.evaluate(() => window.dispatchEvent(new Event('ticket-profit-ledger:update-ready')))
  await expect(page.getByText('新版本已准备好')).toBeVisible()
  await page.clock.runFor(1200)
  await expect(draft).toHaveValue('离线草稿测试')
  await expect(page.locator('html')).not.toHaveAttribute('data-test-update-applied', 'yes')
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await expect(page.getByText('正在自动应用更新…')).toBeVisible()
  await page.clock.runFor(1200)
  await expect(page.locator('html')).toHaveAttribute('data-test-update-applied', 'yes')
})

test('an archived package is hidden from new orders and can be restored without losing order history', async ({ page }) => {
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: '主导航' })
  const manager = async () => {
    await nav.getByRole('button', { name: '记录', exact: true }).click()
    await page.getByRole('button', { name: '供货商', exact: true }).click()
    return page.getByRole('dialog', { name: '供货商与项目' })
  }
  let sheet = await manager()
  await sheet.getByLabel('供货商名称').fill('本机测试供应商')
  await sheet.getByRole('button', { name: '添加', exact: true }).click()
  await sheet.getByLabel('默认供货商').selectOption({ label: '本机测试供应商' })
  await sheet.getByLabel('项目名称').fill('本机测试游览')
  await sheet.getByLabel(/子项\/套餐名称/).fill('普通套餐')
  await sheet.getByLabel('供货商成本（THB）').fill('100')
  await sheet.getByLabel('代理售价（THB）').fill('150')
  await sheet.getByRole('button', { name: '保存子项价格' }).click()
  await expect(sheet.getByRole('button', { name: /停用：本机测试游览/ })).toBeVisible()
  await sheet.getByRole('button', { name: '关闭', exact: true }).click()
  await nav.getByRole('button', { name: '新增出票记录' }).click()
  await page.getByRole('textbox', { name: /客户姓名/ }).fill('本机样例游客')
  await page.getByRole('region', { name: '项目选择' }).getByRole('combobox', { name: '项目', exact: true }).selectOption({ label: '本机测试游览' })
  const packageField = page.getByRole('region', { name: '项目选择' }).getByRole('combobox', { name: /子项/ })
  if (!(await packageField.inputValue())) await packageField.selectOption({ index: 1 })
  await page.evaluate(() => { document.documentElement.dataset.beforeSave = 'yes' })
  await Promise.all([
    page.waitForEvent('framenavigated', { predicate: frame => frame === page.mainFrame() }),
    page.getByRole('button', { name: '保存记录', exact: true }).click()
  ])
  await expect(page.getByRole('status', { name: '录单保存回执' })).toContainText('录单成功')
  await expect(page.getByRole('status', { name: '录单保存回执' })).toContainText('记录已保存在当前设备')
  await expect(page.getByRole('heading', { name: '新增出票记录' })).toHaveCount(0)
  await expect(page.getByText('本机样例游客', { exact: false })).toBeVisible()
  sheet = await manager()
  await sheet.getByRole('button', { name: /停用：本机测试游览/ }).click()
  await expect(sheet.getByRole('button', { name: /停用：本机测试游览/ })).toHaveCount(0)
  await expect(page.locator('html')).not.toHaveAttribute('data-before-save', 'yes')
  await sheet.getByRole('button', { name: '关闭', exact: true }).click()
  await nav.getByRole('button', { name: '新增出票记录' }).click()
  await expect(page.getByRole('option', { name: '本机测试游览', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '取消', exact: true }).click()
  const previous = page.locator('article').filter({ hasText: '本机样例游客' })
  await expect(previous).toBeVisible()
  await previous.getByRole('button', { name: '编辑', exact: true }).click()
  await expect(page.getByRole('region', { name: '项目选择' }).getByRole('combobox', { name: '项目', exact: true })).toHaveValue('本机测试游览')
  await page.getByRole('textbox', { name: /客户姓名/ }).fill('历史订单仍可编辑')
  await Promise.all([
    page.waitForEvent('framenavigated', { predicate: frame => frame === page.mainFrame() }),
    page.getByRole('button', { name: '保存记录', exact: true }).click()
  ])
  await expect(page.getByText('客户：历史订单仍可编辑')).toBeVisible()
  await expect(page.getByRole('status', { name: '录单保存回执' })).toContainText('订单修改已保存')
  sheet = await manager()
  await sheet.getByRole('button', { name: '已停用', exact: true }).click()
  await sheet.getByRole('button', { name: /恢复：本机测试游览/ }).click()
  await expect(sheet.getByRole('button', { name: /恢复：本机测试游览/ })).toHaveCount(0)
  await sheet.getByRole('button', { name: '关闭', exact: true }).click()
  await nav.getByRole('button', { name: '新增出票记录' }).click()
  await expect(page.getByRole('option', { name: '本机测试游览', exact: true })).toHaveCount(1)
  await expect(page.getByRole('group', { name: '最近使用的套餐' })).toBeVisible()
})

test('a clean device can preview a same-account conflict backup without changing records', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '同步冲突备份与预览' }).click()
  const accountId = await page.evaluate(() => new Promise<string>((resolve, reject) => {
    const open = indexedDB.open('ticket-profit-ledger')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const database = open.result
      const request = database.transaction('settings').objectStore('settings').get('app')
      request.onerror = () => { database.close(); reject(request.error) }
      request.onsuccess = () => { database.close(); resolve(request.result.localUserId) }
    }
  }))
  const payload = { format: 'ticket-ledger-sync-conflicts', version: 1, accountId, exportedAt: '2026-12-17T01:00:00Z', rows: [{ table: 'tickets', reason: 'remote_newer', recordId: 'preview-test', capturedAt: '2026-12-17T00:00:00Z', fields: [['客户姓名', '测试预览客户']] }] }
  const pick = page.getByRole('dialog').locator('input[type=file]')
  await pick.setInputFiles({ name: 'conflict.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(payload)) })
  await expect(page.getByText('备份预览：1 条')).toBeVisible()
  await page.getByText(/preview-test/).click()
  await expect(page.getByText('测试预览客户')).toBeVisible()
  await pick.setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...payload, accountId: 'other-account' })) })
  await expect(page.getByRole('alert')).toHaveText('备份所属账号与当前账本不同，不能预览。')
  await expect(page.getByText('测试预览客户')).toHaveCount(0)
  await page.getByRole('button', { name: '关闭记录核对' }).click()
  await page.getByRole('navigation', { name: '主导航' }).getByRole('button', { name: '记录', exact: true }).click()
  await expect(page.getByText('没有符合条件的记录。')).toBeVisible()
})
