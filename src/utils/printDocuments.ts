import { documentsTicketText } from './documentTicket'
import { isAndroid, loadTicketPrinter, startTicketPrint, ticketColumns } from './ticketPrinter'
import { lineQuantity, money, quantity, rateNumber } from './money'
/**
 * Documentos imprimibles en carta o media carta: cuenta de cobro / factura de venta y
 * recibo de caja de la facturación automática, la factura de venta de una
 * venta del POS, el cierre de caja de un turno y el comprobante de un retiro
 * de caja. Es UNA plantilla para todas
 * las empresas: el encabezado sale de los datos de cada una (Configuración >
 * Datos del negocio), así que cada negocio imprime con su nombre, NIT,
 * régimen, dirección, teléfonos y observaciones.
 */
import { FINAL_CONSUMER, customerLabel, documentKindLabels, durationLabel, playersLabel, taxLineLabel, taxRegimeLabels } from './labels'
import { APP_NAME } from './branding'
import { formatFullDateTime, formatIsoDate, toIsoDate } from './dates'
import { resolveImageUrl } from './images'
import { documentBase, verificationDigit } from './validation'
import { closeMethodLabel, compareMethodKeys, drawerText, paymentMethodLabel } from '../composables/usePaymentMethods'
import type { CashSession, CashWithdrawal, PaymentLine, PaymentMethodDetail } from '../services/salesService'
import type { OrderReceipt, ReceiptTimeDetail, TaxBreakdownLine } from '../services/ordersService'
import type { Settlement } from '../services/consignmentService'

export interface DocumentBusiness {
  legal_name: string
  trade_name?: string | null
  /** Without its verification digit; print it with `printedDocument('NIT', nit)`. */
  nit?: string | null
  /** The API's DIAN digit of `nit` (null for one saved before 2026-11 that prints as typed). */
  verification_digit?: string | null
  tax_regime?: string | null
  address?: string | null
  city?: string | null
  department?: string | null
  phone?: string | null
  email?: string | null
  document_notes?: string | null
  /** Relative to the API host (`/storage/...`) or the bucket's URL; resolve it before using it. */
  logo_url?: string | null
  complete?: boolean
}

/** The resolution a factura was numbered under, as it read then (not the current settings). */
export interface DocumentResolution {
  number: string
  date?: string | null
  prefix?: string | null
  range_from?: number | null
  range_to?: number | null
  valid_until?: string | null
}

export interface PrintableInvoice {
  document_kind: 'invoice' | 'collection' | 'credit_sale' | 'opening_balance'
  document_number: string
  issued_at: string
  due_date: string | null
  period: string | null
  customer_name: string
  customer_document_type: string | null
  customer_document: string | null
  customer_address: string | null
  customer_city: string | null
  customer_phone: string | null
  customer_email: string | null
  concept: string
  quantity: number
  unit_price: number
  subtotal: number
  /** What prints as SUBTOTAL, in whole pesos: − discount_before_tax + tax_amount = total. */
  subtotal_before_tax: number
  discount: number
  /** What prints as DESCUENTO: the discount before tax, since the tax is computed after it. */
  discount_before_tax: number
  tax_name: string | null
  tax_rate: number
  tax_amount: number
  total: number
  amount_paid: number
  balance: number
  notes: string | null
  seller: string | null
}

export interface PrintableReceipt {
  reference: string
  /** The day the abono is dated with (AAAA-MM-DD), which may be earlier than when it was keyed in. */
  paid_at: string | null
  /** When the abono was keyed in. */
  registered_at?: string | null
  payment_method: string | null
  /** The method with its current name and bank account (`/recurring-billing/receipts/{n}`). */
  payment_methods_detail?: PaymentMethodDetail[]
  notes: string | null
  received_by: string | null
  customer: {
    name: string
    document_type: string | null
    document: string | null
    address: string | null
    city: string | null
    phone: string | null
  }
  total: number
  lines: {
    payment_id?: number
    document_kind: 'invoice' | 'collection' | 'credit_sale' | 'opening_balance' | null
    document_number: string | null
    concept: string | null
    period: string | null
    document_total: number
    amount: number
    /** What the customer withheld with this abono: settles the document, no money received */
    withheld?: number
    withholdings?: { name: string; rate: number; base: number; amount: number }[]
    balance: number
  }[]
}

/** Where a customer can pay a monthly document (`pay_to`): the methods that show their bank account. */
export interface PayToAccount {
  name: string
  bank_account: string
}

/**
 * "Transferencia + Nequi": each method by its current name. A key the API
 * sent no detail for reads by its label. Paid with two or more (`lines`),
 * each one says what it brought: "Efectivo $50.000 + Nequi $30.000". The
 * bank account is not here: it prints among the observations (bankAccountNotes()).
 */
export const paymentMethodsText = (keys: string[], detail: PaymentMethodDetail[] = [], lines: PaymentLine[] = []): string => {
  const name = (key: string) => detail.find(method => method.key === key)?.name ?? paymentMethodLabel(key)
  // A no-break space keeps each method with its amount when the line wraps.
  if (lines.length > 1) return lines.map(line => `${name(line.payment_method)}\u00a0${money(line.amount)}`).join(' + ')
  return (keys.length ? keys : detail.map(method => method.key)).map(name).join(' + ')
}

/**
 * One observation per method that shows its bank account ("Puedes pagar en
 * Nequi: 300 123 4567"), the same words on every document. The API sends the
 * account only when the method's switch is on.
 */
export const bankAccountNotes = (methods: { name: string; bank_account: string | null }[] = []): string[] => [
  ...new Set(methods.filter(method => method.bank_account).map(method => `Puedes pagar en ${method.name}: ${method.bank_account}`)),
]

// ===== Valor en letras =====

const UNITS = [
  '', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve',
  'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve',
  'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve',
]
const TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa']
const HUNDREDS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos']

const below100 = (n: number): string =>
  n < 30 ? UNITS[n]! : TENS[Math.floor(n / 10)]! + (n % 10 ? ` y ${UNITS[n % 10]}` : '')

const below1000 = (n: number): string => {
  if (n === 100) return 'cien'
  const hundreds = Math.floor(n / 100)
  const rest = n % 100
  return [HUNDREDS[hundreds], rest ? below100(rest) : ''].filter(Boolean).join(' ')
}

// "uno" se acorta delante de "mil", "millones" y "pesos": veintiún mil, un peso.
const apocope = (words: string): string =>
  words.endsWith('veintiuno') ? words.replace(/veintiuno$/, 'veintiún') : words.replace(/uno$/, 'un')

const below1Million = (n: number): string => {
  const thousands = Math.floor(n / 1000)
  const rest = n % 1000
  const head = thousands === 0 ? '' : thousands === 1 ? 'mil' : `${apocope(below1000(thousands))} mil`
  return [head, rest ? below1000(rest) : ''].filter(Boolean).join(' ')
}

/** Valor en letras como va en las facturas colombianas: "SETENTA MIL PESOS M/CTE". */
export const amountInWords = (value: number): string => {
  const n = Math.round(Math.abs(value))
  if (n === 0) return 'CERO PESOS M/CTE'

  const millions = Math.floor(n / 1_000_000)
  const rest = n % 1_000_000
  const head = millions === 0 ? '' : millions === 1 ? 'un millón' : `${apocope(below1Million(millions))} millones`
  const tail = rest ? apocope(below1Million(rest)) : ''
  // Millones exactos llevan "de": un millón de pesos.
  const currency = rest === 0 && millions > 0 ? 'de pesos' : n === 1 ? 'peso' : 'pesos'

  return `${[head, tail].filter(Boolean).join(' ')} ${currency} M/CTE`.toUpperCase()
}

// ===== Formato =====

const escape = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')


