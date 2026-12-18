import { expect, test, type Locator } from '@playwright/test'
import { API, createCompany, loginUI, sidebarItem } from './helpers'

/** A field of an open dialog, by its label (required ones end in " *"). */
const inDialog = (dialog: Locator, label: string) =>
  dialog.locator('.v-input').filter({ has: dialog.page().getByText(label, { exact: true }) })

/**
 * Consignación (phase 1): a store receives a supplier's merchandise at the
 * agreed price, sells it as any product, settles what was sold, pays the
 * liquidación and gives back what did not sell. The product says whose it is.
 */
test('una tienda recibe mercancía en consignación, liquida lo vendido, lo paga y devuelve lo que no vendió', async ({ page, request }) => {
  const company = await createCompany(request, 'consignacion', {
    business_type: 'store',
    modules: ['orders', 'menu', 'inventory', 'customers', 'expenses', 'reports', 'consignment'],
  })
  const auth = { Authorization: `Bearer ${company.token}`, Accept: 'application/json' }
  const stamp = Date.now() % 1_000_000
  const supplierName = `Artesanías Wayuu ${stamp}`
  const productName = `Taza de barro ${stamp}`

  const supplier = await request.post(`${API}/suppliers`, { headers: auth, data: { name: supplierName, document_type: 'NIT', document_number: `9005${stamp}` } })
  expect(supplier.status(), await supplier.text()).toBe(201)
  const category = await request.post(`${API}/categories`, { headers: auth, data: { name: 'Artesanías' } })
  const product = await request.post(`${API}/products`, {
    headers: auth,
    data: { name: productName, type: 'final', unit: 'und', sale_price: 25000, tracks_stock: true, category_id: (await category.json()).data.id },
  })
  expect(product.status(), await product.text()).toBe(201)
  const productId = (await product.json()).data.id as number

  await page.setViewportSize({ width: 1440, height: 900 })
  await loginUI(page, company.credentials.email, company.credentials.password)
  await sidebarItem(page, 'Consignación').click()
  await expect(page.getByRole('heading', { name: 'Consignación', exact: true })).toBeVisible()
  await expect(page.getByText('Todavía no tienes mercancía en consignación.', { exact: false })).toBeVisible()

  // The supplier leaves 10 mugs at $15.000 each.
  await page.getByRole('button', { name: 'Recibir mercancía' }).click()
  const receipt = page.getByRole('dialog')
  await inDialog(receipt, 'Proveedor *').locator('input').fill(supplierName)
  await page.getByRole('option', { name: supplierName }).click()
  await receipt.getByLabel('Remisión del proveedor').fill('REM-45')
  await inDialog(receipt, 'Producto *').locator('input').fill(productName)
  await page.getByRole('option', { name: productName }).click()
  await receipt.getByLabel('Cantidad *').fill('10')
  await receipt.getByLabel('Precio pactado *').fill('15000')
  await receipt.getByRole('button', { name: 'Registrar entrada' }).click()
  await expect(page.getByText(`Entrada en consignación de ${supplierName} registrada.`)).toBeVisible()

  const row = page.locator('tbody tr', { hasText: productName })
  await expect(row).toContainText('10 und')
  await expect(row).toContainText('$15.000')
  await expect(row).toContainText('$150.000')

  // Three sell at the counter, like any product.
  const order = await request.post(`${API}/orders`, { headers: auth, data: { items: [{ product_id: productId, quantity: 3 }] } })
  const paid = await request.post(`${API}/orders/${(await order.json()).data.id}/pay`, { headers: auth, data: { payment_method: 'cash' } })
  expect(paid.ok(), await paid.text()).toBeTruthy()

  await page.reload()
  await expect(row).toContainText('7 und')
  // The three sold are owed: the supplier's list and the product's row say so.
  await expect(page.getByRole('list', { name: 'Proveedores en consignación' })).toContainText('Por liquidar $45.000')
  await expect(row).toContainText('3 und')

  // The liquidación: the three sold, at the agreed price.
  await page.getByRole('button', { name: 'Liquidar ventas' }).click()
  const settle = page.getByRole('dialog')
  await expect(settle.locator('tbody tr', { hasText: productName })).toContainText('$45.000')
  await expect(settle.locator('tbody tr', { hasText: 'Total a pagar al proveedor' })).toContainText('$45.000')
  await settle.getByRole('button', { name: 'Crear liquidación' }).click()
  await expect(page.getByText('Liquidación LQ-1 creada.')).toBeVisible()

  const settlement = page.getByRole('dialog')
  await expect(settlement.getByText('Liquidación LQ-1')).toBeVisible()
  await expect(settlement.getByText('Por pagar')).toBeVisible()
  await settlement.getByLabel('Cómo se pagó').fill('Transferencia Bancolombia')
  await settlement.getByRole('button', { name: 'Registrar pago' }).click()
  await expect(page.getByText('Liquidación LQ-1 pagada.')).toBeVisible()
  await expect(settlement.getByText('Pago: Transferencia Bancolombia')).toBeVisible()
  await settlement.getByRole('button', { name: 'Cerrar' }).click()

  await page.getByRole('tab', { name: 'Liquidaciones' }).click()
  await expect(page.locator('tbody tr', { hasText: 'LQ-1' })).toContainText(/Pagada el/)
  await expect(page.locator('tbody tr', { hasText: 'LQ-1' })).toContainText('$45.000')

  // Two did not sell: they go back to the supplier.
  await page.getByRole('tab', { name: 'Productos' }).click()
  await page.getByRole('button', { name: 'Devolver' }).click()
  const giveBack = page.getByRole('dialog')
  await inDialog(giveBack, 'Producto *').locator('input').fill(productName)
  await page.getByRole('option', { name: productName }).click()
  await giveBack.getByLabel('Cantidad *').fill('9')
  await giveBack.getByRole('button', { name: 'Registrar devolución' }).click()
  await expect(giveBack.getByText(`Solo hay 7 unidades de ${productName} para devolver.`)).toBeVisible()
  await giveBack.getByLabel('Cantidad *').fill('2')
  await giveBack.getByRole('button', { name: 'Registrar devolución' }).click()
  await expect(page.getByText(`Devolución a ${supplierName} registrada.`)).toBeVisible()
  await expect(row).toContainText('5 und')

  await page.getByRole('tab', { name: 'Entradas y devoluciones' }).click()
  await expect(page.locator('tbody tr', { hasText: 'DCS · Devolución al consignante' })).toContainText(`${productName} × 2`)
  await expect(page.locator('tbody tr', { hasText: 'ECS · Entrada en consignación' })).toContainText('REM-45')

  // Productos says whose it is.
  await sidebarItem(page, 'Productos').click()
  await page.waitForURL(/productos-base/)
  await expect(page.getByText(`Consignación: ${supplierName}`, { exact: true })).toBeVisible()
})
