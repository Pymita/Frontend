import { expect, test } from '@playwright/test'
import { ADMIN, API, PLATFORM, apiLogin, loginUI, openSidebarGroup, sidebarGroup, sidebarItem } from './helpers'

/**
 * El tipo de negocio decide qué módulos ve la empresa: un billar no debe
 * ver recetas y un restaurante no debe ver cobro por tiempo.
 *
 * Patrón: crear la empresa por API (rápido), verificar por interfaz.
 */

/** Crea una empresa del tipo dado con su admin y devuelve sus credenciales. */
async function createCompany(request: any, businessType: string, slug: string) {
  const superToken = await apiLogin(request, PLATFORM.email, PLATFORM.password)

  const credentials = { email: `admin.${slug}@e2e.test`, password: 'negocio2026' }

  const response = await request.post(`${API}/platform/companies`, {
    headers: { Authorization: `Bearer ${superToken}` },
    data: {
      name: `E2E ${slug}`,
      business_type: businessType,
      admin: { name: 'Dueño E2E', ...credentials },
    },
  })
  expect(response.status()).toBe(201)

  return credentials
}

test('un billar no ve recetas pero sí cobro por tiempo', async ({ page, request }) => {
  const admin = await createCompany(request, 'billiard', 'billar')

  await loginUI(page, admin.email, admin.password)

  // Ve lo suyo...
  await expect(sidebarItem(page, 'Pedidos')).toBeVisible()
  await expect(sidebarItem(page, 'Productos')).toBeVisible()
  await expect(sidebarItem(page, 'Mesas')).toBeVisible()

  // ...pero no las recetas, que son de restaurante.
  await expect(sidebarItem(page, 'Recetas')).toHaveCount(0)

  // Y la URL directa lo devuelve a otra página.
  await page.goto('/recetas')
  await expect(page).not.toHaveURL(/\/recetas/)

  // En cambio sí puede crear mesas que cobran por tiempo.
  await page.goto('/mesas')
  await page.getByRole('button', { name: /Nueva mesa/i }).click()
  await expect(page.getByRole('dialog').getByLabel('Cobra por tiempo')).toBeVisible()
})

test('un restaurante ve recetas y no ofrece mesas que cobran por tiempo', async ({ page, request }) => {
  const admin = await createCompany(request, 'restaurant', 'restaurante')

  await loginUI(page, admin.email, admin.password)

  await expect(sidebarItem(page, 'Recetas')).toBeVisible()

  // "Cobra por tiempo" no aparece: no tiene ese módulo.
  await page.goto('/mesas')
  await page.getByRole('button', { name: /Nueva mesa/i }).click()
  await expect(page.getByRole('dialog').getByText('Cobra por tiempo')).toHaveCount(0)
})

test('la facturación automática es del cobro mensual: un restaurante no la ve', async ({ page, request }) => {
  const restaurant = await createCompany(request, 'restaurant', 'sin-cuotas')
  await loginUI(page, restaurant.email, restaurant.password)

  await expect(sidebarItem(page, 'Pedidos')).toBeVisible()
  await expect(sidebarItem(page, 'Facturación automática')).toHaveCount(0)
  await page.goto('/facturacion-automatica')
  await expect(page).not.toHaveURL(/facturacion-automatica/)
  // Cartera opens with Clientes too, so the restaurant has it.
  await expect(sidebarItem(page, 'Cartera')).toBeVisible()

  await page.evaluate(() => localStorage.clear())
  const condo = await createCompany(request, 'recurring', 'conjunto')
  await loginUI(page, condo.email, condo.password)

  await expect(sidebarItem(page, 'Facturación automática')).toBeVisible()
  await expect(sidebarItem(page, 'Cartera')).toBeVisible()
  await expect(sidebarItem(page, 'Pedidos')).toHaveCount(0)
  await expect(sidebarItem(page, 'Productos')).toHaveCount(0)
  // Variantes es del menú: sin ese módulo no aparece ni para el admin.
  await expect(sidebarItem(page, 'Variantes')).toHaveCount(0)
})

test('la plataforma puede personalizar los módulos de una empresa', async ({ page, request }) => {
  const admin = await createCompany(request, 'billiard', 'hibrido')

  // El super admin le activa recetas al billar (negocio híbrido: billar con cocina).
  const superToken = await apiLogin(request, PLATFORM.email, PLATFORM.password)
  const companies = await (
    await request.get(`${API}/platform/companies`, {
      headers: { Authorization: `Bearer ${superToken}` },
    })
  ).json()
  const company = companies.data.find((c: any) => c.slug === 'e2e-hibrido')
  expect(company).toBeTruthy()

  const updated = await request.put(`${API}/platform/companies/${company.id}`, {
    headers: { Authorization: `Bearer ${superToken}` },
    data: { modules: [...company.modules, 'recipes'] },
  })
  expect(updated.ok()).toBeTruthy()

  // Ahora el admin del billar sí ve recetas.
  await loginUI(page, admin.email, admin.password)
  await expect(sidebarItem(page, 'Recetas')).toBeVisible()
  await expect(sidebarItem(page, 'Mesas')).toBeVisible()
})

