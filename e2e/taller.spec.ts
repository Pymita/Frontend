import { expect, test, type APIRequestContext } from '@playwright/test'
import { API, createCompany, loginUI, sidebarItem } from './helpers'

/** dd/mm/yyyy, that many days from today. */
const dayIn = (days: number): string => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return [date.getDate(), date.getMonth() + 1].map(part => String(part).padStart(2, '0')).join('/') + `/${date.getFullYear()}`
}

/** A product sold from the menu (a spare part or labour), without stock. */
async function sellable(request: APIRequestContext, auth: Record<string, string>, categoryId: number, name: string, price: number) {
  const product = await request.post(`${API}/products`, {
    headers: auth,
    data: { name, type: 'final', unit: 'unidad', sale_price: price, tracks_stock: false, category_id: categoryId },
  })
  expect(product.status(), await product.text()).toBe(201)
  const item = await request.post(`${API}/menu-items`, {
    headers: auth,
    data: { name, final_product_id: (await product.json()).data.id, category_id: categoryId, base_price: price },
  })
  expect(item.status(), await item.text()).toBe(201)
}

/**
 * Taller (phase 1): the workshop receives a new car by its plate with its
 * owner and reading, checks it, adds the parts and labour, charges them,
 * prints the work order and delivers it; the plate keeps its history and,
 * back again, a lower reading is confirmed first.
 */