/** DD/MM/AAAA sin pasar por Date: la zona horaria no corre el día. */
const dmy = (value: string | null | undefined): string => (value ? formatIsoDate(value) : '')

const periodName = (value: string): string => {
  const [y = 0, m = 1] = value.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })
}

/**
 * The resolution exactly as the business registered it: the range reads as
 * the numbers it authorizes, prefix immediately followed by the number.
 */
const resolutionLine = (resolution: DocumentResolution): string => {
  const prefix = resolution.prefix ?? ''
  return [
    `Resolución DIAN N.º ${resolution.number}${resolution.date ? ` del ${dmy(resolution.date)}` : ''}`,
    resolution.range_from && resolution.range_to ? `Rango ${prefix}${resolution.range_from} a ${prefix}${resolution.range_to}` : '',
    resolution.valid_until ? `Vigente hasta ${dmy(resolution.valid_until)}` : '',
  ].filter(Boolean).map(part => `<span>${escape(part)}</span>`).join(' · ')
}

/**
 * "Responsable de IVA", or '' when it must not print: the regime is a tax
 * statement of the NIT, and without a NIT loaded it is the database default,
 * not something the company said.
 */
export const taxRegimeText = (business: { nit?: string | null; tax_regime?: string | null }): string =>
  business.nit && business.tax_regime ? taxRegimeLabels[business.tax_regime] ?? '' : ''

/** "Impreso el 23/10/2026, 02:31 p. m.": the moment of printing, never the document's own date. */
export const printedAtText = (): string => `Impreso el ${formatFullDateTime(new Date().toISOString())}`

const header = (business: DocumentBusiness, kind: string, number: string, resolution: DocumentResolution | null = null): string => {
  const regime = taxRegimeText(business)
  const place = [business.city, business.department].filter(Boolean).join(' - ')
  const logo = resolveImageUrl(business.logo_url)
  return `
    <div class="box header">
      ${logo ? `<img class="logo" src="${escape(logo)}" alt="">` : ''}
      <div class="business">
        <div class="business-name">${escape(business.legal_name)}</div>
        ${business.trade_name ? `<div>${escape(business.trade_name)}</div>` : ''}
        ${business.nit || regime ? `<div>${business.nit ? `NIT: ${escape(printedDocument('NIT', business.nit))}` : ''}${business.nit && regime ? ' · ' : ''}${escape(regime.toUpperCase())}</div>` : ''}
        ${business.address ? `<div>${escape(business.address)}</div>` : ''}
        ${business.phone || place ? `<div>${business.phone ? `TELÉFONO: ${escape(business.phone)}` : ''} ${escape(place.toUpperCase())}</div>` : ''}
        ${business.email ? `<div>${escape(business.email)}</div>` : ''}
        ${resolution ? `<div class="resolution">${resolutionLine(resolution)}</div>` : ''}
      </div>
      <div class="box doc-number">
        <div class="doc-kind">${escape(kind)}</div>
        <div><span class="label">No.</span> <span class="number">${escape(number)}</span></div>
      </div>
    </div>`
}

/**
 * A document as every printed document writes it: the number without the
 * letter that tells customers with the same document apart ("123-A" prints
 * 123) and, next to a NIT, its DIAN verification digit ("900123456-8"); a
 * buyer's CC prints without it. The business's own NIT goes through here
 * too, as 'NIT' (a natural person's cédula is the NIT of its RUT). The
 * consumidor final's NIT is not a RUT and prints bare, and a document issued
 * when the NIT kept the digit typed after a dash reprints as it was.
 */
export const printedDocument = (type: string | null | undefined, document: string | null | undefined): string => {
  const number = documentBase(document)
  const digit = type === 'NIT' && number !== FINAL_CONSUMER.document ? verificationDigit(number) : null
  return digit === null ? number : `${number}-${digit}`
}

/** "NIT" for a NIT, the type otherwise: the label of the buyer's document row. */
const documentRow = (type: string | null | undefined, document: string | null | undefined, fallback: string): [string, string] =>
  [type === 'NIT' ? 'NIT' : type || fallback, printedDocument(type, document)]

const partyRows = (rows: [string, string | null | undefined][]): string =>
  rows
    .filter(([, value]) => value)
    .map(([label, value]) => `<div class="party-row"><span class="label">${escape(label)}:</span> ${escape(value)}</div>`)
    .join('')

const footer = (left: string, right: string) => `
  <div class="signatures">
    <div class="signature">${left}</div>
    <div class="signature">${right}</div>
  </div>
  <div class="printed-by">Documento impreso por computador · ${escape(APP_NAME)} · <span class="printed-at">${escape(printedAtText())}</span></div>`

/** The OBSERVACIONES box of a document: one line per note, in order (the text is escaped here). */
const notesBox = (notes: (string | null | undefined)[]): string => `
    <div class="box notes">
      <div class="label">OBSERVACIONES:</div>
      <div>${notes.filter(Boolean).map(escape).join('<br>') || '&nbsp;'}</div>
    </div>`

export const invoiceHtml = (
  business: DocumentBusiness,
  invoice: PrintableInvoice,
  resolution: DocumentResolution | null,
  payTo: PayToAccount[] = [],
): string => {
  const isInvoice = invoice.document_kind === 'invoice'
  const kind = isInvoice ? 'FACTURA DE VENTA' : 'CUENTA DE COBRO'

  return `
  <section class="document">
    ${header(business, kind, invoice.document_number, isInvoice ? resolution : null)}
    <div class="box party">
      <div class="party-grid">
        <div>
          ${partyRows([
            ['NOMBRE', invoice.customer_name],
            documentRow(invoice.customer_document_type, invoice.customer_document, 'NIT'),
            ['DIRECCIÓN', invoice.customer_address],
            ['TELÉFONO', invoice.customer_phone],
          ])}
        </div>
        <div>
          ${partyRows([
            ['FECHA (D/M/A)', formatFullDateTime(invoice.issued_at)],
            ['VENCE', dmy(invoice.due_date)],
            ['CIUDAD', invoice.customer_city],
            ['PERÍODO', invoice.period ? periodName(invoice.period) : null],
          ])}
        </div>
      </div>
    </div>
    <div class="box items">
      <table>
        <thead>
          <tr><th class="left">DESCRIPCIÓN</th><th>CANT.</th><th class="right">VL. UNIDAD</th><th class="right">VR. TOTAL</th></tr>
        </thead>
        <tbody>
          <tr>
            <td class="left">${escape(invoice.concept.toUpperCase())}</td>
            <td class="center">${invoice.quantity}</td>
            <td class="right">${money(invoice.unit_price)}</td>
            <td class="right">${money(invoice.subtotal)}</td>
          </tr>
        </tbody>
      </table>
      <div class="totals">
        <div><span>SUBTOTAL:</span> <span>${money(invoice.subtotal_before_tax)}</span></div>
        ${invoice.discount_before_tax > 0 ? `<div><span>DESCUENTO:</span> <span>-${money(invoice.discount_before_tax)}</span></div>` : ''}
        ${invoice.tax_amount > 0 ? `<div><span>${escape(invoice.tax_name || 'IMPUESTO')}:</span> <span>${money(invoice.tax_amount)}</span></div>` : ''}
        <div class="grand-total"><span>TOTAL:</span> <span>${money(invoice.total)}</span></div>
      </div>
    </div>
    <div class="son"><span class="label">SON:</span> ${escape(amountInWords(invoice.total))}</div>
    ${notesBox([business.document_notes, invoice.notes, ...bankAccountNotes(payTo)])}
    ${footer('RECIBIDO / CLIENTE', 'FIRMA VENDEDOR')}
  </section>`
}

/**
 * How a time line reads on the ticket and the factura: "1 h × 5 personas ×
 * $1.000/h" when each player pays, "45 min × $12.000/h" when the table does.
 * Null when its amount is not one product (a slice prorated by products).
 */
