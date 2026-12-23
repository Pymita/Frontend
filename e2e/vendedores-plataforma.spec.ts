import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { API, PLATFORM, acceptPrivacyPolicy, apiLogin, field, loginUI, pickOption, sidebarItem, uniqueNit } from './helpers'

/**
 * Capa comercial de la plataforma: vendedores, precio acordado en la
 * suscripción, pagos que exigen motivo cuando difieren, y la pestaña de
 * ventas por vendedor.
 */
test('vendedor, pago con motivo obligatorio y estadísticas de ventas', async ({ page, request }) => {
  const token = await apiLogin(request, PLATFORM.email, PLATFORM.password)
  const auth = { Authorization: `Bearer ${token}` }
  const stamp = Date.now()

  await loginUI(page, PLATFORM.email, PLATFORM.password)

  // --- Crear el vendedor por interfaz (sección de la barra lateral) ---
  await sidebarItem(page, 'Vendedores').click()
  await page.getByRole('button', { name: /Nuevo vendedor/ }).click()
  await page.getByLabel('Nombre *').fill(`Vendedora E2E ${stamp}`)
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Vendedor creado')).toBeVisible()
  await expect(page.locator('tr', { hasText: `Vendedora E2E ${stamp}` })).toBeVisible()

  // --- Empresa con acuerdo comercial (por API, rápido) ---
  const sellers = await (await request.get(`${API}/platform/sellers`, { headers: auth })).json()
  const seller = sellers.data.find((s: any) => s.name === `Vendedora E2E ${stamp}`)

  const created = await request.post(`${API}/platform/companies`, {
    headers: auth,
    data: {
      name: `Comercial E2E ${stamp}`,
      admin: { name: 'Dueño', email: `comercial.${stamp}@e2e.test`, password: 'clave1234' },
      monthly_price: 150000,
      max_tables: 12,
      max_users: 8,
      seller_id: seller.id,
    },
  })
  expect(created.status()).toBe(201)
  const companyId = (await created.json()).data.id

  // --- Pago distinto al acuerdo: rechazado sin motivo, aceptado con él ---
  const noReason = await request.post(`${API}/platform/companies/${companyId}/subscription/payments`, {
    headers: auth,
    data: { amount: 100000 },
  })
  expect(noReason.status()).toBe(422)

  const withReason = await request.post(`${API}/platform/companies/${companyId}/subscription/payments`, {
    headers: auth,
    data: { amount: 100000, discrepancy_reason: 'Descuento de lanzamiento E2E' },
  })
  expect(withReason.status()).toBe(201)

  // --- Ventas › Por vendedor muestra a la vendedora con su recaudo ---
  await sidebarItem(page, 'Ventas').click()
  const statsRow = page.getByRole('region', { name: 'Por vendedor' }).locator('tr', { hasText: `Vendedora E2E ${stamp}` })
  await expect(statsRow).toBeVisible()
  await expect(statsRow).toContainText('$100.000')

  // --- El diálogo de suscripción avisa la diferencia por interfaz ---
  await sidebarItem(page, 'Empresas').click()
  const companyRow = page.locator('tr', { hasText: `Comercial E2E ${stamp}` })
  await companyRow.locator('.mdi-credit-card-outline').click()
  const payment = page.getByLabel('Monto (COP)')
  await expect(payment).not.toHaveAttribute('type', 'number')
  await payment.fill('120.000')
  await expect(page.getByText(/Indica el motivo de la diferencia/)).toBeVisible()
  // "150.000" is the agreed fee, not 150 pesos: no reason asked, and it is paid.
  await payment.fill('150.000')
  await expect(page.getByText(/Indica el motivo de la diferencia/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Registrar pago y extender periodo' }).click()
  await expect(page.getByText('Pago registrado y periodo extendido')).toBeVisible()

  // The agreed fee reads with its dots and a new one is typed the same way.
  await companyRow.locator('.mdi-credit-card-outline').click()
  const fee = page.getByLabel('Valor mensual (COP)')
  await expect(fee).toHaveValue('150.000')
  await expect(fee).not.toHaveAttribute('type', 'number')
  await fee.fill('1.250.000')
  await page.getByRole('button', { name: 'Guardar suscripción' }).click()
  await expect(page.getByText('Suscripción guardada')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click()

  await sidebarItem(page, 'Ventas').click()
  await expect(statsRow).toContainText('$1.250.000')
  await expect(statsRow).toContainText('$250.000')
})

/**
 * Seguimiento comercial: una empresa vendida aparece en Novedades y en Ventas
 * con quién la vendió, qué incluye y su precio; su pago se reparte (vendedor,
 * socios, mantenimiento); una ampliación se vuelve el acuerdo de la empresa,
 * y las ventas se corrigen o, si son ampliaciones, se eliminan.
 */
test('ventas: la venta inicial, el reparto del pago y una ampliación que cambia el acuerdo', async ({ page, request }) => {
  const token = await apiLogin(request, PLATFORM.email, PLATFORM.password)
  const auth = { Authorization: `Bearer ${token}` }
  const stamp = Date.now()
  const sellerName = `Vendedor Ventas ${stamp}`
  // The companies list pages by 10 ordered by name: this one sorts before every other company.
  const companyName = `Aaron Billar ${stamp}`

  const seller = await (await request.post(`${API}/platform/sellers`, { headers: auth, data: { name: sellerName } })).json()
  const created = await request.post(`${API}/platform/companies`, {
    headers: auth,
    data: {
      name: companyName,
      city: 'Pereira',
      business_type: 'billiard',
      admin: { name: 'Dueña Ventas', email: `ventas.${stamp}@e2e.test`, password: 'clave1234' },
      monthly_price: 150000,
      seller_id: seller.data.id,
    },
  })
  expect(created.status()).toBe(201)
  const companyId = (await created.json()).data.id
  expect((await request.post(`${API}/platform/companies/${companyId}/subscription/payments`, { headers: auth, data: { amount: 150000 } })).status()).toBe(201)

  await loginUI(page, PLATFORM.email, PLATFORM.password)

  // --- Empresas › Novedades: la empresa de hoy con su ciudad, su precio y quién la vendió ---
  const news = page.getByRole('region', { name: 'Novedades' })
  await expect(news.getByText(/^Hoy, \d{2} de .+ de \d{4}\. \d+ clientes? activos?: /)).toBeVisible()
  await news.getByRole('button', { name: /Empresas nuevas/ }).click()
  const newCompany = news.getByRole('list', { name: 'Empresas nuevas' }).getByRole('listitem').filter({ hasText: companyName })
  await expect(newCompany).toContainText('Pereira · Billar')
  await expect(newCompany).toContainText('$150.000/mes')
  await expect(newCompany).toContainText(`Vendió ${sellerName}`)
  await expect(newCompany).toContainText(`ventas.${stamp}@e2e.test`)
  await expect(newCompany).toContainText('Activa')
  await expect(page.locator('tr', { hasText: companyName }).filter({ hasText: 'usuarios' })).toContainText('· Pereira')

  // The payment's split, in the company's history.
  await page.getByRole('button', { name: `Ver detalle de ${companyName}` }).click()
  const detail = page.getByRole('dialog').filter({ hasText: 'Historial de pagos' })
  await expect(detail.locator('tr', { hasText: '$150.000' })).toContainText(`${sellerName} $45.000`)
  await detail.getByRole('button', { name: 'Cerrar' }).click()

  // --- Ventas: la venta inicial, el reparto y el vendedor ---
  await sidebarItem(page, 'Ventas').click()
  await expect(page.getByRole('heading', { name: 'Ventas', exact: true })).toBeVisible()
  const sales = page.getByRole('region', { name: 'Ventas del periodo' })
  const firstSale = sales.locator('tr', { hasText: companyName }).filter({ hasText: 'Nueva' })
  await expect(firstSale).toContainText('Pereira · Activa')
  await expect(firstSale).toContainText(sellerName)
  await expect(firstSale).toContainText('Cobro por tiempo')
  await expect(firstSale).toContainText('10 mesas · 5 empleados · plan standard')
  await expect(firstSale).toContainText('$150.000')

  const split = page.getByRole('region', { name: 'Reparto de lo recaudado' })
  await expect(split.locator('tr', { hasText: sellerName })).toContainText('$45.000')
  for (const partner of ['Valentina', 'Mauricio', 'Mantenimiento']) {
    await expect(split.locator('tr', { hasText: partner })).toBeVisible()
  }
  await expect(page.getByRole('region', { name: 'Por vendedor' }).locator('tr', { hasText: sellerName })).toContainText('$45.000')

  // Only this seller's sales.
  await field(page, 'Vendedor').click()
  await pickOption(page, sellerName)
  await expect(sales.locator('tbody tr')).toHaveCount(1)
  await expect(sales.locator('tbody tr')).toContainText(companyName)
  await page.getByRole('button', { name: 'Borrar Vendedor' }).click()
  await expect(sales.locator('tbody tr', { hasText: companyName })).toHaveCount(1)

  // --- Registrar ampliación: parte del acuerdo de hoy y lo reemplaza ---
  await page.getByRole('button', { name: 'Registrar ampliación' }).click()
  const upgrade = page.getByRole('dialog').filter({ hasText: 'Registrar ampliación' })
  await upgrade.getByLabel('Empresa *').fill(companyName)
  await pickOption(page, companyName)
  await expect(upgrade.getByText(`Hoy paga $150.000.`)).toBeVisible()
  const fee = upgrade.getByLabel('Nuevo valor mensual (COP) *')
  await expect(fee).toHaveValue('150.000')
  await fee.fill('200.000')
  await upgrade.getByLabel('Mesas incluidas').fill('15')
  await upgrade.getByLabel('Recetas').check()
  await upgrade.getByLabel('Notas (opcional)').fill('Le sumamos recetas')
  await upgrade.getByRole('button', { name: 'Registrar ampliación' }).click()
  await expect(page.getByText(`Ampliación registrada: "${companyName}" queda con los módulos, el valor mensual y los límites de esta venta.`)).toBeVisible()
  await expect(upgrade).toHaveCount(0)

  const upgradeRow = sales.locator('tr', { hasText: companyName }).filter({ hasText: 'Ampliación' })
  await expect(upgradeRow).toContainText('$200.000')
  await expect(upgradeRow).toContainText('antes $150.000')
  await expect(upgradeRow).toContainText('Recetas')
  await expect(upgradeRow).toContainText('15 mesas')
  await expect(upgradeRow).toContainText('Le sumamos recetas')
  await expect(upgradeRow).toContainText('Sin vendedor')

  // --- Corregir la venta inicial ---
  await page.getByRole('button', { name: `Editar la venta inicial de ${companyName}` }).click()
  const edit = page.getByRole('dialog').filter({ hasText: 'Editar venta' })
  await expect(edit.getByText('También es el vendedor de la suscripción. Los pagos ya registrados conservan su reparto.')).toBeVisible()
  await edit.getByLabel('Notas (opcional)').fill('Cerrada en la feria')
  await edit.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText('Venta actualizada')).toBeVisible()
  await expect(firstSale).toContainText('Cerrada en la feria')

  // --- Eliminar la ampliación: el acuerdo de la empresa no cambia ---
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: `Eliminar la ampliación de ${companyName}` }).click()
  await expect(page.getByText(`Se eliminó la ampliación de "${companyName}". La empresa conserva sus módulos, su valor mensual y sus límites actuales.`)).toBeVisible()
  await expect(upgradeRow).toHaveCount(0)
  await expect(page.getByRole('button', { name: `Eliminar la ampliación de ${companyName}` })).toHaveCount(0)

  await sidebarItem(page, 'Empresas').click()
  await page.getByRole('button', { name: `Suscripción de ${companyName}` }).click()
  await expect(page.getByLabel('Valor mensual (COP)')).toHaveValue('200.000')
  await expect(page.getByLabel('Límite de mesas')).toHaveValue('15')
})