test('el taller recibe un carro por placa, lo revisa, cobra, entrega y guarda su historial', async ({ page, request }) => {
  const company = await createCompany(request, 'taller', { business_type: 'workshop' })
  const auth = { Authorization: `Bearer ${company.token}`, Accept: 'application/json' }
  const category = await request.post(`${API}/categories`, { headers: auth, data: { name: 'Servicios' } })
  const categoryId = (await category.json()).data.id as number
  await sellable(request, auth, categoryId, 'Pastillas de freno delanteras', 180000)
  await sellable(request, auth, categoryId, 'Mano de obra frenos', 60000)
  const stamp = Date.now() % 1_000_000
  const owner = `Carlos Ruiz ${stamp}`

  await page.setViewportSize({ width: 1440, height: 900 })
  await loginUI(page, company.credentials.email, company.credentials.password)
  await expect(sidebarItem(page, 'Taller')).toBeVisible()
  await page.goto('/taller')

  // Reception: a plate the workshop has never seen, its owner registered right there.
  await page.getByRole('button', { name: 'Recibir vehículo' }).click()
  const reception = page.getByRole('dialog')
  await reception.getByLabel('Placa *').fill('abc-123')
  await expect(reception.getByText('Vehículo nuevo: escribe sus datos y queda registrado con la orden.')).toBeVisible()
  await reception.getByLabel('Marca').fill('Mazda')
  await reception.getByLabel('Línea o modelo').fill('3')
  await reception.getByLabel('Año').fill('2019')
  await reception.getByLabel('Color').fill('Rojo')
  await reception.getByLabel('Vencimiento del SOAT (opcional)').fill(dayIn(10))
  await reception.getByRole('button', { name: 'Nuevo cliente' }).click()
  await reception.getByLabel('Número de documento').fill(String(80_000_000 + stamp))
  await reception.getByLabel('Nombre', { exact: true }).fill(owner)
  await reception.getByRole('button', { name: 'Crear cliente' }).click()
  await expect(reception.getByRole('button', { name: 'Crear cliente' })).toHaveCount(0)
  await expect(reception.locator('.v-autocomplete')).toContainText(owner)
  await reception.getByLabel('Kilometraje *').fill('42500')
  await reception.getByRole('button', { name: 'Combustible 1/2' }).click()
  await reception.getByLabel(/Qué reporta el cliente/).fill('Ruido al frenar y cambio de pastillas.')
  await reception.getByLabel('Estado en que llega (rayones, golpes, testigos encendidos)').fill('Rayón en la puerta trasera.')
  await reception.getByLabel('Llanta de repuesto').check()
  await reception.getByRole('button', { name: 'Recibir' }).click()

  await expect(page.getByRole('heading', { name: 'OT-0001 · ABC123' })).toBeVisible()
  await expect(page.getByText('Recibiste ABC123: orden OT-0001. Imprímela para que el cliente la firme.')).toBeVisible()
  await expect(page.getByTestId('work-order-status')).toHaveText('Recibido')
  await expect(page.getByText('Mazda 3 2019 · Rojo')).toBeVisible()
  await expect(page.getByText('42.500 km')).toBeVisible()
  await expect(page.getByText(`El SOAT vence el ${dayIn(10)}`)).toBeVisible()

  // The inspection: the business's points, each Bien / Revisar / Cambiar with its note.
  const oil = page.locator('tr', { hasText: 'Aceite de motor' })
  await oil.getByRole('button', { name: 'Cambiar' }).click()
  await oil.getByLabel('Nota de Aceite de motor').fill('Negro, pasado de kilometraje')
  await page.locator('tr', { hasText: 'Luces' }).getByRole('button', { name: 'Bien' }).click()
  await page.getByLabel('Diagnóstico').fill('Pastillas delanteras al 15 %.')
  await page.getByRole('button', { name: 'Guardar revisión' }).click()
  await expect(page.getByText('Guardaste la orden OT-0001.')).toBeVisible()

  await page.getByRole('button', { name: 'Cambiar estado' }).click()
  await page.getByRole('list', { name: 'Estados de la orden' }).getByText('En reparación').click()
  await expect(page.getByTestId('work-order-status')).toHaveText('En reparación')

  // The parts and labour: an order for its customer, charged as any other.
  await page.getByRole('button', { name: 'Agregar repuestos y mano de obra' }).click()
  const parts = page.getByRole('dialog')
  await expect(parts.getByText('Repuestos y mano de obra')).toBeVisible()
  await expect(parts.locator('.v-autocomplete').first()).toContainText(owner)
  await parts.getByRole('textbox', { name: /Buscar producto/ }).fill('Pastillas de freno')
  await parts.getByText('Pastillas de freno delanteras', { exact: true }).click()
  await parts.getByRole('textbox', { name: /Buscar producto/ }).fill('Mano de obra')
  await parts.getByText('Mano de obra frenos', { exact: true }).click()
  await expect(parts.getByText('Total: $240.000')).toBeVisible()
  await parts.getByRole('button', { name: 'Crear pedido' }).click()
  await expect(page.getByText('Agregaste la cuenta de la orden')).toBeVisible()
  await expect(page.getByText('Total $240.000 · pagado $0 · saldo $240.000')).toBeVisible()

  await page.getByRole('button', { name: 'Cobrar' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar cobro' }).click()
  await expect(page.getByText('Pedido cobrado', { exact: true })).toBeVisible()
  await expect(page.getByText('Total $240.000 · pagado $240.000')).toBeVisible()
  await expect(page.getByRole('table').filter({ hasText: 'Ya cobrado' })).toContainText('Mano de obra frenos')

  // The printed work order: what came in, what was checked and the account.
  const [sheet] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Imprimir orden' }).click()])
  await expect(sheet.locator('body')).toContainText('ORDEN DE TRABAJO')
  await expect(sheet.locator('body')).toContainText('OT-0001')
  await expect(sheet.locator('body')).toContainText('ABC123')
  await expect(sheet.locator('body')).toContainText('42.500 km')
  await expect(sheet.locator('body')).toContainText('Llanta de repuesto')
  await expect(sheet.locator('body')).toContainText('Negro, pasado de kilometraje')
  await expect(sheet.locator('body')).toContainText('Pastillas de freno delanteras')
  await expect(sheet.locator('body')).toContainText('FIRMA DEL CLIENTE')
  await sheet.close()

  // Delivered: closed.
  await page.getByRole('button', { name: 'Entregar' }).click()
  // Its oil was changed: the next one is due above this reading.
  const delivery = page.getByRole('dialog')
  await delivery.getByLabel('Próximo cambio de aceite (opcional)').fill('42000')
  await delivery.getByRole('button', { name: 'Entregar' }).click()
  await expect(delivery.getByText('El próximo cambio de aceite va por encima del kilometraje de esta visita (42.500 km).')).toBeVisible()
  await delivery.getByLabel('Próximo cambio de aceite (opcional)').fill('42900')
  await delivery.getByRole('button', { name: 'Entregar' }).click()
  await expect(page.getByTestId('work-order-status')).toHaveText('Entregado')
  await expect(page.getByRole('button', { name: 'Cambiar estado' })).toHaveCount(0)

  // The plate's history.
  await page.getByRole('link', { name: 'Ver historial del vehículo' }).click()
  await expect(page.getByRole('heading', { name: 'ABC123 · Mazda 3 2019' })).toBeVisible()
  const visit = page.locator('.v-card', { hasText: 'OT-0001' }).last()
  await expect(visit).toContainText('42.500 km')
  await expect(visit).toContainText('Cambiar: Aceite de motor')
  await expect(visit).toContainText('Pastillas de freno delanteras')
  await expect(visit).toContainText('(pagado)')
  await expect(page.getByRole('definition').filter({ hasText: owner })).toBeVisible()

  // Its alerts, also in Taller › Alertas with the owner to call; the SOAT renewed in its data goes away.
  await expect(page.getByText('Le faltan 400 km para el cambio de aceite')).toBeVisible()
  const vehicleUrl = page.url()
  await page.goto('/taller')
  await page.getByRole('tab', { name: /^Alertas/ }).click()
  const alerted = page.getByRole('row').filter({ has: page.getByRole('link', { name: 'ABC123' }) })
  await expect(alerted).toContainText(`El SOAT vence el ${dayIn(10)}`)
  await expect(alerted).toContainText('Le faltan 400 km para el cambio de aceite')
  await expect(alerted).toContainText(owner)
  await page.goto(vehicleUrl)
  await page.getByRole('button', { name: 'Editar vehículo' }).click()
  await page.getByRole('dialog').getByLabel('Vencimiento del SOAT').fill(dayIn(375))
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText('Guardaste el vehículo ABC123.')).toBeVisible()
  await expect(page.getByText(/El SOAT vence el/)).toHaveCount(0)
  await expect(page.getByText('Le faltan 400 km para el cambio de aceite')).toBeVisible()

  // Back again with a reading below the last one: confirmed first.
  await page.getByRole('button', { name: 'Recibir este vehículo' }).click()
  const again = page.getByRole('dialog')
  await expect(again.getByTestId('known-vehicle')).toContainText(`De ${owner}`)
  await expect(again.locator('.v-autocomplete')).toContainText(owner)
  await again.getByLabel('Kilometraje *').fill('4100')
  await again.getByLabel(/Qué reporta el cliente/).fill('Revisión general.')
  await again.getByRole('button', { name: 'Recibir' }).click()
  await expect(again.getByText('El kilometraje es menor al de la última visita (42.500 km). Revísalo, o confírmalo si cambiaron el tablero.').first()).toBeVisible()
  await again.getByLabel('Confirmo el kilometraje (cambiaron el tablero)').check()
  await again.getByRole('button', { name: 'Recibir' }).click()
  await expect(page.getByRole('heading', { name: 'OT-0002 · ABC123' })).toBeVisible()

  // Taller lists the open one; its account shows up in Pedidos with the OT.
  await page.goto('/taller')
  await expect(page.getByRole('link', { name: 'OT-0002' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'OT-0001' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Todas' }).click()
  await expect(page.getByRole('link', { name: 'OT-0001' })).toBeVisible()
  await page.getByRole('tab', { name: 'Vehículos' }).click()
  await page.getByRole('textbox', { name: 'Buscar por placa, marca o dueño' }).fill(owner)
  await expect(page.getByRole('link', { name: 'ABC123' })).toBeVisible()

  await page.goto('/pedidos')
  await page.getByRole('button', { name: 'Pagados' }).click()
  await expect(page.getByText('OT-0001 · ABC123')).toBeVisible()
})
