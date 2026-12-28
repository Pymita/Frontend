import { expect, test, type APIRequestContext } from '@playwright/test'
import { API, SHOP_WITH_FEES, createCompany, field, loginUI, uniqueNit, type CompanySession } from './helpers'

/**
 * Segundo emisor: otra persona, no obligada a facturar, vende sus productos en
 * el negocio con una cuenta de cobro a su nombre. El admin la crea y le asigna
 * productos; al cobrar nadie elige documento. La persona y el NIT son inventados.
 */

const auth = (session: CompanySession) => ({ Authorization: `Bearer ${session.token}`, Accept: 'application/json' })

/** A company of its own with its NIT, a beer of the company and the empanada María sells. */
async function arrange(request: APIRequestContext, slug: string) {
  const session = await createCompany(request, slug, { modules: SHOP_WITH_FEES })
  const headers = auth(session)
  const { nit } = uniqueNit('8')
  const business = await request.put(`${API}/invoicing/business`, {
    headers,
    data: { legal_name: 'Bar Emisores E2E SAS', nit, address: 'Calle 10 # 20-30', phone: '6011234567' },
  })
  expect(business.ok(), await business.text()).toBeTruthy()
  const category = await request.post(`${API}/categories`, { headers, data: { name: 'Carta' } })
  const categoryId = (await category.json()).data.id
  const product = async (name: string, price: number): Promise<number> => {
    const response = await request.post(`${API}/products`, {
      headers,
      data: { name, type: 'final', unit: 'unidad', sale_price: price, tracks_stock: false, category_id: categoryId },
    })
    expect(response.status(), await response.text()).toBe(201)
    return (await response.json()).data.id
  }
  return { session, headers, beer: await product('Cerveza E2E', 6000), empanada: await product('Empanada E2E', 4000) }
}

async function mariaSells(request: APIRequestContext, headers: Record<string, string>, productId: number): Promise<void> {
  const created = await request.post(`${API}/invoicing/issuers`, {
    headers,
    data: { name: 'María Rojas', document_type: 'CC', document_number: '52123456', prefix: 'MR', declared: true },
  })
  expect(created.status(), await created.text()).toBe(201)
  const id = (await created.json()).data[0].id
  const saved = await request.put(`${API}/invoicing/issuers/${id}/products`, { headers, data: { product_ids: [productId] } })
  expect(saved.ok(), await saved.text()).toBeTruthy()
}

test('el admin crea el emisor con su declaración y le asigna productos', async ({ page, request }) => {
  const { session } = await arrange(request, 'emisor-config')
  await loginUI(page, session.credentials.email, session.credentials.password)
  await page.goto('/configuracion')

  await page.getByRole('button', { name: 'Agregar emisor' }).click()
  const dialog = page.getByRole('dialog')
  await field(page, 'Nombre completo').locator('input').fill('María Rojas')
  await field(page, 'Número de documento').locator('input').fill('52.123.456')
  await field(page, 'Prefijo de sus cuentas de cobro').locator('input').fill('mr')
  // Sin la declaración no se puede crear.
  await expect(dialog.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  await dialog.getByRole('checkbox', { name: /Confirmo que esta persona no está obligada a facturar/ }).check()
  await dialog.getByRole('button', { name: 'Guardar' }).click()

  const row = page.locator('.v-list-item', { hasText: 'María Rojas' })
  await expect(row).toContainText('CC 52123456 · Próxima cuenta de cobro MR-1')
  await expect(row).toContainText('Sin productos: todavía no vende nada.')

  await row.getByRole('button', { name: 'Productos' }).click()
  await field(page, 'Productos que vende').click()
  await page.getByRole('option', { name: 'Empanada E2E' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click()
  await expect(row).toContainText('Empanada E2E')
})

test('una cuenta mixta se cobra una vez y salen dos documentos, cada uno con su dueño', async ({ page, request }) => {
  const { session, headers, beer, empanada } = await arrange(request, 'emisor-mixta')
  await mariaSells(request, headers, empanada)
  const order = await request.post(`${API}/orders`, {
    headers,
    data: { items: [{ product_id: beer, quantity: 2 }, { product_id: empanada, quantity: 2 }] },
  })
  expect(order.status(), await order.text()).toBe(201)

  await loginUI(page, session.credentials.email, session.credentials.password)
  await page.goto('/pedidos')
  await page.locator('tr', { hasText: '$20.000' }).getByRole('button', { name: 'Cobrar' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Esta cuenta tiene productos que vende María Rojas')
  await expect(dialog.getByRole('button', { name: 'Agregar otra forma de pago' })).toHaveCount(0)
  await dialog.getByRole('button', { name: /Cobrar sin propina|Confirmar cobro/ }).click()
  await expect(page.getByText('Pedido cobrado')).toBeVisible()

  // La tirilla de María: su nombre, su cédula y su número, nada de la empresa.
  const popup = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Tirilla de María Rojas' }).click()
  const ticket = (await popup).locator('body')
  await expect(ticket).toContainText('María Rojas')
  await expect(ticket).toContainText('C.C. 52.123.456')
  await expect(ticket).toContainText('CUENTA DE COBRO No. MR-1')
  await expect(ticket).toContainText('Empanada E2E')
  await expect(ticket).not.toContainText('Bar Emisores')
  await expect(ticket).not.toContainText('Cerveza')

  // Ventas: lo de la empresa solo, diciendo aparte lo de María; sus ventas a un clic.
  await page.goto('/ventas')
  const others = page.getByTestId('other-issuers')
  await expect(others).toContainText('Aparte, María Rojas vendió $8.000 en 1 cuenta de cobro')
  await expect(page.locator('tr', { hasText: '$12.000' })).toHaveCount(1)
  await others.getByRole('button', { name: 'Ver sus ventas' }).click()
  await expect(others).toContainText('Estás viendo las ventas de María Rojas')
  await expect(page.locator('tr', { hasText: 'MR-1' })).toContainText('$8.000')

  // La hoja carta de esa venta también va a su nombre.
  const letter = page.waitForEvent('popup')
  await page.locator('tr', { hasText: 'MR-1' }).getByRole('button', { name: /Imprimir/ }).click()
  const sheet = (await letter).locator('body')
  await expect(sheet).toContainText('CUENTA DE COBRO')
  await expect(sheet).toContainText('C.C. 52.123.456')
  await expect(sheet).not.toContainText('Bar Emisores')

  // Inicio tampoco la suma, y lo dice.
  await page.goto('/')
  await expect(page.getByText('$12.000 este mes, sin $8.000 de otros emisores')).toBeVisible()
})

test('separar la cuenta deja cobrar cada una como se quiera', async ({ page, request }) => {
  const { session, headers, beer, empanada } = await arrange(request, 'emisor-separar')
  await mariaSells(request, headers, empanada)
  await request.post(`${API}/orders`, {
    headers,
    data: { items: [{ product_id: beer, quantity: 2 }, { product_id: empanada, quantity: 2 }] },
  })

  await loginUI(page, session.credentials.email, session.credentials.password)
  await page.goto('/pedidos')
  await page.locator('tr', { hasText: '$20.000' }).getByRole('button', { name: 'Cobrar' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Separar la cuenta' }).click()
  await expect(page.getByText('Cuenta separada: cobra cada una por aparte.')).toBeVisible()
  await expect(dialog).not.toContainText('Esta cuenta tiene productos que vende')
  await expect(dialog).toContainText('$12.000')
  await expect(dialog.getByRole('button', { name: 'Agregar otra forma de pago' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.locator('tr', { hasText: '$8.000' }).getByRole('button', { name: 'Cobrar' })).toBeVisible()
})