/**
 * Una cuenta de prueba (una demo, una copia para ensayar) no es un cliente:
 * marcada desde su fila, sale de Novedades y de Ventas, y vuelve al marcarla
 * como cliente real.
 */
test('una cuenta de prueba no cuenta en Novedades ni en Ventas hasta marcarla como cliente real', async ({ page, request }) => {
  const token = await apiLogin(request, PLATFORM.email, PLATFORM.password)
  const stamp = Date.now()
  // The companies list pages by 10 ordered by name: this one sorts before every other company.
  const name = `Aaron Demo ${stamp}`
  const created = await request.post(`${API}/platform/companies`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { name, monthly_price: 90000, admin: { name: 'Dueña Demo', email: `demo.${stamp}@e2e.test`, password: 'clave1234' } },
  })
  expect(created.status()).toBe(201)

  await loginUI(page, PLATFORM.email, PLATFORM.password)
  const news = page.getByRole('region', { name: 'Novedades' })
  const listed = news.getByRole('listitem').filter({ hasText: name })
  await news.getByRole('button', { name: /Empresas nuevas/ }).click()
  await expect(listed).toBeVisible()
  const row = page.locator('tr', { hasText: name }).filter({ hasText: 'usuarios' })
  await expect(row.getByText('Cuenta de prueba')).toHaveCount(0)

  await page.getByRole('button', { name: `Marcar ${name} como cuenta de prueba` }).click()
  await expect(page.getByText(`"${name}" quedó como cuenta de prueba: ya no cuenta en Novedades, Ventas ni comisiones.`)).toBeVisible()
  // It leaves the real customers for "De prueba".
  await expect(row).toHaveCount(0)
  await page.getByRole('radio', { name: /^De prueba/ }).click()
  await expect(row.getByText('Cuenta de prueba')).toBeVisible()
  await expect(listed).toHaveCount(0)
  await expect(news.getByText(/cuentas? de prueba no cuentan?\./)).toBeVisible()

  await sidebarItem(page, 'Ventas').click()
  const sales = page.getByRole('region', { name: 'Ventas del periodo' })
  await expect(sales.getByText('Nueva').first()).toBeVisible()
  await expect(sales.locator('tr', { hasText: name })).toHaveCount(0)

  // It became a customer after all: it counts again.
  await sidebarItem(page, 'Empresas').click()
  await page.getByRole('button', { name: `Marcar ${name} como cliente real` }).click()
  await expect(page.getByText(`"${name}" volvió a contar como cliente real.`)).toBeVisible()
  await expect(row).toHaveCount(0)
  await page.getByRole('radio', { name: /^Reales/ }).click()
  await expect(row.getByText('Cuenta de prueba')).toHaveCount(0)
  // Coming back from Ventas mounts the view again, with its panels closed.
  await news.getByRole('button', { name: /Empresas nuevas/ }).click()
  await expect(listed).toBeVisible()
  await sidebarItem(page, 'Ventas').click()
  await expect(sales.locator('tr', { hasText: name })).toContainText('$90.000')
})

