import { expect, test, type Locator, type Page } from '@playwright/test'
import { API, createCompany, displayDate, loginUI } from './helpers'

/** A field of an open dialog, by its label (the page behind has fields with the same names). */
const inDialog = (dialog: Locator, label: string) =>
  dialog.locator('.v-input').filter({ has: dialog.page().getByText(label, { exact: true }) })

/** Local date n days from today, as the API and the calendar write it. */
const isoIn = (days: number): string => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toLocaleDateString('en-CA')
}
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const spokenDay = (iso: string): string => {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year!, month! - 1, day!)
  return `${WEEKDAYS[date.getDay()]} ${day} de ${MONTHS[month! - 1]}`
}

/** The calendar shows one month: moves forward until the day is in it. */
async function showMonthOf(page: Page, iso: string) {
  const [year, month] = iso.split('-').map(Number)
  const name = `${MONTHS[month! - 1]} de ${year}`
  const title = name.charAt(0).toUpperCase() + name.slice(1)
  for (let i = 0; i < 3 && !(await page.getByRole('heading', { name: title, exact: true }).isVisible()); i++) {
    await page.getByRole('button', { name: /^Mes siguiente/ }).click()
  }
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

/**
 * Reservas (phase 1): a conjunto's admin creates the salón social; a resident
 * opens the public page with the conjunto's code, sees the free days and asks
 * for it; the admin sees it on Inicio, approves it, blocks another day, and the
 * resident follows it with the code. The public page never shows who booked.
 */
test('un residente pide el salón social en la página pública y la administración lo aprueba', async ({ page, browser, request }) => {
  const company = await createCompany(request, 'conjunto-reservas', { business_type: 'recurring' })
  const auth = { Authorization: `Bearer ${company.token}`, Accept: 'application/json' }
  const slug = (await (await request.get(`${API}/auth/me`, { headers: auth })).json()).user.company.slug as string
  const stamp = Date.now() % 1_000_000
  const resident = `Ana Residente ${stamp}`
  const document = String(1_100_000_000 + stamp)
  expect((await request.post(`${API}/customers`, { headers: auth, data: { document_type: 'CC', document_number: document, name: resident } })).status()).toBe(201)

  // The admin creates the space and its rules.
  await page.setViewportSize({ width: 1440, height: 900 })
  await loginUI(page, company.credentials.email, company.credentials.password)
  await page.goto('/reservas')
  await expect(page.getByText(`/reservar/${slug}`)).toBeVisible()
  await page.getByRole('tab', { name: 'Espacios' }).click()
  await page.getByRole('button', { name: 'Nuevo espacio' }).click()
  const spaceDialog = page.getByRole('dialog')
  await inDialog(spaceDialog, 'Nombre *').locator('input').fill('Salón social')
  await inDialog(spaceDialog, 'Zona').locator('input').fill('Torre 1')
  await inDialog(spaceDialog, 'Capacidad (personas)').locator('input').fill('60')
  await inDialog(spaceDialog, 'Reglas que lee quien reserva').locator('textarea').first().fill('Música hasta las 10 p. m.')
  await inDialog(spaceDialog, 'Mínimo de horas').locator('input').fill('2')
  await inDialog(spaceDialog, 'Máximo de horas').locator('input').fill('6')
  await spaceDialog.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText('Espacio Salón social creado.')).toBeVisible()
  await expect(page.locator('tbody tr', { hasText: 'Salón social' })).toContainText('Torre 1')

  // The resident, without an account, opens the page with the conjunto's code.
  const resident_ = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const pub = await resident_.newPage()
  await pub.goto('/reservar')
  await pub.getByLabel('Código del lugar').fill('no-existe-123')
  await pub.getByRole('button', { name: 'Ver espacios' }).click()
  await expect(pub.getByText('No encontramos un lugar con ese código que reciba reservas en línea. Revisa el código con la administración.')).toBeVisible()
  await pub.getByLabel('Código del lugar').fill(slug)
  await pub.getByRole('button', { name: 'Ver espacios' }).click()
  await expect(pub.getByRole('heading', { name: /^Reservas en E2E conjunto-reservas/ })).toBeVisible()
  await expect(pub.getByText('Música hasta las 10 p. m.')).toBeVisible()

  // Today cannot be chosen (one day ahead at least); in three days, yes.
  const day = isoIn(3)
  await showMonthOf(pub, day)
  await pub.getByRole('button', { name: new RegExp(`^${spokenDay(day)}, libre$`) }).click()
  await pub.locator('.v-select').filter({ hasText: 'Desde *' }).click()
  await pub.locator('.v-overlay--active').getByRole('option', { name: '2:00 p. m.', exact: true }).click()
  await pub.locator('.v-select').filter({ hasText: 'Hasta *' }).click()
  await pub.locator('.v-overlay--active').getByRole('option', { name: '6:00 p. m.', exact: true }).click()
  await pub.getByLabel('¿Cuántas personas? *').fill('30')
  await pub.getByLabel('A nombre de *').fill(resident)
  await pub.getByLabel('Número de documento *').fill(document)
  await pub.getByLabel('Teléfono de contacto *').fill('3001112233')
  await pub.getByLabel('¿Para qué evento es? *').fill('Cumpleaños')
  await pub.getByLabel('Observaciones (opcional)').fill('Llegamos a decorar a la 1:00 p. m.')
  // Without the authorization of the data it is not sent.
  await pub.getByRole('button', { name: 'Enviar solicitud' }).click()
  await expect(pub.getByText('Para enviar la solicitud acepta el tratamiento de tus datos.')).toBeVisible()
  await pub.getByRole('checkbox', { name: /Autorizo el tratamiento de mis datos/ }).check()
  await pub.getByRole('button', { name: 'Enviar solicitud' }).click()
  const sent = pub.getByRole('dialog')
  await expect(sent.getByText('Recibimos tu solicitud')).toBeVisible()
  const code = (await sent.getByLabel('Código de la reserva').textContent())!.trim()
  expect(code).toMatch(/^[A-Z2-9]{8}$/)
  await expect(sent).toContainText('Pendiente')
  await sent.getByRole('button', { name: 'Listo' }).click()
  // The calendar now says "Solicitado", never who.
  await expect(pub.getByRole('button', { name: /Solicitado: 2:00 p\. m\. a 6:00 p\. m\./ })).toBeVisible()
  await expect(pub.getByText(resident)).toHaveCount(0)

  // The admin sees it on Inicio and approves it in Solicitudes.
  await page.goto('/dashboard')
  await expect(page.getByRole('link', { name: '1 solicitud por responder' })).toBeVisible()
  await expect(page.getByText(`Salón social (Torre 1): 2:00 p. m. a 6:00 p. m. · ${resident}, por aprobar`)).toBeVisible()
  await page.goto('/reservas')
  await page.getByRole('tab', { name: /Solicitudes/ }).click()
  const request_ = page.getByRole('article').or(page.locator('.v-card', { hasText: `Código ${code}` })).first()
  await expect(request_).toContainText(`Cliente registrado: ${resident}`)
  await expect(request_).toContainText('Llegamos a decorar a la 1:00 p. m.')
  await request_.getByRole('button', { name: 'Aprobar' }).click()
  await expect(page.getByText(`Aprobaste la reserva de ${resident}.`)).toBeVisible()

  // A block for the next day: whole day, with its reason.
  const blocked = isoIn(4)
  await page.getByRole('button', { name: 'Bloquear fechas' }).click()
  const blockDialog = page.getByRole('dialog')
  await inDialog(blockDialog, 'Fecha *').locator('input').fill(displayDate(blocked))
  await inDialog(blockDialog, 'Hasta (último día)').locator('input').fill(displayDate(blocked))
  await inDialog(blockDialog, 'Motivo *').locator('textarea').first().fill('Mantenimiento del piso')
  await blockDialog.getByRole('button', { name: 'Bloquear', exact: true }).click()
  await expect(page.getByText('Bloqueaste Salón social: nadie puede pedirlo en esas fechas.')).toBeVisible()
  await showMonthOf(page, day)
  await expect(page.getByRole('button', { name: new RegExp(`^Aprobada de Salón social, ${resident}`) })).toBeVisible()
  // The chip opens the booking with who asked, what for and who approved it.
  await page.getByRole('button', { name: new RegExp(`^Aprobada de Salón social, ${resident}`) }).click()
  const detail = page.getByRole('dialog')
  await expect(detail).toContainText('3001112233')
  await expect(detail).toContainText('Cumpleaños')
  await expect(detail).toContainText('Administradora E2E')
  await detail.getByRole('button', { name: 'Cerrar' }).click()

  // The resident follows it with the code; the blocked day reads busy, with no reason.
  await pub.reload()
  await pub.getByText('¿Ya pediste una reserva? Consúltala con tu código').click()
  await pub.getByLabel('Código de la reserva').fill(code.toLowerCase())
  await pub.getByRole('button', { name: 'Consultar' }).click()
  await expect(pub.getByText('Tu reserva está aprobada: el espacio es tuyo en ese horario.')).toBeVisible()
  await showMonthOf(pub, blocked)
  await expect(pub.getByRole('button', { name: 'Ocupado: todo el día' })).toBeVisible()
  await expect(pub.getByText('Mantenimiento del piso')).toHaveCount(0)
  await resident_.close()
})