export const timeLineDetail = (detail?: ReceiptTimeDetail | null): string | null =>
  detail
    ? [durationLabel(detail.minutes), detail.players ? playersLabel(detail.players) : null, `${money(detail.rate)}/h`]
        .filter(Boolean)
        .join(' × ')
    : null

/** DETALLE DE IMPUESTOS: each tax with its rate, the base it was computed on and its amount. */
const taxDetailBox = (taxes: TaxBreakdownLine[]): string =>
  taxes.length === 0
    ? ''
    : `
    <div class="box tax-detail">
      <table class="compact">
        <thead>
          <tr><th class="left">DETALLE DE IMPUESTOS</th><th class="center">TARIFA</th><th class="right">BASE</th><th class="right">VALOR</th></tr>
        </thead>
        <tbody>
          ${taxes.map(tax => `
          <tr>
            <td class="left">${escape(tax.name)}</td>
            <td class="center">${escape(tax.rate_label)}</td>
            <td class="right">${money(tax.base)}</td>
            <td class="right">${money(tax.printed_amount ?? tax.amount)}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`

/** What a POS sale document is numbered with: its DIAN number, a segundo emisor's own, or its `#<order>-<n>` reference without one. */
export const saleDocumentNumber = (sale: OrderReceipt): string => sale.invoice_number || sale.issuer_document || sale.sale?.reference || ''

/** On every cuenta de cobro of a segundo emisor: why it is not a factura, as they declared it. */
export const ISSUER_NOTE = 'Persona natural no obligada a facturar ni responsable de IVA'

/**
 * One POS sale (`GET /orders/{id}/receipt?payment=`) as a letter document:
 * with a DIAN number it is the factura de venta with the resolution that
 * number came from in the header; without one it is the internal
 * comprobante de venta, numbered with its reference, as the ticket calls it.
 * Its value is the sale without the voluntary tip, which prints apart.
 */
export const saleInvoiceHtml = (business: DocumentBusiness, sale: OrderReceipt): string => {
  const isInvoice = !!sale.invoice_number
  const issuer = sale.issuer
  // A segundo emisor's sale is headed by that person: their name and ID, never the company's.
  const seller: DocumentBusiness = issuer
    ? { legal_name: issuer.name, trade_name: sale.business.legal_name, address: issuer.address, city: issuer.city, phone: issuer.phone }
    : business
  const value = Number(sale.total) - Number(sale.tip || 0)
  const lines = sale.items.map(item => ({ ...item, tax: item.tax_label || (item.tax_rate > 0 ? `${item.tax_rate}%` : '—') }))
  if (sale.time_amount && sale.time_amount > 0) {
    const detail = timeLineDetail(sale.time_detail)
    const name = detail ? `Tiempo de mesa: ${detail}` : 'Tiempo de mesa'
    lines.push({ quantity: 1, name, unit_price: sale.time_amount, total: sale.time_amount, tax_rate: 0, tax: '—' })
  }
  const methods = paymentMethodsText(sale.payment_methods, sale.payment_methods_detail, sale.payment_lines)

  return `
  <section class="document">
    ${header(seller, isInvoice ? 'FACTURA DE VENTA' : issuer ? 'CUENTA DE COBRO' : 'COMPROBANTE DE VENTA', saleDocumentNumber(sale), isInvoice ? sale.resolution : null)}
    <div class="box party">
      <div class="party-grid">
        <div>
          ${partyRows([
            ['CLIENTE', customerLabel(sale.customer.name)],
            documentRow(sale.customer.document_type, sale.customer.document, 'CC/NIT'),
            ['DIRECCIÓN', sale.customer.address],
            ['TELÉFONO', sale.customer.phone],
          ])}
        </div>
        <div>
          ${partyRows([
            ['FECHA (D/M/A)', sale.paid_at ? formatFullDateTime(sale.paid_at) : ''],
            ['MESA', sale.dining_table],
            ['ATENDIÓ', sale.waiter],
            ['FORMA DE PAGO', methods],
          ])}
        </div>
      </div>
    </div>
    <div class="box items">
      <table>
        <thead>
          <tr><th class="left">DESCRIPCIÓN</th><th>CANT.</th><th class="right">VL. UNIDAD</th><th class="center">IMPUESTO</th><th class="right">VR. TOTAL</th></tr>
        </thead>
        <tbody>
          ${lines.map(line => `
          <tr>
            <td class="left">${escape(line.name)}</td>
            <td class="center">${lineQuantity(line.quantity, line.unit)}</td>
            <td class="right">${money(line.unit_price)}</td>
            <td class="center">${line.tax}</td>
            <td class="right">${money(line.total)}</td>
          </tr>`).join('')}
        </tbody>
      </table>
      <div class="totals">
        <div><span>SUBTOTAL:</span> <span>${money(sale.subtotal_before_tax)}</span></div>
        ${sale.discount_before_tax > 0 ? `<div><span>DESCUENTO:</span> <span>-${money(sale.discount_before_tax)}</span></div>` : ''}
        ${sale.taxes?.length
          ? sale.taxes.map(tax => `<div><span>${escape(taxLineLabel(tax).toUpperCase())}:</span> <span>${money(tax.printed_amount ?? tax.amount)}</span></div>`).join('')
          : sale.included_vat > 0 ? `<div><span>IMPUESTO:</span> <span>${money(sale.included_vat)}</span></div>` : ''}
        ${sale.delivery_fee > 0 ? `<div><span>DOMICILIO:</span> <span>${money(sale.delivery_fee)}</span></div>` : ''}
        <div class="grand-total"><span>TOTAL:</span> <span>${money(value)}</span></div>
        ${sale.tip > 0 ? `<div><span>PROPINA VOLUNTARIA:</span> <span>${money(sale.tip)}</span></div>` : ''}
        ${sale.tip > 0 ? `<div class="grand-total"><span>TOTAL PAGADO:</span> <span>${money(sale.total)}</span></div>` : ''}
      </div>
    </div>
    ${taxDetailBox(sale.taxes ?? [])}
    <div class="son"><span class="label">SON:</span> ${escape(amountInWords(value))}</div>
    ${notesBox([issuer ? ISSUER_NOTE : business.document_notes, ...bankAccountNotes(sale.payment_methods_detail)])}
    ${footer('RECIBIDO / CLIENTE', 'ATENDIÓ')}
  </section>`
}

/**
 * The date is the day the abono was dated with and the hour is when it was
 * keyed in. An abono dated earlier prints both, so that hour is never read
 * as one of the earlier day.
 */
const receiptDates = (receipt: PrintableReceipt): [string, string][] => {
  const registered = receipt.registered_at
  if (!registered) return [['FECHA (D/M/A)', dmy(receipt.paid_at)]]
  if (!receipt.paid_at || toIsoDate(new Date(registered)) === receipt.paid_at.slice(0, 10)) {
    return [['FECHA (D/M/A)', formatFullDateTime(registered)]]
  }
  return [['FECHA (D/M/A)', dmy(receipt.paid_at)], ['REGISTRADO', formatFullDateTime(registered)]]
}