/** A new workshop takes its orders by customer, as the API's preset: the form must not send tables instead. */
test('nueva empresa de tipo Taller queda con pedidos por cliente', async ({ page }) => {
  await loginUI(page, PLATFORM.email, PLATFORM.password)
  await page.getByRole('button', { name: /Nueva empresa/ }).click()
  const dialog = page.getByRole('dialog').filter({ hasText: 'Nueva empresa' })
  await field(page, 'Tipo de negocio').click()
  await page.getByRole('option', { name: /Taller/ }).click()
  await expect(dialog.getByLabel('Taller', { exact: true })).toBeChecked()
  await expect(field(page, 'Cómo toma los pedidos')).toContainText('Con clientes')
})

/**
 * Los campos obligatorios de "Nueva empresa" se ven como tales al abrir el
 * formulario, no solo cuando falla el guardado.
 */
test('nueva empresa marca los campos obligatorios desde que se abre', async ({ page }) => {
  await loginUI(page, PLATFORM.email, PLATFORM.password)
  await page.getByRole('button', { name: /Nueva empresa/ }).click()

  const dialog = page.getByRole('dialog').filter({ hasText: 'Nueva empresa' })
  for (const label of ['Nombre de la empresa *', 'Nombre del administrador *', 'Correo de acceso *', 'Contraseña inicial *', 'Confirmar contraseña *']) {
    await expect(dialog.getByLabel(label)).toBeVisible()
  }
  // Los opcionales siguen diciendo que lo son, y aún no hay errores en rojo.
  await expect(dialog.getByLabel('Correo (opcional)')).toBeVisible()
  await expect(dialog.getByText('Nombre requerido')).toHaveCount(0)

  await page.waitForTimeout(400)
  await page.screenshot({ path: '../screenshots/nueva-empresa-obligatorios.png' })

  // The agreed fee is typed as pesos: "1.250.000" is a million and a quarter.
  const stamp = Date.now()
  await dialog.getByLabel('Nombre de la empresa *').fill(`Cuota E2E ${stamp}`)
  await dialog.getByLabel('Nombre del administrador *').fill('Dueña Cuota')
  await dialog.getByLabel('Correo de acceso *').fill(`cuota.${stamp}@e2e.test`)
  const fee = dialog.getByLabel('Valor mensual (COP)')
  await expect(fee).not.toHaveAttribute('type', 'number')
  await fee.fill('1.250.000')

  // The password is asked twice and each field shows what was typed on demand.
  const password = dialog.getByLabel('Contraseña inicial *')
  const confirmation = dialog.getByLabel('Confirmar contraseña *')
  await password.fill('clave1234')
  await confirmation.fill('clave1243')
  await expect(password).toHaveAttribute('type', 'password')
  await field(page, 'Contraseña inicial *').getByRole('button', { name: 'Mostrar contraseña' }).click()
  await expect(password).toHaveAttribute('type', 'text')
  await expect(password).toHaveValue('clave1234')
  await expect(field(page, 'Contraseña inicial *').getByRole('button', { name: 'Ocultar contraseña' })).toBeVisible()
  await expect(confirmation).toHaveAttribute('type', 'password')
  await field(page, 'Confirmar contraseña *').getByRole('button', { name: 'Mostrar contraseña' }).click()
  await expect(confirmation).toHaveAttribute('type', 'text')
  await expect(confirmation).toHaveValue('clave1243')

  // A typo in the confirmation blocks creating the company.
  await dialog.getByRole('button', { name: 'Crear empresa' }).click()
  await expect(dialog.getByText('Las contraseñas no coinciden.')).toBeVisible()
  await expect(dialog).toBeVisible()
  await confirmation.scrollIntoViewIfNeeded()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: '../screenshots/confirmar-contrasena-nueva-empresa-1440.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await confirmation.scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await page.screenshot({ path: '../screenshots/confirmar-contrasena-nueva-empresa-390.png' })
  await page.setViewportSize({ width: 1280, height: 720 })
  const token = await apiLogin(page.request, PLATFORM.email, PLATFORM.password)
  const companies = await (await page.request.get(`${API}/platform/companies`, { headers: { Authorization: `Bearer ${token}` } })).json()
  expect(companies.data.some((c: { name: string }) => c.name === `Cuota E2E ${stamp}`)).toBe(false)

  await confirmation.fill('clave1234')
  await expect(dialog.getByText('Las contraseñas no coinciden.')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Crear empresa' }).click()
  await expect(page.getByText('Empresa creada exitosamente')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await apiLogin(page.request, `cuota.${stamp}@e2e.test`, 'clave1234')

  await page.locator('tr', { hasText: `Cuota E2E ${stamp}` }).locator('.mdi-credit-card-outline').click()
  await expect(page.getByLabel('Valor mensual (COP)')).toHaveValue('1.250.000')
  // The admin signs in with the password that was confirmed.
  await apiLogin(page.request, `cuota.${stamp}@e2e.test`, 'clave1234')
})

/**
 * "Eliminar empresa": una empresa que se fue se borra desde el panel con las
 * reglas de tenant:delete. Desactivada, con su copia descargada y su código
 * escrito. Como nunca vendió, después se puede borrar del todo.
 */
test('eliminar una empresa desactivada después de descargar su copia', async ({ page, request }) => {
  const token = await apiLogin(request, PLATFORM.email, PLATFORM.password)
  const auth = { Authorization: `Bearer ${token}` }
  const stamp = Date.now()

  const create = async (name: string, email: string) => {
    const response = await request.post(`${API}/platform/companies`, {
      headers: auth,
      data: { name, admin: { name: 'Dueña E2E', email, password: 'clave1234' } },
    })
    expect(response.status()).toBe(201)
    return (await response.json()).data as { id: number; name: string; slug: string }
  }
  // The list pages by 10 ordered by name: these sort before every other company.
  const leavingEmail = `adios.${stamp}@e2e.test`
  const leaving = await create(`Adiós E2E ${stamp}`, leavingEmail)
  const staying = await create(`Abierta E2E ${stamp}`, `abierta.${stamp}@e2e.test`)

  const ownerToken = await apiLogin(request, leavingEmail, 'clave1234')
  const category = await request.post(`${API}/categories`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
    data: { name: `Bebidas ${stamp}` },
  })
  expect(category.status()).toBe(201)
  expect((await request.post(`${API}/platform/companies/${leaving.id}/toggle-active`, { headers: auth })).ok()).toBeTruthy()

  await loginUI(page, PLATFORM.email, PLATFORM.password)

  const row = page.locator('tr', { hasText: leaving.name })
  await expect(row.getByText('Inactiva', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: `Eliminar la empresa ${leaving.name}` }).click()
  const dialog = page.getByRole('dialog').filter({ hasText: `Eliminar ${leaving.name}` })
  // It never sold: borrarla del todo comes first; the business that left gets its data deleted.
  await expect(dialog.getByLabel('Borrarla definitivamente, con la empresa')).toBeChecked()
  await dialog.getByLabel('Eliminar sus datos y conservar la empresa').check()
  await expect(dialog.getByText('Lo que se borra')).toBeVisible()
  const planCount = (label: string) =>
    dialog.locator('tr').filter({ has: page.getByRole('cell', { name: label, exact: true }) }).getByRole('cell').nth(1)
  await expect(planCount('Categorías')).toHaveText('1')
  await expect(planCount('Usuarios')).toHaveText('1')
  await expect(dialog.getByText('Aún no has descargado una copia.')).toBeVisible()

  // Its trial ends in 15 days: only the business's request skips the 90 days.
  const remove = dialog.getByRole('button', { name: 'Eliminar sus datos' })
  const confirm = dialog.getByLabel(`Escribe ${leaving.slug} para confirmar`)
  await confirm.fill(leaving.slug)
  await expect(remove).toBeDisabled()
  await expect(dialog.getByText(/Sin esa solicitud, se puede eliminar desde el/)).toBeVisible()
  await dialog.getByLabel('El negocio pidió la eliminación (no esperar 90 días)').check()
  await expect(remove).toBeDisabled()
  await expect(dialog.getByLabel('Eliminar sin copia')).toBeVisible()

  // The copy is the tenant:export file of this company, and it counts as its copy.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Descargar copia' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(new RegExp(`^${leaving.slug}-\\d{8}-\\d{6}\\.json$`))
  const bundle = JSON.parse(readFileSync(await download.path(), 'utf8'))
  expect(bundle.format).toBe('servify-tenant')
  expect(bundle.company.slug).toBe(leaving.slug)
  expect(bundle.tables.categories.map((c: { name: string }) => c.name)).toEqual([`Bebidas ${stamp}`])
  await expect(dialog.getByText(/^Última copia: /)).toBeVisible()
  await expect(dialog.getByLabel('Eliminar sin copia')).toHaveCount(0)

  // Only its exact code turns the button on.
  await confirm.fill(`${leaving.slug}x`)
  await expect(remove).toBeDisabled()
  await confirm.fill(leaving.slug)
  await expect(remove).toBeEnabled()
  await remove.click()

  await expect(
    page.getByText(`Se eliminaron los datos de "${leaving.name}". Quedan la empresa desactivada, su suscripción, sus pagos y sus ventas.`),
  ).toBeVisible()
  await expect(dialog).toHaveCount(0)
  // Out of the real customers, into its own view.
  await expect(row).toHaveCount(0)
  await expect(page.locator('tr', { hasText: staying.name }).getByText('Activa', { exact: true })).toBeVisible()
  await page.getByRole('radio', { name: /^Datos eliminados/ }).click()
  await expect(row.getByText('Datos eliminados', { exact: true })).toBeVisible()
  await expect(row.getByText('Inactiva', { exact: true })).toHaveCount(0)
  await expect(row).toContainText('0 usuarios')

  // Nothing of it is kept by law (it never paid nor sold): it can go away whole.
  await row.getByRole('button', { name: `Eliminar la empresa ${leaving.name}` }).click()
  await expect(dialog.getByText('No le quedan datos por eliminar')).toHaveCount(0)
  await expect(dialog.getByText('no hay nada que la ley obligue a guardar')).toBeVisible()
  await expect(planCount('Suscripción')).toHaveText('1')
  await expect(planCount('Venta de Servify (el alta)')).toHaveText('1')
  const purge = dialog.getByRole('button', { name: 'Borrar definitivamente' })
  await expect(purge).toBeDisabled()
  await confirm.fill(leaving.slug)
  await purge.click()
  await expect(page.getByText(`Se borró "${leaving.name}" definitivamente. Su código "${leaving.slug}" y su nombre quedan libres.`)).toBeVisible()
  await expect(row).toHaveCount(0)
  await page.getByRole('radio', { name: /^Todas/ }).click()
  await expect(row).toHaveCount(0)

  // Its admin no longer exists.
  const login = await request.post(`${API}/auth/login`, {
    headers: { Accept: 'application/json' },
    data: { email: leavingEmail, password: 'clave1234' },
  })
  expect(login.status()).toBe(422)
  expect((await login.json()).message).toBe('Correo, usuario o contraseña incorrectos.')
})

/**
 * Empresas muestra por defecto los clientes reales; las de prueba, la que
 * factura la plataforma, las plantillas y las de datos eliminados tienen su
 * filtro, con cuántas hay, y la elección queda en el navegador. Una empresa
 * creada por error (sin ventas ni pagos) se borra del todo, activa, y su
 * código queda libre; una que ya pagó no, y el diálogo dice por qué.
 */
test('filtrar las empresas por tipo y borrar del todo una creada por error', async ({ page, request }) => {
  const token = await apiLogin(request, PLATFORM.email, PLATFORM.password)
  const auth = { Authorization: `Bearer ${token}` }
  const stamp = Date.now()
  const create = async (name: string, slug: string, extra: Record<string, unknown> = {}) => {
    const response = await request.post(`${API}/platform/companies`, {
      headers: auth,
      data: { name, slug, ...extra, admin: { name: 'Dueña E2E', email: `${slug}@e2e.test`, password: 'clave1234' } },
    })
    expect(response.status()).toBe(201)
    return (await response.json()).data as { id: number; name: string; slug: string }
  }
  const mistaken = await create(`Distribuidora Urava ${stamp}`, `distribuidora-urava-${stamp}`)
  const paying = await create(`Distribuidora Pagó ${stamp}`, `distribuidora-pago-${stamp}`, { monthly_price: 90000 })
  const demo = await create(`Distribuidora Demo ${stamp}`, `distribuidora-demo-${stamp}`, { is_test: true })
  const payment = await request.post(`${API}/platform/companies/${paying.id}/subscription/payments`, {
    headers: auth,
    data: { amount: 90000, method: 'transfer' },
  })
  expect(payment.ok()).toBeTruthy()

  await loginUI(page, PLATFORM.email, PLATFORM.password)
  const filter = (name: string) => page.getByRole('radio', { name: new RegExp(`^${name}`) })
  const rowOf = (name: string) => page.locator('tr', { hasText: name })
  const search = page.getByRole('textbox', { name: 'Buscar por nombre, código, NIT o ciudad' })
  await expect(filter('Reales')).toHaveAttribute('aria-checked', 'true')

  // The search narrows every count to these three.
  await search.fill(String(stamp))
  await expect(filter('Reales')).toHaveAccessibleName('Reales 2')
  await expect(filter('De prueba')).toHaveAccessibleName('De prueba 1')
  await expect(filter('Plantillas')).toHaveAccessibleName('Plantillas 0')
  await expect(filter('Datos eliminados')).toHaveAccessibleName('Datos eliminados 0')
  await expect(filter('Todas')).toHaveAccessibleName('Todas 3')
  await expect(rowOf(mistaken.name)).toBeVisible()
  await expect(rowOf(paying.name)).toBeVisible()
  await expect(rowOf(demo.name)).toHaveCount(0)

  await filter('De prueba').click()
  await expect(rowOf(demo.name).getByText('Cuenta de prueba')).toBeVisible()
  await expect(rowOf(mistaken.name)).toHaveCount(0)
  // Remembered in this browser; the search is not.
  await page.reload()
  await expect(filter('De prueba')).toHaveAttribute('aria-checked', 'true')
  await search.fill('urava')
  await expect(page.getByText(`Ninguna empresa de «De prueba» coincide con «urava».`)).toBeVisible()
  await filter('Reales').click()
  await expect(rowOf(mistaken.name)).toBeVisible()

  // It already paid the platform: that payment is kept, so only its data can go.
  await search.fill(paying.slug)
  await page.getByRole('button', { name: `Eliminar la empresa ${paying.name}` }).click()
  const refused = page.getByRole('dialog').filter({ hasText: `Eliminar ${paying.name}` })
  await expect(refused.getByText('No se puede borrar definitivamente')).toBeVisible()
  await expect(refused).toContainText(
    `"${paying.name}" no se puede borrar definitivamente: tiene 1 pago a la plataforma, y la ley obliga a guardar esos registros 10 años (art. 60 del Código de Comercio).`,
  )
  await expect(refused.getByText(`"${paying.name}" está activa. Desactívala primero para poder eliminarla.`)).toBeVisible()
  await expect(refused.getByRole('button', { name: 'Eliminar sus datos' })).toBeDisabled()
  await refused.getByRole('button', { name: 'Cancelar' }).click()

  // Created by mistake and never used: active, it goes away whole.
  await search.fill(mistaken.slug)
  await page.getByRole('button', { name: `Eliminar la empresa ${mistaken.name}` }).click()
  const dialog = page.getByRole('dialog').filter({ hasText: `Eliminar ${mistaken.name}` })
  await expect(dialog.getByText('no hay nada que la ley obligue a guardar')).toBeVisible()
  await expect(dialog.getByText('No se puede deshacer: la empresa desaparece de la lista y sus usuarios ya no podrán entrar.')).toBeVisible()
  // No choice to make: its data cannot be deleted alone while it is active.
  await expect(dialog.getByLabel('Eliminar sus datos y conservar la empresa')).toHaveCount(0)
  const purge = dialog.getByRole('button', { name: 'Borrar definitivamente' })
  const confirm = dialog.getByLabel(`Escribe ${mistaken.slug} para confirmar`)
  await confirm.fill(mistaken.name)
  await expect(purge).toBeDisabled()
  await confirm.fill(mistaken.slug)
  await purge.click()
  await expect(page.getByText(`Se borró "${mistaken.name}" definitivamente. Su código "${mistaken.slug}" y su nombre quedan libres.`)).toBeVisible()
  await expect(page.getByText(`Ninguna empresa de «Reales» coincide con «${mistaken.slug}».`)).toBeVisible()

  // Its admin is gone, and its code and name are free again.
  const login = await request.post(`${API}/auth/login`, {
    headers: { Accept: 'application/json' },
    data: { email: `${mistaken.slug}@e2e.test`, password: 'clave1234' },
  })
  expect(login.status()).toBe(422)
  const again = await create(mistaken.name, mistaken.slug)
  expect(again.slug).toBe(mistaken.slug)
})

/**
 * La dueña no se maneja con el enlace del correo: desde Plataforma le ponen
 * una contraseña temporal y se la dictan por teléfono. Al entrar con ella la
 * web no la deja hacer nada más que cambiarla; después sigue a Inicio y la
 * temporal ya no sirve.
 */
test('la plataforma le dicta una contraseña temporal a una dueña y al entrar debe cambiarla', async ({ page, request }) => {
  const token = await apiLogin(request, PLATFORM.email, PLATFORM.password)
  const stamp = Date.now()
  const owner = `Dueña Temporal ${stamp}`
  const email = `temporal.${stamp}@e2e.test`
  // The list pages by 10 ordered by name: this one sorts before every other company.
  const companyName = `Abarrotes E2E ${stamp}`
  const created = await request.post(`${API}/platform/companies`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { name: companyName, admin: { name: owner, email, password: 'inicial2026' } },
  })
  expect(created.status()).toBe(201)
  // She accepted the policy with her first password, so its dialog does not cover the step under test.
  await acceptPrivacyPolicy(request, email, 'inicial2026')
  const ownerToken = await apiLogin(request, email, 'inicial2026')
  const employee = await request.post(`${API}/users`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
    data: { name: `Cajero ${stamp}`, username: `cajero${stamp}`, password: 'cajero2026', role: 'employee' },
  })
  expect(employee.status()).toBe(201)

  await loginUI(page, PLATFORM.email, PLATFORM.password)
  await page.getByRole('button', { name: `Ver detalle de ${companyName}` }).click()
  const detail = page.getByRole('dialog').filter({ hasText: 'Historial de pagos' })
  await expect(detail.locator('tr', { hasText: `Cajero ${stamp}` })).toBeVisible()
  // Only an admin gets the action: an employee's password is the admin's, in Empleados.
  await expect(page.getByRole('button', { name: `Restablecer la contraseña de Cajero ${stamp}` })).toHaveCount(0)
  await page.getByRole('button', { name: `Restablecer la contraseña de ${owner}` }).click()

  const dialog = page.getByRole('dialog').filter({ hasText: 'Restablecer contraseña' })
  await expect(dialog.getByText(`${owner} · ${email}`)).toBeVisible()
  await expect(dialog.getByText('Díctasela al dueño: al entrar, el sistema le pedirá cambiarla.')).toBeVisible()
  const temporary = dialog.getByLabel('Contraseña temporal *')
  const confirmation = dialog.getByLabel('Confirmar contraseña *')
  await temporary.fill('Temporal2026')
  await confirmation.fill('Temporal2062')
  await expect(temporary).toHaveAttribute('type', 'password')
  await field(page, 'Contraseña temporal *').getByRole('button', { name: 'Mostrar contraseña' }).click()
  await expect(temporary).toHaveAttribute('type', 'text')
  await expect(temporary).toHaveValue('Temporal2026')
  await expect(confirmation).toHaveAttribute('type', 'password')
  await dialog.getByRole('button', { name: 'Guardar contraseña temporal' }).click()
  await expect(dialog.getByText('Las contraseñas no coinciden.')).toBeVisible()
  await expect(dialog).toBeVisible()

  await confirmation.fill('Temporal2026')
  await dialog.getByRole('button', { name: 'Guardar contraseña temporal' }).click()
  await expect(
    page.getByText(`Guardamos la contraseña temporal de ${owner}. Al entrar con ella, el sistema le pedirá cambiarla.`),
  ).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await expect(detail.locator('tr', { hasText: owner }).getByText('Contraseña temporal', { exact: true })).toBeVisible()
  // Her first password stopped working the moment it was saved.
  const first = await request.post(`${API}/auth/login`, { headers: { Accept: 'application/json' }, data: { email, password: 'inicial2026' } })
  expect(first.status()).toBe(422)

  const signIn = async (password: string) => {
    await page.goto('/login')
    await page.getByLabel('Correo o usuario').fill(email)
    await page.getByLabel('Contraseña', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  }
  await detail.getByRole('button', { name: 'Cerrar' }).click()
  await sidebarItem(page, 'Cerrar sesión').click()
  await page.waitForURL(/\/login/)

  // Right after signing in: only the new password is asked, with nothing of the app around it.
  await signIn('Temporal2026')
  await expect(page.getByText('Cambia tu contraseña', { exact: true })).toBeVisible()
  await expect(page.getByText('Entraste con una contraseña temporal. Elige una nueva que solo tú conozcas para seguir usando Servify POS.')).toBeVisible()
  await expect(page.getByLabel('Contraseña temporal')).toHaveCount(0)
  await expect(page.locator('.v-navigation-drawer')).toHaveCount(0)
  await page.getByLabel('Contraseña nueva').fill('Temporal2026')
  await page.getByLabel('Confirmar contraseña').fill('Temporal2026')
  await page.getByRole('button', { name: 'Guardar y continuar' }).click()
  await expect(page.getByText('Elige una contraseña distinta de la temporal que te dieron.')).toBeVisible()

  // Any other page lands back on the step, which now asks for the temporary password too.
  await page.goto('/pedidos')
  await expect(page).toHaveURL(/\/cambiar-contrasena$/)
  await expect(page.getByText('Cambia tu contraseña', { exact: true })).toBeVisible()
  await expect(page.locator('.v-navigation-drawer')).toHaveCount(0)
  await page.getByLabel('Contraseña temporal').fill('Temporal2062')
  await page.getByLabel('Contraseña nueva').fill('MiNegocio2026')
  await page.getByLabel('Confirmar contraseña').fill('MiNegocio2026')
  await page.getByRole('button', { name: 'Guardar y continuar' }).click()
  await expect(page.getByText('La contraseña temporal no es correcta.')).toBeVisible()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page).toHaveURL(/\/login$/)

  await signIn('Temporal2026')
  await page.getByLabel('Contraseña nueva').fill('MiNegocio2026')
  await page.getByLabel('Confirmar contraseña').fill('MiNegocio2026')
  await page.getByRole('button', { name: 'Guardar y continuar' }).click()
  await page.waitForURL(/\/dashboard/)
  await expect(page.locator('.v-app-bar-title')).toHaveText('Inicio')
  await expect(sidebarItem(page, 'Pedidos')).toBeVisible()

  // The temporary one is gone; hers works.
  await sidebarItem(page, 'Cerrar sesión').click()
  await page.waitForURL(/\/login/)
  await signIn('Temporal2026')
  await expect(page.getByText('Correo, usuario o contraseña incorrectos.')).toBeVisible()
  await expect(page).toHaveURL(/\/login$/)
  await signIn('MiNegocio2026')
  await page.waitForURL(/\/dashboard/)
  await expect(page.locator('.v-app-bar-title')).toHaveText('Inicio')
})