/**
 * How a company takes orders is presentation, not a module: a store that
 * sells from the app starts by customer (its type's preset), and its menu has
 * no tables to show. Choosing both in Configuración brings them back.
 */
test('una tienda que vende por cliente no ve Mesas ni el plano, y vuelven si elige mesas', async ({ page, request }) => {
  const superToken = await apiLogin(request, PLATFORM.email, PLATFORM.password)
  const admin = { email: `admin.tienda.${Date.now()}@e2e.test`, password: 'negocio2026' }
  const created = await request.post(`${API}/platform/companies`, {
    headers: { Authorization: `Bearer ${superToken}` },
    data: {
      name: `E2E Tienda de ropa ${Date.now()}`,
      business_type: 'store',
      // The store preset plus orders: it sells from the waiter app.
      modules: ['orders', 'menu', 'inventory', 'customers', 'expenses', 'reports'],
      admin: { name: 'Dueña E2E', ...admin },
    },
  })
  expect(created.status()).toBe(201)
  expect((await created.json()).data.order_mode).toBe('customers')

  await loginUI(page, admin.email, admin.password)
  await expect(sidebarItem(page, 'Pedidos')).toBeVisible()
  await expect(sidebarItem(page, 'Mesas')).toHaveCount(0)
  await expect(sidebarItem(page, 'Plano del salón')).toHaveCount(0)

  // Primeros pasos asks for no tables; registering customers is optional.
  await expect(page.getByTestId('setup-guide')).toBeVisible()
  await expect(page.getByTestId('setup-step-tables')).toHaveCount(0)
  await expect(page.getByTestId('setup-step-customers')).toContainText('Registra a tus clientes')
  await expect(page.getByTestId('setup-step-customers')).toContainText('Opcional')

  // Ventas has no "Por mesa": every sale would be one row without a table.
  await page.goto('/ventas')
  await expect(page.getByRole('button', { name: 'Por producto' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Por mesa' })).toHaveCount(0)

  // The route stays reachable: hiding is presentation.
  await page.goto('/mesas')
  await expect(page).toHaveURL(/\/mesas$/)

  await openSidebarGroup(page, 'Administración')
  await sidebarItem(page, 'Configuración').click()
  const card = page.locator('.v-card', { has: page.getByRole('heading', { name: 'Cómo tomas los pedidos' }) })
  await expect(card.getByRole('radio', { name: /^Con clientes/ })).toBeChecked()
  await card.getByRole('radio', { name: /^Con mesas y clientes/ }).check()
  await card.getByRole('button', { name: 'Guardar cómo tomas los pedidos' }).click()
  await expect(page.getByText('Listo: los pedidos se toman por mesa o por cliente.')).toBeVisible()
  await expect(sidebarItem(page, 'Mesas')).toBeVisible()
  await expect(sidebarItem(page, 'Plano del salón')).toBeVisible()
})

test('con todos los módulos lo fijo del menú cabe a 700 px y todo el menú a 900 px', async ({ page, request }) => {
  // El menú más largo: Operación suma Facturación automática, Cartera y Contabilidad.
  const admin = await createCompany(request, 'other', 'todo')
  await page.setViewportSize({ width: 1366, height: 700 })
  await loginUI(page, admin.email, admin.password)

  const content = page.locator('.v-navigation-drawer__content')
  const fits = async () => content.evaluate(el => el.scrollHeight <= el.clientHeight)

  await expect(sidebarItem(page, 'Facturación automática')).toBeInViewport()
  await expect(sidebarItem(page, 'Cartera')).toBeInViewport()
  await expect(sidebarItem(page, 'Contabilidad')).toBeInViewport()
  await expect(sidebarItem(page, 'Consignación')).toBeInViewport()
  await expect(sidebarGroup(page, 'Administración')).toHaveAttribute('aria-expanded', 'false')
  await expect(sidebarGroup(page, 'Administración')).toBeInViewport({ ratio: 1 })
  await expect.poll(fits).toBe(true)

  // Administración open: Informes takes a row of its own and nothing scrolls.
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSidebarGroup(page, 'Administración')
  await expect(page.locator('.v-list-group__items')).not.toHaveClass(/expand-transition/)
  await expect(sidebarItem(page, 'Informes')).toBeInViewport()
  await expect(sidebarItem(page, 'Reservas')).toBeInViewport()
  await expect(sidebarItem(page, 'Taller')).toBeInViewport()
  await expect(sidebarItem(page, 'Configuración')).toBeInViewport()
  await expect(sidebarItem(page, 'Cerrar sesión')).toBeInViewport()
  await expect.poll(fits).toBe(true)
})