export const receiptHtml = (business: DocumentBusiness, receipt: PrintableReceipt): string => `
  <section class="document">
    ${header(business, 'RECIBO DE CAJA', receipt.reference)}
    <div class="box party">
      <div class="party-grid">
        <div>
          ${partyRows([
            ['RECIBIMOS DE', receipt.customer.name],
            documentRow(receipt.customer.document_type, receipt.customer.document, 'NIT'),
            ['DIRECCIÓN', receipt.customer.address],
            ['TELÉFONO', receipt.customer.phone],
          ])}
        </div>
        <div>
          ${partyRows([
            ...receiptDates(receipt),
            ['CIUDAD', receipt.customer.city],
            ['FORMA DE PAGO', paymentMethodsText(receipt.payment_method ? [receipt.payment_method] : [], receipt.payment_methods_detail)],
          ])}
        </div>
      </div>
    </div>
    <div class="son"><span class="label">LA SUMA DE:</span> ${escape(amountInWords(receipt.total))} (${money(receipt.total)})</div>
    <div class="box items">
      <table>
        <thead>
          <tr><th class="left">POR CONCEPTO DE</th><th class="right">VALOR DOCUMENTO</th><th class="right">ABONO</th><th class="right">SALDO</th></tr>
        </thead>
        <tbody>
          ${receipt.lines.map(line => {
            const kind = (documentKindLabels[line.document_kind ?? ''] ?? 'Cuenta de cobro').toLowerCase()
            // An opening balance's default concept is its kind: "Abono a saldo inicial FV-1 · Saldo inicial" says it twice.
            const concept = line.concept && line.concept.toLowerCase() !== kind ? ` · ${escape(line.concept)}` : ''
            return `
          <tr>
            <td class="left">Abono a ${kind} ${escape(line.document_number)}${concept}${line.period ? ` (${escape(periodName(line.period))})` : ''}</td>
            <td class="right">${money(line.document_total)}</td>
            <td class="right">${money(line.amount)}</td>
            <td class="right">${money(line.balance)}</td>
          </tr>`
          }).join('')}
        </tbody>
      </table>
      <div class="totals">
        ${receipt.lines.flatMap(line => line.withholdings ?? []).map(withholding =>
          `<div><span>${escape(`Retención ${withholding.name} ${rateNumber(withholding.rate)}%`.toUpperCase())}:</span> <span>${money(withholding.amount)}</span></div>`).join('')}
        <div class="grand-total"><span>TOTAL RECIBIDO:</span> <span>${money(receipt.total)}</span></div>
      </div>
    </div>
    ${notesBox([
      receipt.notes,
      receipt.received_by ? `Recibió: ${receipt.received_by}` : '',
      receipt.lines.some(line => (line.withheld ?? 0) > 0) ? 'La retención la practicó el cliente: salda el documento y se descuenta de los impuestos de quien recibe.' : '',
      ...bankAccountNotes(receipt.payment_methods_detail),
    ])}
    ${footer('ENTREGA (QUIEN PAGA)', 'RECIBIDO POR')}
  </section>`

const amountRows = (rows: [string, number | null | undefined, boolean?][]): string =>
  rows
    .map(([label, value, strong]) =>
      `<tr${strong ? ' class="grand-total"' : ''}><td class="left">${escape(label)}</td><td class="right">${value === null || value === undefined ? '—' : money(value)}</td></tr>`)
    .join('')

export const differenceText = (difference: number): string =>
  Math.abs(difference) < 0.01 ? 'Cuadra' : difference > 0 ? `Sobran ${money(difference)}` : `Faltan ${money(Math.abs(difference))}`

/**
 * The comprobante of one withdrawal, built from the withdrawal in hand (the
 * answer that registered it, or the shift that lists it), so a reprint never
 * changes. The cashier hands the money over and both sign.
 */
export const cashWithdrawalHtml = (business: DocumentBusiness, withdrawal: CashWithdrawal, shiftNumber: number): string => `
  <section class="document">
    ${header(business, 'RETIRO DE CAJA', String(withdrawal.number))}
    <div class="box party">
      <div class="party-grid">
        <div>
          ${partyRows([
            ['FECHA (D/M/A)', formatFullDateTime(withdrawal.at)],
            ['TURNO DE CAJA', `No. ${shiftNumber}`],
          ])}
        </div>
        <div>
          ${partyRows([['REGISTRÓ', withdrawal.user_name]])}
        </div>
      </div>
    </div>
    <div class="box">
      <table class="compact"><tbody>${amountRows([['VALOR RETIRADO', withdrawal.amount, true]])}</tbody></table>
    </div>
    <div class="son"><span class="label">SON:</span> ${escape(amountInWords(withdrawal.amount))}</div>
    <div class="box notes">
      <div class="label">OBSERVACIONES:</div>
      <div>${withdrawal.notes ? escape(withdrawal.notes) : '&nbsp;'}</div>
    </div>
    ${footer('ENTREGA (CAJERO)', 'RECIBE')}
  </section>`

/**
 * Liquidación de consignación (Consignación): what was sold of a supplier's
 * merchandise up to the cut-off and is owed at the agreed price. Built from
 * the lines kept when it was settled, so a reprint never changes. The
 * supplier issues its invoice for this total; both sign.
 */
export const consignmentSettlementHtml = (business: DocumentBusiness, settlement: Settlement): string => `
  <section class="document">
    ${header(business, 'LIQUIDACIÓN DE CONSIGNACIÓN', settlement.label)}
    <div class="box party">
      <div class="party-grid">
        <div>
          ${partyRows([
            ['CONSIGNANTE', settlement.supplier?.name],
            documentRow(settlement.supplier?.document_type ?? 'NIT', settlement.supplier?.document_number, 'NIT'),
            ['TELÉFONO', settlement.supplier?.phone],
          ])}
        </div>
        <div>
          ${partyRows([
            ['VENTAS HASTA', dmy(settlement.cut_off)],
            ['ELABORADA', settlement.created_at ? formatFullDateTime(settlement.created_at) : null],
            ['ESTADO', settlement.status === 'paid' ? `Pagada el ${dmy(settlement.paid_at)}` : settlement.status === 'cancelled' ? 'Anulada' : 'Por pagar'],
          ])}
        </div>
      </div>
    </div>
    <div class="box items">
      <table>
        <thead>
          <tr><th class="left">PRODUCTO</th><th class="right">VENDIDO</th><th class="right">DEVUELTO</th><th class="right">A PAGAR</th><th class="right">VALOR</th></tr>
        </thead>
        <tbody>
          ${settlement.lines.map(line => `
          <tr>
            <td class="left">${escape(line.product)}</td>
            <td class="right">${lineQuantity(line.out_quantity, line.unit)}</td>
            <td class="right">${line.back_quantity ? lineQuantity(line.back_quantity, line.unit) : '—'}</td>
            <td class="right">${lineQuantity(line.quantity, line.unit)}</td>
            <td class="right">${money(line.value)}</td>
          </tr>`).join('')}
        </tbody>
      </table>
      <div class="totals">
        <div class="grand-total"><span>TOTAL A PAGAR AL CONSIGNANTE:</span> <span>${money(settlement.total)}</span></div>
      </div>
    </div>
    <div class="son"><span class="label">SON:</span> ${escape(amountInWords(settlement.total))}</div>
    ${notesBox([
      settlement.notes,
      settlement.payment_note ? `Pago: ${settlement.payment_note}` : '',
      'Valores al precio pactado por unidad. El consignante factura este total; la mercancía no vendida sigue siendo suya.',
    ])}
    ${footer('ELABORÓ', 'CONSIGNANTE')}
  </section>`

const withdrawalsTable = (withdrawals: CashWithdrawal[], total: number): string => `
  <table class="compact">
    <thead><tr><th class="left">No.</th><th class="left">FECHA Y HORA</th><th class="left">REGISTRÓ</th><th class="left">NOTA</th><th class="right">VALOR</th></tr></thead>
    <tbody>
      ${withdrawals.map(w => `
      <tr>
        <td class="left">${w.number}</td>
        <td class="left">${escape(formatFullDateTime(w.at))}</td>
        <td class="left">${escape(w.user_name)}</td>
        <td class="left">${escape(w.notes ?? '')}</td>
        <td class="right">${money(w.amount)}</td>
      </tr>`).join('')}
      <tr class="grand-total"><td class="left" colspan="4">TOTAL RETIRADO</td><td class="right">${money(total)}</td></tr>
    </tbody>
  </table>`