/** Datos de Servify, as the form of Cobros sends them. */
const ISSUER = {
  legal_name: 'Servify POS E2E',
  nit: '43999111',
  address: 'Calle 10 # 5-20',
  phone: '3000000000',
  document_notes: 'Bancolombia ahorros 123-456789-00',
}

/** A company with its monthly price, due this month, and its admin able to sign in. */
const payingCompany = async (request: any, auth: Record<string, string>, name: string, price: number, day: string) => {
  const created = await request.post(`${API}/platform/companies`, {
    headers: auth,
    data: { name, admin: { name: 'Dueña', email: `cobros.${Date.now()}.${Math.floor(Math.random() * 1e6)}@e2e.test`, password: 'clave1234' } },
  })
  expect(created.status(), await created.text()).toBe(201)
  const id = (await created.json()).data.id
  const saved = await request.put(`${API}/platform/companies/${id}/subscription`, {
    headers: auth,
    data: { monthly_price: price, status: 'active', current_period_end: day },
  })
  expect(saved.status(), await saved.text()).toBe(200)
  return id as number
}

/**
 * Plataforma › Cobros (12.1): Servify has no company of its own. Its data are
 * filled in once and every company is charged with the price and the cutoff
 * it already has: the cuenta de cobro, the payment and its receipt.
 */