/**
 * The admin keeps Reservas (and Inicio) open: a request from the public page
 * shows up on its own, with a notice, without leaving and coming back.
 */
test('una solicitud nueva aparece sola en Reservas y en Inicio, sin volver a entrar', async ({ page, request }) => {
  const company = await createCompany(request, 'conjunto-refresco', { business_type: 'recurring' })
  const auth = { Authorization: `Bearer ${company.token}`, Accept: 'application/json' }
  const slug = (await (await request.get(`${API}/auth/me`, { headers: auth })).json()).user.company.slug as string
  const space = await request.post(`${API}/reservation-spaces`, {
    headers: auth,
    data: { name: 'Zona BBQ', zone: 'Torre 2', opens_at: '08:00', closes_at: '22:00', min_hours: 2, max_hours: 6, lead_days: 1, horizon_days: 60 },
  })
  expect(space.status()).toBe(201)
  const spaceId = (await space.json()).data.id as number
  const ask = async (name: string, date: string) => {
    const response = await request.post(`${API}/public/reservations/${slug}`, {
      headers: { Accept: 'application/json' },
      data: {
        space_id: spaceId, date, start_time: '10:00', end_time: '12:00', name, document_number: '80123456',
        phone: '3001112233', guests: 10, event: 'Asado familiar', accept_privacy: true,
      },
    })
    expect(response.status()).toBe(201)
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  await loginUI(page, company.credentials.email, company.credentials.password)
  await page.goto('/reservas')
  await page.getByRole('tab', { name: /Solicitudes/ }).click()
  await expect(page.getByText('Beto Vecino')).toHaveCount(0)

  await ask('Beto Vecino', isoIn(5))
  await expect(page.getByText('Llegó una solicitud nueva.')).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.v-card', { hasText: 'Beto Vecino' }).first()).toContainText('Asado familiar')

  // Inicio too: the card picks up the next one on its own.
  await page.goto('/dashboard')
  await expect(page.getByRole('link', { name: '1 solicitud por responder' })).toBeVisible()
  await ask('Carla Vecina', isoIn(6))
  await expect(page.getByRole('link', { name: '2 solicitudes por responder' })).toBeVisible({ timeout: 25_000 })
  await expect(page.getByText('Zona BBQ (Torre 2): 10:00 a. m. a 12:00 p. m. · Carla Vecina, por aprobar')).toBeVisible()
})