const productsTable = (products: { name: string; quantity: number; unit?: string | null }[]): string => `
  <table class="compact">
    <thead><tr><th class="left">PRODUCTO</th><th class="right">CANT.</th></tr></thead>
    <tbody>${products.map(p => `<tr><td class="left">${escape(p.name)}</td><td class="right">${lineQuantity(p.quantity, p.unit)}</td></tr>`).join('')}</tbody>
  </table>`

/**
 * Built only from the summary frozen at the close, so a reprint never
 * changes. Closes frozen before 2026-10 have no sales, products or invoice
 * range: they print without them. `orders: false` (a company that only bills
 * monthly fees) prints its abonos without the orders' sales, tips and products.
 * The withdrawals of the shift are listed one by one and subtracted from the
 * cash to deliver.
 */
export const cashCloseHtml = (
  business: DocumentBusiness,
  session: CashSession,
  { orders = true }: { orders?: boolean } = {},
): string => {
  const summary = session.summary
  const drawer = drawerText(summary)
  const methods = Object.entries(summary.by_method).filter(([, totals]) => totals.count > 0).sort(([a], [b]) => compareMethodKeys(a, b))
  const recurring = Object.entries(summary.recurring_by_method).filter(([, amount]) => (amount ?? 0) > 0).sort(([a], [b]) => compareMethodKeys(a, b))
  const recurringTotal = recurring.reduce((sum, [, amount]) => sum + (amount ?? 0), 0)
  // Order charges that came in print whatever the modules say.
  const sales = orders || methods.length > 0
  const detailed = summary.sales_total !== null && sales
  const products = summary.products ?? []
  const half = Math.ceil(products.length / 2)
  const withdrawals = summary.cash_withdrawals?.list ?? []
  const withdrawn = summary.cash_withdrawals?.total ?? 0
  const invoices = summary.first_invoice
    ? summary.first_invoice === summary.last_invoice ? summary.first_invoice : `${summary.first_invoice} a ${summary.last_invoice}`
    : null
  const trail = session.adjustments.map(a =>
    `${formatFullDateTime(a.at)} · ${a.user_name} movió ${a.field === 'opened_at' ? 'la apertura' : 'el cierre'} ` +
    `de ${formatFullDateTime(a.from)} a ${formatFullDateTime(a.to)}: ${a.reason}` +
    (sales && a.before.sales_total !== null && a.after.sales_total !== null
      ? ` (ventas ${money(a.before.sales_total)} → ${money(a.after.sales_total)})`
      : ''))
  const notes = [session.closing_notes, ...trail].filter(Boolean).map(escape).join('<br>')

  return `
  <section class="document">
    ${header(business, 'CIERRE DE CAJA', String(session.number))}
    <div class="box party">
      <div class="party-grid">
        <div>
          ${partyRows([
            ['APERTURA', `${formatFullDateTime(session.opened_at)} · ${session.opened_by ?? 'Automática'}`],
            ['CIERRE', `${formatFullDateTime(session.closed_at)}${session.closed_by ? ` · ${session.closed_by}` : ''}`],
          ])}
        </div>
        <div>
          ${!sales
            ? partyRows([['ABONOS DE CUOTAS', money(recurringTotal)]])
            : detailed
              ? partyRows([
                  ['FACTURAS', invoices ?? 'Sin ventas'],
                  ['VENTAS', String(summary.sales_count ?? 0)],
                  ['PEDIDOS', String(summary.orders_count ?? 0)],
                ])
              : '<div class="party-row">Cierre anterior al resumen detallado</div>'}
        </div>
      </div>
    </div>
    <div class="box">
      <table class="compact">
        <thead>
          <tr><th class="left">RECIBIDO POR MEDIO DE PAGO</th>${sales ? '<th class="right">COBROS</th><th class="right">PROPINAS</th>' : ''}<th class="right">TOTAL</th></tr>
        </thead>
        <tbody>
          ${methods.map(([method, totals]) => `
          <tr>
            <td class="left">${escape(closeMethodLabel(summary, method))}</td>
            <td class="right">${totals.count}</td>
            <td class="right">${money(totals.tips)}</td>
            <td class="right">${money(totals.amount)}</td>
          </tr>`).join('')}
          ${recurring.map(([method, amount]) => `
          <tr>
            <td class="left">Abonos de cuotas · ${escape(closeMethodLabel(summary, method))}</td>
            ${sales ? '<td class="right"></td><td class="right"></td>' : ''}
            <td class="right">${money(amount ?? 0)}</td>
          </tr>`).join('')}
          ${methods.length || recurring.length
            ? ''
            : `<tr><td class="left" colspan="${sales ? 4 : 2}">No hubo ${sales ? 'cobros' : 'abonos'} en este turno.</td></tr>`}
        </tbody>
      </table>
      <div class="columns">
        <table class="compact">
          <tbody>
            ${amountRows([
              ...(detailed
                ? [
                    ['Ventas (sin propina)', summary.sales_total],
                    ...(summary.credit_sales?.total ? [['Ventas a crédito (en Cartera)', summary.credit_sales.total] as [string, number]] : []),
                    ...(summary.other_issuers ?? []).map(issuer => [`Vendió ${issuer.name} (otro emisor)`, issuer.total] as [string, number]),
                    ['Propinas', summary.tips_total],
                    ['Abonos a cuentas abiertas', summary.order_abonos],
                  ] as [string, number | null][]
                : []),
              ...(recurringTotal > 0 ? [['Abonos de cuotas', recurringTotal] as [string, number]] : []),
              ['TOTAL RECIBIDO', summary.total_collected, true],
            ])}
          </tbody>
        </table>
        <table class="compact">
          <tbody>
            ${amountRows([
              ...(session.opening_amount > 0 ? [['+ Base', session.opening_amount] as [string, number]] : []),
              ...(sales ? [[`+ Cobros ${drawer} (con propinas)`, summary.cash_sales] as [string, number]] : []),
              ...(summary.cash_recurring > 0 || !sales
                ? [[`+ Abonos de cuotas ${drawer}`, summary.cash_recurring] as [string, number]]
                : []),
              [`− Gastos pagados ${drawer}`, summary.cash_expenses],
              ...(withdrawn > 0 ? [['− Retiros de caja', withdrawn] as [string, number]] : []),
              ['EFECTIVO A ENTREGAR', session.expected_cash, true],
              ...(session.counted_cash !== null ? [['Efectivo contado', session.counted_cash] as [string, number]] : []),
            ])}
            ${session.difference !== null ? `<tr class="grand-total"><td class="left">DIFERENCIA</td><td class="right">${differenceText(session.difference)}</td></tr>` : ''}
          </tbody>
        </table>
      </div>
    </div>
    ${withdrawals.length ? `
    <div class="box">
      <div class="label">RETIROS DE CAJA</div>
      ${withdrawalsTable(withdrawals, withdrawn)}
    </div>` : ''}
    ${detailed ? `
    <div class="box">
      <div class="label">PRODUCTOS VENDIDOS</div>
      ${products.length
        ? `<div class="columns">${productsTable(products.slice(0, half))}${products.length > 1 ? productsTable(products.slice(half)) : ''}</div>`
        : '<div>No se vendieron productos en este turno.</div>'}
      ${summary.products_others ? `<div>Otros ${summary.products_others.count} productos: ${quantity(summary.products_others.quantity)} unidades.</div>` : ''}
    </div>` : ''}
    <div class="box notes">
      <div class="label">OBSERVACIONES:</div>
      <div>${notes || '&nbsp;'}</div>
    </div>
    ${footer('ENTREGA (CAJERO)', 'RECIBE (ADMINISTRADOR)')}
  </section>`
}