test('cobros: con los datos de Servify se genera la cuenta de cobro de cada empresa y se registra su pago', async ({ page, request }) => {
  const token = await apiLogin(request, PLATFORM.email, PLATFORM.password)
  const auth = { Authorization: `Bearer ${token}` }
  const stamp = Date.now()
  const clientName = `Todo Urabá E2E ${stamp}`
  const { nit, digit } = uniqueNit('8')
  const today = new Date()
  const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  await payingCompany(request, auth, clientName, 119000, iso(today))
  const configured = (await (await request.get(`${API}/platform/issuer`, { headers: auth })).json()).data.configured

  await page.setViewportSize({ width: 1440, height: 900 })
  await loginUI(page, PLATFORM.email, PLATFORM.password)
  await sidebarItem(page, 'Cobros').click()
  await expect(page).toHaveURL(/\/plataforma\/cobros$/)

  // First time only (a retry finds them saved): nothing is issued until Servify's data are in.
  if (!configured) {
    await expect(page.getByText('Primero completa los datos de Servify')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Generar/ })).toHaveCount(0)
    await page.screenshot({ path: '../screenshots/cobros-sin-datos-1440.png' })
    await page.getByRole('button', { name: 'Completar datos' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Guardar' }).click()
    await expect(dialog.getByText('Este campo es obligatorio').first()).toBeVisible()
    await field(page, 'Nombre o razón social *').locator('input').fill(ISSUER.legal_name)
    await field(page, 'NIT *').locator('input').fill(ISSUER.nit)
    await field(page, 'Teléfonos *').locator('input').fill(ISSUER.phone)
    await field(page, 'Dirección *').locator('input').fill(ISSUER.address)
    await dialog.getByLabel('Cuentas para pagar y observaciones').fill(ISSUER.document_notes)
    await dialog.getByLabel('Próxima cuenta de cobro').fill('40')
    await page.screenshot({ path: '../screenshots/cobros-datos-servify-1440.png' })
    await dialog.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.getByText(/^Datos de Servify guardados\./)).toBeVisible()
    await expect(page.getByText('Primero completa los datos de Servify')).toHaveCount(0)
  }

  // It has no NIT yet: its row asks for it, with the company's name already in.
  await page.getByRole('textbox', { name: 'Buscar por empresa o documento' }).fill(String(stamp))
  const row = page.locator('tr', { hasText: clientName })
  await expect(row).toContainText('Falta el NIT')
  await row.getByRole('button', { name: `Poner NIT de ${clientName}` }).click()
  const billing = page.getByRole('dialog')
  await expect(billing.getByLabel('Nombre o razón social')).toHaveValue(clientName)
  await billing.getByLabel('Número de documento').fill(nit)
  await expect(billing).toContainText(`DV ${digit}`)
  await billing.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText(`Datos de cobro de ${clientName} guardados.`)).toBeVisible()

  // Its cuenta de cobro: this month's fee, printed with Servify's data.
  await expect(row).toContainText('Por generar')
  await row.getByRole('button', { name: `Generar la cuenta de cobro de ${clientName}` }).click()
  await expect(page.getByText('Se generó 1 cuenta de cobro.')).toBeVisible()
  await expect(row).toContainText('Por pagar')
  await expect(row).toContainText('$119.000')
  const number = (await row.innerText()).match(/CC-\d+/)![0]
  const popup = page.waitForEvent('popup')
  await row.getByRole('button', { name: `Imprimir ${number} de ${clientName}` }).click()
  const printed = await popup
  await expect(printed.locator('body')).toContainText(ISSUER.legal_name)
  await expect(printed.locator('body')).toContainText(ISSUER.document_notes)
  await expect(printed.locator('body')).toContainText('SUSCRIPCIÓN MENSUAL A SERVIFY POS')
  await expect(printed.locator('body')).toContainText(clientName)
  await printed.screenshot({ path: '../screenshots/cobros-cuenta-de-cobro.png', fullPage: true })
  await printed.close()
  await page.screenshot({ path: '../screenshots/cobros-por-pagar-1440.png' })

  // The payment starts from what it owes and leaves its receipt.
  await row.getByRole('button', { name: `Registrar pago de ${clientName}` }).click()
  const payment = page.getByRole('dialog')
  await expect(payment.getByLabel('Monto (COP)')).toHaveValue('119.000')
  await payment.getByLabel('Meses que cubre').fill('2')
  await expect(payment.getByLabel('Monto (COP)')).toHaveValue('238.000')
  await payment.getByLabel('Meses que cubre').fill('1')
  await expect(payment.getByLabel('Monto (COP)')).toHaveValue('119.000')
  // The dialog's own animation, only for the picture.
  await page.waitForTimeout(400)
  await page.screenshot({ path: '../screenshots/cobros-pago-1440.png' })
  await payment.getByRole('button', { name: 'Registrar pago y extender periodo' }).click()
  await expect(page.getByText(/Pago registrado y suscripción extendida\. Recibo de caja RC-\d+\./)).toBeVisible()
  await expect(row).toContainText('Pagada')

  // Empresas reads the same balance, and Servify is never one of its companies.
  await sidebarItem(page, 'Empresas').click()
  await page.getByRole('textbox', { name: 'Buscar por nombre, código, NIT o ciudad' }).fill(String(stamp))
  await expect(page.locator('tr', { hasText: clientName })).toContainText('Al día')
  await page.getByRole('radio', { name: /^Todas/ }).click()
  await page.getByRole('textbox', { name: 'Buscar por nombre, código, NIT o ciudad' }).fill(ISSUER.legal_name)
  await expect(page.getByText(/^Ninguna empresa de «Todas» coincide/)).toBeVisible()

  // On a phone the rows stack and nothing scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/plataforma/cobros')
  await page.getByRole('textbox', { name: 'Buscar por empresa o documento' }).fill(String(stamp))
  await expect(page.locator('tr', { hasText: clientName })).toContainText('Pagada')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: '../screenshots/cobros-390.png', fullPage: true })
})

