import { createHash } from 'node:crypto'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { API, SHOP_WITH_FEES, createCompany, e2eSql, field, loginUI, uniqueNit, type CompanySession } from './helpers'

/**
 * Facturación electrónica, fase 1: el XML de la factura electrónica del
 * proveedor llena una compra (FC) del kardex y queda con ella, y cada empresa
 * configura su organización de Aliaddo (apagada hasta probar la conexión).
 * Los XML son inventados: ningún NIT ni CUFE es real.
 */

const SUPPLIER = { nit: '900456789', name: 'Distribuidora La Cosecha S.A.S.' }

type Line = { code?: string; description: string; quantity: number; unitPrice: number; iva: number }

/** A supplier invoice as the DIAN validates it (UBL 2.1), inside the AttachedDocument the supplier emails. */
function supplierInvoice(number: string, buyerNit: string, lines: Line[]): Buffer {
  const cufe = createHash('sha384').update(`e2e-${number}-${Date.now()}`).digest('hex')
  let subtotal = 0
  let taxes = 0
  const lineXml = lines.map((line, i) => {
    const amount = line.quantity * line.unitPrice
    const tax = Math.round(amount * line.iva) / 100
    subtotal += amount
    taxes += tax
    return `<cac:InvoiceLine><cbc:ID>${i + 1}</cbc:ID><cbc:InvoicedQuantity unitCode="94">${line.quantity}</cbc:InvoicedQuantity>
      <cbc:LineExtensionAmount currencyID="COP">${amount}</cbc:LineExtensionAmount>
      <cac:TaxTotal><cbc:TaxAmount currencyID="COP">${tax}</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxableAmount currencyID="COP">${amount}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="COP">${tax}</cbc:TaxAmount><cac:TaxCategory><cbc:Percent>${line.iva}.00</cbc:Percent>
      <cac:TaxScheme><cbc:ID>01</cbc:ID><cbc:Name>IVA</cbc:Name></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>
      <cac:Item><cbc:Description>${line.description}</cbc:Description>${line.code ? `<cac:SellersItemIdentification><cbc:ID>${line.code}</cbc:ID></cac:SellersItemIdentification>` : ''}</cac:Item>
      <cac:Price><cbc:PriceAmount currencyID="COP">${line.unitPrice}</cbc:PriceAmount></cac:Price></cac:InvoiceLine>`
  }).join('')
  const issued = new Date(Date.now() - 86_400_000).toLocaleDateString('en-CA')
  const invoice = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ID>${number}</cbc:ID><cbc:UUID schemeName="CUFE-SHA384">${cufe}</cbc:UUID><cbc:IssueDate>${issued}</cbc:IssueDate><cbc:InvoiceTypeCode>01</cbc:InvoiceTypeCode>
  <cac:AccountingSupplierParty><cac:Party><cac:PartyTaxScheme><cbc:RegistrationName>${SUPPLIER.name}</cbc:RegistrationName><cbc:CompanyID schemeID="3" schemeName="31">${SUPPLIER.nit}</cbc:CompanyID></cac:PartyTaxScheme></cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party><cac:PartyTaxScheme><cbc:RegistrationName>Comprador E2E</cbc:RegistrationName><cbc:CompanyID schemeName="31">${buyerNit}</cbc:CompanyID></cac:PartyTaxScheme></cac:Party></cac:AccountingCustomerParty>
  <cac:TaxTotal><cbc:TaxAmount currencyID="COP">${taxes}</cbc:TaxAmount></cac:TaxTotal>
  <cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="COP">${subtotal}</cbc:LineExtensionAmount><cbc:PayableAmount currencyID="COP">${subtotal + taxes}</cbc:PayableAmount></cac:LegalMonetaryTotal>
  ${lineXml}
</Invoice>`
  const attached = `<?xml version="1.0" encoding="UTF-8"?>
<AttachedDocument xmlns="urn:oasis:names:specification:ubl:schema:xsd:AttachedDocument-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cac:Attachment><cac:ExternalReference><cbc:Description><![CDATA[${invoice}]]></cbc:Description></cac:ExternalReference></cac:Attachment>
</AttachedDocument>`
  return Buffer.from(attached, 'utf8')
}

/** A company of its own with its NIT, two raw materials and the supplier. */
async function arrangeBuyer(request: APIRequestContext): Promise<{ session: CompanySession; nit: string }> {
  const session = await createCompany(request, 'fe-proveedor', { modules: SHOP_WITH_FEES })
  const headers = { Authorization: `Bearer ${session.token}` }
  const { nit } = uniqueNit('8')
  const business = await request.put(`${API}/invoicing/business`, {
    headers: { ...headers, Accept: 'application/json' },
    data: { legal_name: 'Comprador E2E SAS', nit, address: 'Calle 10 # 20-30', phone: '6011234567' },
  })
  expect(business.ok(), await business.text()).toBeTruthy()

  const category = await request.post(`${API}/categories`, { headers, data: { name: 'Insumos FE' } })
  const categoryId = (await category.json()).data.id
  for (const product of [
    { name: 'Harina de trigo', sku: 'HAR-50', unit: 'bulto' },
    { name: 'Azúcar refinada x kg', sku: 'MP-0099', unit: 'kg' },
  ]) {
    const response = await request.post(`${API}/products`, {
      headers,
      data: { ...product, type: 'raw_material', tracks_stock: true, category_id: categoryId, unit_cost: 0, current_stock: 0 },
    })
    expect(response.status(), await response.text()).toBe(201)
  }
  const supplier = await request.post(`${API}/suppliers`, {
    headers,
    data: { name: 'La Cosecha', document_type: 'NIT', document_number: SUPPLIER.nit },
  })
  expect(supplier.status(), await supplier.text()).toBe(201)

  return { session, nit }
}

const line = (page: Page, n: number) => page.getByRole('group', { name: `Línea ${n}` })

async function openPurchase(page: Page): Promise<void> {
  await page.goto('/kardex')
  await page.getByRole('button', { name: /Registrar movimiento/ }).click()
  await field(page, 'Tipo de documento *').click()
  await page.getByRole('option', { name: /^FC — / }).click()
}

test('el XML del proveedor llena la compra, queda con ella y no se registra dos veces', async ({ page, request }) => {
  const { session, nit } = await arrangeBuyer(request)
  const xml = supplierInvoice('FEC7001', nit, [
    { code: 'HAR-50', description: 'Harina de trigo x 50 kg', quantity: 2, unitPrice: 120000, iva: 5 },
    { description: 'Azúcar refinada x kg', quantity: 10, unitPrice: 4000, iva: 19 },
    { code: 'BOL-1', description: 'Bolsas kraft x 100', quantity: 3, unitPrice: 15000, iva: 19 },
  ])

  await loginUI(page, session.credentials.email, session.credentials.password)
  await openPurchase(page)
  const dialog = page.getByRole('dialog')
  await dialog.getByTestId('purchase-invoice-file').setInputFiles({ name: 'FEC7001.xml', mimeType: 'text/xml', buffer: xml })

  // Encabezado y líneas desde el XML: el proveedor por su NIT, los productos por código y por nombre.
  const invoice = dialog.getByRole('group', { name: 'Factura electrónica del proveedor' })
  await expect(invoice).toContainText(`Factura electrónica FEC7001 de ${SUPPLIER.name}`)
  await expect(invoice).toContainText('CUFE')
  await expect(field(page, 'Número de factura').locator('input')).toHaveValue('FEC7001')
  await expect(dialog.locator('.v-combobox input').first()).toHaveValue('La Cosecha')
  await expect(line(page, 1)).toContainText('Harina de trigo')
  await expect(line(page, 1)).toContainText('IVA 5%')
  await expect(line(page, 2)).toContainText('Azúcar refinada x kg')
  await expect(line(page, 2)).toContainText('IVA 19%')
  // Lo que no coincide queda para la persona, con lo que dice la factura.
  await expect(line(page, 3)).toContainText('Elige el producto de «Bolsas kraft x 100»')
  await line(page, 3).getByRole('button', { name: /Quitar la línea 3/ }).click()

  await dialog.getByRole('button', { name: 'Registrar' }).click()
  await expect(page.getByText('2 movimientos registrados en el kardex')).toBeVisible()

  // La compra guarda su factura: al abrirla, se ve y se descarga el XML.
  const purchaseRow = page.locator('tbody tr').filter({ hasText: 'FEC7001' }).first()
  await purchaseRow.getByRole('button', { name: /Editar/ }).click()
  await expect(invoice).toContainText('Factura electrónica FEC7001')
  const download = page.waitForEvent('download')
  await invoice.getByRole('button', { name: 'Descargar XML' }).click()
  expect((await download).suggestedFilename()).toBe('FEC7001.xml')
  await dialog.getByRole('button', { name: 'Cancelar' }).click()

  // La misma factura otra vez: se avisa y no entra.
  await page.getByRole('button', { name: /Registrar movimiento/ }).click()
  await field(page, 'Tipo de documento *').click()
  await page.getByRole('option', { name: /^FC — / }).click()
  await dialog.getByTestId('purchase-invoice-file').setInputFiles({ name: 'FEC7001.xml', mimeType: 'text/xml', buffer: xml })
  await expect(dialog.getByText(/La factura FEC7001 ya está registrada en el kardex/)).toBeVisible()
})

test('una factura a nombre de otro NIT no se carga', async ({ page, request }) => {
  const { session } = await arrangeBuyer(request)

  await loginUI(page, session.credentials.email, session.credentials.password)
  await openPurchase(page)
  await page.getByRole('dialog').getByTestId('purchase-invoice-file').setInputFiles({
    name: 'otra.xml',
    mimeType: 'text/xml',
    buffer: supplierInvoice('FEC7002', '800111222', [{ description: 'Harina de trigo', quantity: 1, unitPrice: 1000, iva: 5 }]),
  })
  await expect(page.getByText(/Esta factura está a nombre del NIT 800111222/)).toBeVisible()
})

test('la organización de Aliaddo se guarda sin mostrar el token y se activa solo después de probar la conexión', async ({ page, request }) => {
  const { session } = await arrangeBuyer(request)
  const token = 'token-inventado-e2e-0123456789'

  await page.setViewportSize({ width: 1440, height: 900 })
  await loginUI(page, session.credentials.email, session.credentials.password)
  await page.goto('/configuracion')
  const card = page.locator('.v-card', { has: page.getByRole('heading', { name: 'Facturación electrónica (Aliaddo)' }) })
  await expect(card.getByText('Apagada')).toBeVisible()

  await card.getByLabel('Token de la organización').fill(token)
  await card.getByRole('button', { name: 'Guardar' }).click()
  await expect(card.getByText('Configuración guardada. La facturación electrónica está apagada.')).toBeVisible()
  await expect(card.getByLabel('Token de la organización')).toHaveValue('')
  const settings = await (await request.get(`${API}/invoicing/electronic`, { headers: { Authorization: `Bearer ${session.token}` } })).text()
  expect(settings).not.toContain(token)

  // Sin probar la conexión no se activa.
  await card.getByLabel('Activar la facturación electrónica con esta organización').check()
  await card.getByRole('button', { name: 'Guardar' }).click()
  await expect(card.getByText('Prueba la conexión con Aliaddo antes de activarla.')).toBeVisible()
  await expect(card.getByText('Apagada')).toBeVisible()

  // Aliaddo responde con las resoluciones de la organización (respuesta simulada: el e2e no sale a internet).
  await page.route('**/api/invoicing/electronic/check', async route => {
    const current = await (await request.get(`${API}/invoicing/electronic`, { headers: { Authorization: `Bearer ${session.token}` } })).json()
    await route.fulfill({
      json: {
        message: 'Conexión correcta con Aliaddo.',
        data: {
          ...current.data,
          checked_at: new Date().toISOString(),
          resolutions: [{ key: 'k', prefix: 'SETP', number: '18760000001', range_from: 990000000, range_to: 995000000, valid_from: '2026-01-19', valid_until: '2028-01-19' }],
        },
      },
    })
  })
  await card.getByRole('button', { name: 'Probar conexión' }).click()
  await expect(card.getByText('Conexión correcta con Aliaddo.')).toBeVisible()
  await expect(card.getByText(/Resolución 18760000001 · prefijo SETP · del 990000000 al 995000000/)).toBeVisible()

  // Lo que la prueba real deja en la base: la conexión probada.
  e2eSql(`UPDATE company_settings SET einvoice_checked_at = CURRENT_TIMESTAMP WHERE einvoice_api_key IS NOT NULL AND einvoice_checked_at IS NULL`)
  await card.getByLabel('Activar la facturación electrónica con esta organización').check()
  await card.getByRole('button', { name: 'Guardar' }).click()
  await expect(card.getByText('Facturación electrónica activa.')).toBeVisible()
  await expect(card.getByText('Activa · Pruebas')).toBeVisible()
})