/** What a work order prints from (workshopService's WorkOrder, without importing the service here). */
export interface PrintableWorkOrder {
  code: string
  status_label: string
  plate: string | null
  odometer: number | null
  fuel_level: string | null
  reported_problem: string
  condition_notes: string | null
  diagnosis: string | null
  notes: string | null
  received_items: { label: string; present: boolean }[]
  inspection: { label: string; result: 'ok' | 'check' | 'replace' | null; note?: string | null }[]
  promised_at: string | null
  delivered_at: string | null
  created_at: string | null
  created_by: string | null
  mechanic: { name: string } | null
  vehicle_data: { description: string; color: string | null; vin: string | null; engine: string | null; fuel: string | null } | null
  customer_data: { name: string; document_type: string | null; document_number: string | null; phone: string | null; email: string | null } | null
  accounts: { items: { name: string; quantity: number; unit: string | null; total: number }[]; total: number; paid: number }[]
  total: number
  paid: number
}

const INSPECTION_RESULT: Record<string, string> = { ok: 'Bien', check: 'Revisar', replace: 'Cambiar' }

/**
 * The work order (Taller): at the reception the customer signs what came in
 * and what was reported; at the delivery it also carries what was checked
 * and the parts and labour with their total.
 */
export const workOrderHtml = (business: DocumentBusiness, order: PrintableWorkOrder): string => {
  const customer = order.customer_data
  const vehicle = order.vehicle_data
  const lines = order.accounts.flatMap(account => account.items)
  const checked = order.inspection.filter(point => point.result)
  const balance = Math.max(0, order.total - order.paid)
  const km = order.odometer === null ? null : `${order.odometer.toLocaleString('es-CO')} km`
  return `
  <section class="document">
    ${header(business, 'ORDEN DE TRABAJO', order.code)}
    <div class="box party">
      <div class="party-grid">
        <div>
          ${partyRows([
            ['CLIENTE', customer?.name],
            customer?.document_number ? documentRow(customer.document_type, customer.document_number, 'CC') : ['DOCUMENTO', null],
            ['TELÉFONO', customer?.phone],
            ['CORREO', customer?.email],
            ['RECIBIDO', order.created_at ? `${formatFullDateTime(order.created_at)}${order.created_by ? ` · ${order.created_by}` : ''}` : null],
            ['ENTREGA PROMETIDA', order.promised_at ? formatFullDateTime(order.promised_at) : null],
            ['ENTREGADO', order.delivered_at ? formatFullDateTime(order.delivered_at) : null],
          ])}
        </div>
        <div>
          ${partyRows([
            ['PLACA', order.plate],
            ['VEHÍCULO', vehicle?.description],
            ['COLOR', vehicle?.color],
            ['KILOMETRAJE', km],
            ['COMBUSTIBLE', order.fuel_level],
            ['VIN', vehicle?.vin],
            ['MOTOR', vehicle?.engine],
            ['MECÁNICO', order.mechanic?.name],
            ['ESTADO', order.status_label],
          ])}
        </div>
      </div>
    </div>
    <div class="box">
      <div class="label">LO QUE REPORTA EL CLIENTE:</div>
      <div>${escape(order.reported_problem)}</div>
      ${order.condition_notes ? `<div class="label subhead">ESTADO EN QUE LLEGA:</div><div>${escape(order.condition_notes)}</div>` : ''}
      ${order.diagnosis ? `<div class="label subhead">DIAGNÓSTICO:</div><div>${escape(order.diagnosis)}</div>` : ''}
    </div>
    ${order.received_items.length ? `
    <div class="box">
      <div class="label">INVENTARIO DE RECEPCIÓN:</div>
      <div class="columns">
        ${[0, 1].map(column => `
        <table class="compact"><tbody>
          ${order.received_items.filter((_, index) => index % 2 === column).map(item =>
            `<tr><td class="left">${escape(item.label)}</td><td class="right">${item.present ? 'Sí' : 'No'}</td></tr>`).join('')}
        </tbody></table>`).join('')}
      </div>
    </div>` : ''}
    ${checked.length ? `
    <div class="box">
      <table class="compact">
        <thead><tr><th class="left">REVISIÓN</th><th class="left">RESULTADO</th><th class="left">NOTA</th></tr></thead>
        <tbody>
          ${checked.map(point => `<tr><td class="left">${escape(point.label)}</td><td class="left">${escape(INSPECTION_RESULT[point.result ?? ''] ?? '')}</td><td class="left">${escape(point.note ?? '')}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>` : ''}
    ${lines.length ? `
    <div class="box items">
      <table>
        <thead><tr><th class="left">REPUESTOS Y MANO DE OBRA</th><th class="right">CANTIDAD</th><th class="right">VALOR</th></tr></thead>
        <tbody>
          ${lines.map(line => `<tr><td class="left">${escape(line.name)}</td><td class="right">${escape(lineQuantity(line.quantity, line.unit))}</td><td class="right">${money(line.total)}</td></tr>`).join('')}
        </tbody>
      </table>
      <div class="totals">
        <div class="grand-total"><span>TOTAL:</span> <span>${money(order.total)}</span></div>
        ${order.paid > 0 ? `<div><span>PAGADO:</span> <span>${money(order.paid)}</span></div><div><span>SALDO:</span> <span>${money(balance)}</span></div>` : ''}
      </div>
    </div>` : ''}
    ${notesBox([
      order.notes,
      'El cliente autoriza la revisión del vehículo y declara que el inventario anterior corresponde a lo que entrega.',
    ])}
    ${footer('FIRMA DEL CLIENTE', 'RECIBIDO POR EL TALLER')}
  </section>`
}

// Documento en blanco y negro: se imprime en cualquier impresora de oficina.
const STYLES = `
  @page { size: letter; margin: 0; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 12px; color: black; margin: 0; }
  .document { max-width: 190mm; margin: 0 auto; }
  .box { border: 1.5px solid black; border-radius: 10px; padding: 10px 14px; margin-bottom: 8px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
  .logo { flex: none; align-self: center; max-width: 160px; max-height: 64px; }
  .business { flex: 1; text-align: center; line-height: 1.5; }
  .business-name { font-size: 20px; font-weight: bold; margin-bottom: 4px; }
  .doc-number { min-width: 190px; text-align: center; margin: 0; }
  .doc-kind { font-weight: bold; font-size: 14px; margin-bottom: 6px; }
  .number { font-size: 20px; font-weight: bold; }
  .label { font-weight: bold; }
  .party-grid { display: grid; grid-template-columns: 3fr 2fr; gap: 12px; }
  .party-row { margin: 3px 0; }
  table { width: 100%; border-collapse: collapse; }
  th { border-bottom: 1.5px solid black; padding: 4px; font-size: 12px; }
  td { padding: 4px; vertical-align: top; }
  .left { text-align: left; } .right { text-align: right; } .center { text-align: center; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  .items { display: flex; flex-direction: column; }
  .totals { align-self: flex-end; min-width: 240px; margin-top: 12px; }
  .totals div { display: flex; justify-content: space-between; gap: 16px; margin: 2px 0; }
  .grand-total { font-weight: bold; font-size: 14px; }
  .son { margin: 4px 6px 8px; }
  .subhead { margin-top: 6px; }
  .columns { display: grid; grid-template-columns: 1fr 1fr; gap: 0 24px; align-items: start; margin-top: 8px; }
  .compact td { padding: 3px 4px; }
  .notes { min-height: 22mm; }
  .resolution { margin-top: 4px; font-size: 11px; }
  .resolution span { display: inline-block; }
  .signatures { display: flex; justify-content: space-between; gap: 40px; margin-top: 36px; }
  .signature { flex: 1; border-top: 1px solid black; padding-top: 4px; text-align: center; font-weight: bold; }
  .printed-by { margin-top: 12px; text-align: center; font-size: 9px; color: dimgray; }
  .page-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 6px 14px; }
  .page-head .business-name, .page-head .number { font-size: 14px; margin: 0; }
  .page-foot { margin-top: 6px; text-align: right; font-size: 10px; }
  @media screen {
    body { background: whitesmoke; }
    .toolbar { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 10px 16px; background: white; border-bottom: 1px solid silver; font-size: 13px; }
    .toolbar button { font: inherit; padding: 6px 12px; border: 1px solid black; border-radius: 6px; background: white; color: black; cursor: pointer; }
    .toolbar button[aria-pressed="true"] { background: black; color: white; }
    .toolbar button:disabled { border-color: silver; color: gray; cursor: not-allowed; }
    .paper-choice { display: inline-flex; gap: 4px; }
    .paper-note { flex: 1 1 240px; color: dimgray; }
    .print-button { font-weight: bold; }
    .sheets { display: flex; flex-direction: column; gap: 16px; padding: 16px; }
    .sheet { margin: 0 auto; background: white; box-shadow: 0 1px 4px silver; }
    body[data-paper="letter"] .sheet { width: 215.9mm; min-height: 279.4mm; padding: 12mm; }
    body[data-paper="half"] .sheet { width: 139.7mm; min-height: 215.9mm; padding: 8mm; }
  }
  @media print {
    .toolbar { display: none; }
    /* A sheet that flows onto a second page (a long cash close) keeps its margin there too. */
    .sheet { break-after: page; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
    .sheet:last-child { break-after: auto; }
  }
  body[data-paper="half"] { font-size: 10px; }
  body[data-paper="half"] .box { padding: 6px 10px; margin-bottom: 6px; border-radius: 8px; }
  body[data-paper="half"] .header { gap: 8px; }
  body[data-paper="half"] .logo { max-width: 100px; max-height: 44px; }
  body[data-paper="half"] .party-grid { grid-template-columns: 1fr 1fr; gap: 8px; }
  body[data-paper="half"] .business-name, body[data-paper="half"] .number { font-size: 15px; }
  body[data-paper="half"] .doc-number { min-width: 110px; }
  body[data-paper="half"] .doc-kind { font-size: 11px; margin-bottom: 3px; }
  body[data-paper="half"] .resolution { font-size: 9px; }
  body[data-paper="half"] th { font-size: 10px; padding: 3px; }
  body[data-paper="half"] td { padding: 3px; }
  body[data-paper="half"] .totals { min-width: 170px; margin-top: 6px; }
  body[data-paper="half"] .grand-total { font-size: 12px; }
  body[data-paper="half"] .notes { min-height: 12mm; }
  body[data-paper="half"] .signatures { margin-top: 24px; gap: 24px; }
  body[data-paper="half"] .printed-by { margin-top: 8px; }
`

/**
 * Un documento por imprimir: en hoja (su ventana, con carta o media carta) o
 * en tirilla, según lo que eligió este equipo en "Impresora de este equipo".
 */
export interface DocumentPrint {
  fill: (title: string, sections: string) => void
  close: () => void
}

/**
 * Se abre en el mismo clic (los navegadores bloquean las ventanas que se
 * abren después de esperar al servidor) y se llena cuando llegan los datos.
 * Null cuando el navegador bloqueó la ventana.
 */
export const openDocumentWindow = (): DocumentPrint | null => {
  const settings = loadTicketPrinter()
  if (settings.documents === 'ticket') {
    const job = startTicketPrint({ onBlocked: () => {} })
    if (!job) return null
    return {
      fill: (title, sections) => job.fill({
        title,
        text: documentsTicketText(sections, ticketColumns(settings)),
        logoUrl: new DOMParser().parseFromString(sections, 'text/html').querySelector<HTMLImageElement>('img.logo')?.getAttribute('src'),
      }),
      close: job.cancel,
    }
  }
  if (isAndroid()) return sheetOverlay()
  const win = window.open('', '_blank', 'width=900,height=1000')
  if (!win) return null
  win.document.write(GENERATING)
  return { fill: (title, sections) => fillSheetWindow(win, title, sections), close: () => win.close() }
}

const GENERATING = '<html><body style="font-family:sans-serif;padding:16px">Generando…</body></html>'

/**
 * Android: the sheets over the app, in a full-screen frame with a "Cerrar"
 * button. A new window there is a tab that shows the document with an X and
 * never prints; the frame's print() opens the dialog over the app.
 */
const sheetOverlay = (): DocumentPrint => {
  const frame = document.createElement('iframe')
  frame.title = 'Documento para imprimir'
  frame.setAttribute('data-document-print', '')
  frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;background:white;z-index:3000'
  document.body.append(frame)
  const win = frame.contentWindow!
  win.document.open()
  win.document.write(GENERATING)
  win.document.close()
  const close = () => {
    frame.remove()
    document.removeEventListener('keydown', onKey)
  }
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close()
  }
  document.addEventListener('keydown', onKey)
  return { fill: (title, sections) => fillSheetWindow(win, title, sections, close), close }
}

/** Fills what `openDocumentWindow` opened: the sheets with their toolbar, or the ticket that prints. */
export const fillDocumentWindow = (print: DocumentPrint, title: string, sections: string): void =>
  print.fill(title, sections)

// ===== Hoja: carta o media carta, en páginas =====

type Paper = 'letter' | 'half'

/** Millimetres; the margin is the same on the four sides. */
const PAPERS: Record<Paper, { label: string; size: string; width: number; height: number; margin: number }> = {
  letter: { label: 'Carta', size: 'letter', width: 215.9, height: 279.4, margin: 12 },
  half: { label: 'Media carta', size: '5.5in 8.5in', width: 139.7, height: 215.9, margin: 8 },
}
type PaperSize = (typeof PAPERS)[Paper]

const PAPER_KEY = 'pos.paper'
const PX_PER_MM = 96 / 25.4
// Kept free at the foot of every page: what the window measured and what the
// printer lays out may differ by a few pixels of rounding.
const SAFETY_MM = 4

interface LaidOut { kind: string; number: string; lines: number; pages: number }

const outerHeight = (el: Element): number => {
  const style = el.ownerDocument.defaultView!.getComputedStyle(el)
  return el.getBoundingClientRect().height + parseFloat(style.marginTop) + parseFloat(style.marginBottom)
}

/**
 * Puts one document on sheets of the paper, measuring it where it was drawn
 * (same width and fonts the printer uses). When it does not fit one page,
 * the rows of its items table are split: the first page keeps the whole
 * header, the next ones repeat the document number and the header row, the
 * totals, words, notes and signatures close the last one, and every page
 * says "Página n de m". A row is never cut. A document without an items
 * table (the cash close) stays one flowing sheet.
 */
const layOut = (section: HTMLElement, paper: PaperSize): LaidOut => {
  const doc = section.ownerDocument
  const kind = section.querySelector('.doc-kind')?.textContent ?? ''
  const number = section.querySelector('.doc-number .number')?.textContent ?? ''
  const items = section.querySelector<HTMLElement>(':scope > .items')
  const table = items?.querySelector('table')
  const rows = table?.tBodies[0] ? [...table.tBodies[0].rows] : []
  const sheet = doc.createElement('div')
  sheet.className = 'sheet'
  section.replaceWith(sheet)
  sheet.append(section)

  const available = (paper.height - 2 * paper.margin - SAFETY_MM) * PX_PER_MM
  const height = outerHeight(section)
  const laid: LaidOut = { kind, number, lines: rows.length, pages: Math.max(1, Math.ceil(height / available)) }
  if (height <= available || !items || !table?.tHead || !rows.length) return laid

  const children = [...section.children]
  const head = children.slice(0, children.indexOf(items))
  const tail = children.slice(children.indexOf(items) + 1)
  const totals = items.querySelector<HTMLElement>(':scope > .totals')
  const business = section.querySelector('.business-name')?.textContent ?? ''
  const pageHead = () => {
    const el = doc.createElement('div')
    el.className = 'box page-head'
    el.innerHTML = `<span class="business-name">${escape(business)}</span>` +
      `<span><span class="doc-kind">${escape(kind)}</span> <span class="label">No.</span> <span class="number">${escape(number)}</span></span>`
    return el
  }
  const pageFoot = (page: number, pages: number) => {
    const el = doc.createElement('div')
    el.className = 'page-foot'
    el.textContent = `${kind} No. ${number} · Página ${page} de ${pages}`
    return el
  }

  const samples = [pageHead(), pageFoot(1, 1)]
  section.append(...samples)
  const [headHeight = 0, footHeight = 0] = samples.map(outerHeight)
  samples.forEach(sample => sample.remove())
  const sum = (elements: Element[]) => elements.reduce((total, el) => total + outerHeight(el), 0)
  const rowHeights = rows.map(row => row.getBoundingClientRect().height)
  const totalsHeight = totals ? outerHeight(totals) : 0
  // The items box around the rows of a page: its border, padding and header row.
  const box = outerHeight(items) - table.getBoundingClientRect().height - totalsHeight + table.tHead.getBoundingClientRect().height
  const roomOf = (page: number) => available - footHeight - box - (page === 0 ? sum(head) : headHeight)
  const closing = totalsHeight + sum(tail)

  const ranges: [number, number][] = []
  for (let from = 0; from < rows.length;) {
    const room = roomOf(ranges.length)
    let to = from
    let used = 0
    while (to < rows.length && used + rowHeights[to]! <= room) used += rowHeights[to++]!
    if (to === from) to++
    // The totals close the last page: when they do not fit after its rows, its last row moves on with them.
    if (to === rows.length && used + closing > room && to - from > 1) to--
    ranges.push([from, to])
    from = to
  }
  const [lastFrom, lastTo] = ranges[ranges.length - 1]!
  if (rowHeights.slice(lastFrom, lastTo).reduce((a, b) => a + b, 0) + closing > roomOf(ranges.length - 1)) {
    ranges.push([rows.length, rows.length])
  }

  const sheets = ranges.map(([from, to], index) => {
    const last = index === ranges.length - 1
    const part = doc.createElement('section')
    part.className = 'document'
    part.append(...(index === 0 ? head : [pageHead()]))
    const pageBox = items.cloneNode(false) as HTMLElement
    const pageTable = table.cloneNode(false) as HTMLTableElement
    const body = doc.createElement('tbody')
    body.append(...rows.slice(from, to))
    pageTable.append(table.tHead!.cloneNode(true), body)
    pageBox.append(pageTable, ...(last && totals ? [totals] : []))
    part.append(pageBox, ...(last ? tail : []), pageFoot(index + 1, ranges.length))
    const page = doc.createElement('div')
    page.className = 'sheet'
    page.append(part)
    return page
  })
  sheet.replaceWith(...sheets)
  return { ...laid, pages: sheets.length }
}

const render = (doc: Document, sections: string, paper: Paper): LaidOut[] => {
  const size = PAPERS[paper]
  doc.body.dataset.paper = paper
  // Without a page margin the browser has nowhere to draw its own header and
  // footer (date, title, URL) even when its print dialog has them on: the
  // paper's margin is kept inside every sheet instead.
  doc.getElementById('page-size')!.textContent =
    `@page { size: ${size.size}; margin: 0; } @media print { .sheet { padding: ${size.margin}mm; } }`
  const container = doc.querySelector<HTMLElement>('.sheets')!
  container.innerHTML = sections
  return [...container.querySelectorAll<HTMLElement>(':scope > .document')].map(section => layOut(section, size))
}

const halfLetterNote = (laid: LaidOut): string => {
  const name = `${/^(FACTURA|CUENTA)/.test(laid.kind) ? 'la' : 'el'} ${laid.kind.toLowerCase()} ${laid.number}`
  const why = laid.lines ? `tiene ${laid.lines} ${laid.lines === 1 ? 'línea' : 'líneas'}` : 'es más largo que media hoja'
  return `No cabe en media carta: ${name} ${why}. Se imprime en carta.`
}

const IMAGE_TIMEOUT_MS = 5000

/**
 * Resolves when the window's images (the logo, from the API host) have
 * loaded or failed, a few seconds at most; true when there were any.
 */
const imagesSettled = (win: Window): Promise<boolean> => {
  const sources = [...new Set([...win.document.images].map(image => image.src))]
  return Promise.all(sources.map(src => new Promise<void>(resolve => {
    // An element of its own: every paper change replaces the window's ones.
    const image = win.document.createElement('img')
    const done = () => resolve()
    image.onload = done
    image.onerror = done
    win.setTimeout(done, IMAGE_TIMEOUT_MS)
    image.src = src
  }))).then(() => sources.length > 0)
}

const preferredPaper = (): Paper => {
  try {
    return localStorage.getItem(PAPER_KEY) === 'half' ? 'half' : 'letter'
  } catch {
    return 'letter'
  }
}

/**
 * Shows the documents as sheets of the paper chosen in the window's toolbar
 * and prints only when asked ("Imprimir o guardar en PDF"), so the size is
 * chosen before printing or saving. Media carta is offered when every
 * document fits one half page; otherwise it is letter and the toolbar says
 * why. The last choice is remembered in this browser.
 */
const fillSheetWindow = (win: Window, title: string, sections: string, onClose?: () => void): void => {
  const doc = win.document
  doc.open()
  doc.write(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escape(title)}</title>` +
      `<style>${STYLES}</style><style id="page-size"></style></head><body>` +
      '<div class="toolbar"><span class="label">Tamaño de hoja:</span>' +
      '<span class="paper-choice" role="group" aria-label="Tamaño de hoja">' +
      (Object.keys(PAPERS) as Paper[]).map(paper => `<button type="button" data-paper="${paper}" aria-pressed="false">${PAPERS[paper].label}</button>`).join('') +
      '</span><span class="paper-note" role="status"></span>' +
      '<button type="button" class="print-button">Imprimir o guardar en PDF</button>' +
      (onClose ? '<button type="button" class="close-button">Cerrar</button>' : '') + '</div>' +
      '<main class="sheets"></main></body></html>',
  )
  doc.close()

  const buttons = [...doc.querySelectorAll<HTMLButtonElement>('button[data-paper]')]
  let paper = preferredPaper()
  const choose = (next: Paper) => {
    paper = next
    render(doc, sections, paper)
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.paper === paper)))
  }
  const layOutAll = () => {
    const tooLong = render(doc, sections, 'half').find(laid => laid.pages > 1)
    buttons.find(button => button.dataset.paper === 'half')!.disabled = !!tooLong
    doc.querySelector('.paper-note')!.textContent = tooLong ? halfLetterNote(tooLong) : ''
    choose(!tooLong && paper === 'half' ? 'half' : 'letter')
  }
  buttons.forEach(button => button.addEventListener('click', () => {
    const next = button.dataset.paper as Paper
    choose(next)
    try {
      localStorage.setItem(PAPER_KEY, next)
    } catch {
      // Without storage (private mode) the choice lasts this window.
    }
  }))
  layOutAll()
  // The sheets were measured before the logo arrived: they are measured
  // again with it, and printing waits so it never comes out blank.
  const images = imagesSettled(win).then(any => {
    if (any) layOutAll()
  })
  const stamp = () => doc.querySelectorAll('.printed-at').forEach(el => {
    el.textContent = printedAtText()
  })
  win.addEventListener('beforeprint', stamp)
  doc.querySelector('.print-button')!.addEventListener('click', () => images.then(() => {
    stamp()
    win.print()
  }))
  doc.querySelector('.close-button')?.addEventListener('click', () => onClose?.())
  win.addEventListener('keydown', event => {
    if (event.key === 'Escape') onClose?.()
  })
  win.focus()
}