/**
 * The detail of those charges stays in the tenant's own pages (12.1):
 * Facturación automática and Cartera, as Servify and without signing in as
 * anyone.
 */
test('la plataforma factura y recibe abonos desde sus propios módulos de Facturación automática y Cartera', async ({ page, request }) => {
  const token = await apiLogin(request, PLATFORM.email, PLATFORM.password)
  const auth = { Authorization: `Bearer ${token}` }
  const stamp = Date.now()
  const clientName = `Ferretería E2E ${stamp}`
  const { nit } = uniqueNit('7')
  const clientId = await payingCompany(request, auth, clientName, 119000, '2030-01-15')

  await page.setViewportSize({ width: 1440, height: 900 })
  await loginUI(page, PLATFORM.email, PLATFORM.password)

  // The sidebar has both modules, in the tenant's order, right after Cobros.
  const items = await page.locator('.v-navigation-drawer .v-list-item-title').allInnerTexts()
  expect(items.slice(0, 4)).toEqual(['Empresas', 'Cobros', 'Facturación automática', 'Cartera'])

  // Without Servify's data (when this runs alone) the module says where they go.
  if (!(await (await request.get(`${API}/platform/issuer`, { headers: auth })).json()).data.configured) {
    await sidebarItem(page, 'Facturación automática').click()
    await expect(page.getByText('Primero completa los datos de Servify')).toBeVisible()
    await page.getByRole('link', { name: 'Ir a Cobros' }).click()
    await expect(page).toHaveURL(/\/plataforma\/cobros$/)
    expect((await request.put(`${API}/platform/issuer`, { headers: auth, data: ISSUER })).status()).toBe(200)
  }
  const data = await request.put(`${API}/platform/companies/${clientId}/subscription/billing-customer`, {
    headers: auth,
    data: { name: clientName, document_type: 'NIT', document_number: nit },
  })
  expect(data.status(), await data.text()).toBe(200)

  // Facturar: its cuenta de cobro, from the tenant's own page.
  await sidebarItem(page, 'Facturación automática').click()
  await expect(page).toHaveURL(/\/plataforma\/facturacion-automatica$/)
  const feeRow = page.locator('tr', { hasText: clientName })
  await expect(feeRow).toContainText('$119.000')
  await page.getByRole('button', { name: `Editar y facturar a ${clientName}` }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Facturar solo a esta persona' }).click()
  await expect(page.getByText('Se generó 1 documento')).toBeVisible()
  await expect(feeRow).toContainText(/CC-\d+ · Por pagar/)

  // Cartera: the tab opens Plataforma's Cartera, with no cash shift.
  await page.getByRole('tab', { name: 'Cartera' }).click()
  await expect(page).toHaveURL(/\/plataforma\/cartera$/)
  await expect(page.locator('.v-app-bar-title')).toHaveText('Cartera')
  await expect(page.getByTestId('cash-open-chip')).toHaveCount(0)
  const panel = page.locator('.v-expansion-panel', { hasText: clientName })
  await expect(panel).toContainText('Saldo $119.000')
  await panel.getByRole('button', { name: 'Registrar abono', exact: true }).click()
  const dialog = page.getByRole('dialog').filter({ hasText: `Abono de ${clientName}` })
  await field(page, 'Valor del abono').locator('input').fill('50000')
  await dialog.getByRole('button', { name: 'Registrar abono' }).click()
  await expect(dialog).toContainText(/Abono registrado en el recibo de caja RC-\d+ por \$50\.000/)
  await dialog.getByRole('button', { name: 'Cerrar' }).click()
  await expect(panel).toContainText('Saldo $69.000')

  // Empresas reads the new balance from the same Cartera.
  await sidebarItem(page, 'Empresas').click()
  await page.getByRole('textbox', { name: 'Buscar por nombre, código, NIT o ciudad' }).fill(String(stamp))
  await expect(page.locator('tr', { hasText: clientName })).toContainText('Debe $69.000')
})
