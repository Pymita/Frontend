<template>
  <v-container fluid>
    <div class="d-flex flex-wrap justify-space-between align-center ga-3 mb-4">
      <div>
        <h1 class="text-h4">Cobros</h1>
        <p class="text-body-1 text-medium-emphasis">La mensualidad de cada empresa: quién debe, su cuenta de cobro y su pago</p>
      </div>
      <div class="d-flex flex-wrap ga-2">
        <v-btn variant="outlined" prepend-icon="mdi-card-account-details-outline" :disabled="!data" @click="openIssuer">
          Datos de Servify
        </v-btn>
        <v-btn
          v-if="data?.issuer.configured"
          color="primary"
          prepend-icon="mdi-file-document-multiple"
          :disabled="!data.summary.to_bill_count"
          @click="confirmAll = true"
        >
          Generar todas ({{ data.summary.to_bill_count }})
        </v-btn>
      </div>
    </div>

    <v-alert v-if="loadError" type="error" variant="tonal" class="mb-4">
      {{ loadError }}
      <template #append><v-btn variant="text" @click="load">Reintentar</v-btn></template>
    </v-alert>

    <v-alert v-if="data && !data.issuer.configured" type="info" variant="tonal" class="mb-4" title="Primero completa los datos de Servify">
      Son el nombre, el NIT o la cédula, el logo y las cuentas que salen en cada cuenta de cobro. Se llenan una sola vez y todas
      las empresas quedan listas para cobrarles con el precio y la fecha que ya tienen.
      <div class="mt-3">
        <v-btn color="primary" variant="flat" @click="openIssuer">Completar datos</v-btn>
      </div>
    </v-alert>

    <v-row dense class="mb-2">
      <v-col v-for="stat in stats" :key="stat.title" cols="6" md="3">
        <v-card class="pa-4 text-center h-100" role="group" :aria-label="stat.title">
          <div class="text-caption text-medium-emphasis">{{ stat.title }}</div>
          <div class="text-h5 font-weight-bold tabular-nums" :class="stat.color">{{ money(stat.amount) }}</div>
          <div class="text-caption text-medium-emphasis">{{ stat.detail }}</div>
        </v-card>
      </v-col>
    </v-row>

    <v-card>
      <div class="d-flex flex-wrap align-center ga-3 px-4 pt-4">
        <DateField v-model="month" label="Mes" month density="compact" variant="outlined" hide-details min-width="200" max-width="220" />
        <v-chip-group v-model="view" mandatory column selected-class="text-primary" role="radiogroup" aria-label="Qué cobros ver" class="flex-grow-1">
          <v-chip
            v-for="option in views"
            :key="option.value"
            :value="option.value"
            filter
            variant="outlined"
            size="small"
            role="radio"
            :aria-checked="view === option.value"
          >
            {{ option.title }}<span class="ml-1 font-weight-bold tabular-nums">{{ option.count }}</span>
          </v-chip>
        </v-chip-group>
        <v-text-field
          v-model="search"
          label="Buscar por empresa o documento"
          prepend-inner-icon="mdi-magnify"
          density="compact"
          variant="outlined"
          hide-details
          clearable
          min-width="220"
          max-width="320"
        />
      </div>

      <v-data-table
        :headers="headers"
        :items="visibleRows"
        item-value="company_id"
        :loading="loading"
        no-data-text="Ninguna empresa con este filtro."
        mobile-breakpoint="md"
        :items-per-page="25"
      >
        <template #item.name="{ item }">
          <div class="py-1">
            <strong>{{ item.name }}</strong>
            <div class="text-caption text-medium-emphasis">
              <template v-if="item.billing_data.document_number">
                <template v-if="item.billing_data.name !== item.name">{{ item.billing_data.name }} · </template>
                {{ printedDocument(item.billing_data.document_type, item.billing_data.document_number) }}
              </template>
              <template v-else>Sin NIT ni cédula</template>
            </div>
          </div>
        </template>
        <template #item.monthly_price="{ item }">
          <span class="tabular-nums">{{ item.monthly_price ? money(item.monthly_price) : '—' }}</span>
        </template>
        <template #item.paid_until="{ item }">{{ item.paid_until ? formatDay(item.paid_until) : '—' }}</template>
        <template #item.state="{ item }">
          <v-chip size="small" variant="tonal" :color="stateOf(item).color">{{ stateOf(item).title }}</v-chip>
          <div v-if="stateOf(item).detail" class="text-caption text-medium-emphasis">{{ stateOf(item).detail }}</div>
        </template>
        <template #item.balance="{ item }">
          <span class="tabular-nums" :class="{ 'font-weight-bold': item.balance }">{{ item.balance ? money(item.balance) : '—' }}</span>
          <div v-if="item.overdue_balance" class="text-caption text-error tabular-nums">Vencido {{ money(item.overdue_balance) }}</div>
        </template>
        <template #item.actions="{ item }">
          <div class="d-flex flex-wrap align-center ga-1">
            <v-btn
              v-if="item.state === 'to_bill' && data?.issuer.configured"
              size="small"
              variant="tonal"
              color="primary"
              :loading="generating === item.company_id"
              :aria-label="`Generar la cuenta de cobro de ${item.name}`"
              @click="generate([item.company_id], item.company_id)"
            >
              Generar
            </v-btn>
            <v-btn
              v-if="item.state === 'no_document' && data?.issuer.configured"
              size="small"
              variant="tonal"
              color="warning"
              :aria-label="`Poner NIT de ${item.name}`"
              @click="openBillingData(item)"
            >
              Poner NIT
            </v-btn>
            <v-btn
              v-if="item.subscription_status"
              size="small"
              variant="text"
              color="primary"
              :aria-label="`Registrar pago de ${item.name}`"
              @click="paymentTarget = item"
            >
              Registrar pago
            </v-btn>
            <v-btn
              v-if="item.invoice"
              icon="mdi-printer-outline"
              size="small"
              variant="text"
              :aria-label="`Imprimir ${item.invoice.number} de ${item.name}`"
              @click="print(item.invoice.id)"
            />
            <v-btn
              v-if="data?.issuer.configured && item.subscription_status && item.state !== 'no_document'"
              icon="mdi-pencil-outline"
              size="small"
              variant="text"
              :aria-label="`Datos de cobro de ${item.name}`"
              @click="openBillingData(item)"
            />
          </div>
        </template>
      </v-data-table>
    </v-card>
    <p v-if="data?.issuer.configured" class="text-caption text-medium-emphasis mt-2">
      Las cuentas de cobro anteriores, los recibos de caja y las anulaciones están en
      <router-link to="/plataforma/cartera">Cartera</router-link>.
    </p>

    <!-- Datos de Servify: Configuración's own form -->
    <v-dialog v-model="issuerDialog" max-width="860" scrollable persistent>
      <v-card>
        <v-card-title>Datos de Servify</v-card-title>
        <v-card-text>
          <p class="text-body-2 text-medium-emphasis mb-4">
            Salen en el encabezado de cada cuenta de cobro y recibo de caja.
            Los campos con <span class="text-error font-weight-bold">*</span> son obligatorios.
          </p>
          <BusinessDataForm
            ref="issuerFormRef"
            v-model="issuerForm"
            notes-label="Cuentas para pagar y observaciones"
            :upload-logo="file => platformService.uploadIssuerLogo(file)"
          >
            <v-col cols="12" sm="6">
              <v-text-field
                v-model.number="nextNumber"
                label="Próxima cuenta de cobro"
                type="number"
                min="1"
                prefix="CC-"
                hint="Si ya venías numerando por fuera, escribe el número que sigue"
                persistent-hint
              />
            </v-col>
          </BusinessDataForm>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="issuerDialog = false">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :loading="saving" @click="saveIssuer">Guardar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Who the cuenta de cobro goes to -->
    <v-dialog :model-value="!!billingTarget" max-width="520" @update:model-value="billingTarget = null">
      <v-card v-if="billingTarget">
        <v-card-title class="text-wrap">Datos de cobro de {{ billingTarget.name }}</v-card-title>
        <v-card-text>
          <p class="text-body-2 text-medium-emphasis mb-3">A nombre de quién sale la cuenta de cobro. No cambia nada dentro de la empresa.</p>
          <v-form ref="billingFormRef" @submit.prevent="saveBillingData">
            <v-text-field v-model="billingForm.name" label="Nombre o razón social" :rules="[(v: string) => !!v?.trim() || 'Escribe el nombre']" />
            <v-row dense>
              <v-col cols="4">
                <v-select v-model="billingForm.document_type" :items="['NIT', 'CC', 'CE']" label="Tipo" />
              </v-col>
              <v-col cols="8">
                <v-text-field
                  v-model="billingForm.document_number"
                  label="Número de documento"
                  :rules="[(v: string) => !!v?.trim() || 'Escribe el documento', documentRule(billingForm.document_type)]"
                  :hint="billingDigit ? `DV ${billingDigit} · lo calcula el sistema` : undefined"
                  persistent-hint
                />
              </v-col>
            </v-row>
            <v-text-field v-model="billingForm.email" label="Correo (opcional)" type="email" class="mt-2" />
            <v-text-field v-model="billingForm.phone" label="Teléfono (opcional)" />
          </v-form>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="billingTarget = null">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :loading="saving" @click="saveBillingData">Guardar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :model-value="!!paymentTarget" max-width="520" @update:model-value="paymentTarget = null">
      <v-card v-if="paymentTarget">
        <v-card-title class="text-wrap">Pago de {{ paymentTarget.name }}</v-card-title>
        <v-card-text>
          <SubscriptionPaymentForm
            :company-id="paymentTarget.company_id"
            :monthly-price="paymentTarget.monthly_price"
            :balance="paymentTarget.balance"
            :issues="!!data?.issuer.configured"
            :has-document="!!paymentTarget.billing_data.document_number"
            @saved="onPaid"
            @error="notify($event, 'error')"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="paymentTarget = null">Cerrar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="confirmAll" max-width="460">
      <v-card v-if="data">
        <v-card-title class="text-wrap">Generar las cuentas de cobro de {{ formatIsoMonth(data.month) }}</v-card-title>
        <v-card-text>
          Se generan {{ data.summary.to_bill_count }} por {{ money(data.summary.to_bill_total) }}, cada una con la mensualidad y la
          fecha de corte de su empresa.
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="confirmAll = false">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :loading="generating === 'all'" @click="generateAll">Generar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" :timeout="snackbar.color === 'error' ? 9000 : 5000">
      {{ snackbar.text }}
    </v-snackbar>
  </v-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import BusinessDataForm from '../components/BusinessDataForm.vue'
import DateField from '../components/DateField.vue'
import SubscriptionPaymentForm from '../components/SubscriptionPaymentForm.vue'
import { billingService, emptyBusiness, type BusinessForm } from '../services/billingService'
import platformService from '../services/platformService'
import type { PlatformCharge, PlatformCharges } from '../types/platform'
import { formatDay, formatIsoMonth, todayIso } from '../utils/dates'
import { errorMessage } from '../utils/errors'
import { money } from '../utils/money'
import { fillDocumentWindow, invoiceHtml, openDocumentWindow, printedDocument } from '../utils/printDocuments'
import { customerVerificationDigit, documentRule } from '../utils/validation'

const data = ref<PlatformCharges | null>(null)
const month = ref(todayIso().slice(0, 7))
const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const snackbar = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color: 'success' | 'error' = 'success') => {
  snackbar.value = { show: true, text, color }
}

const load = async () => {
  const asked = month.value
  if (!asked) return
  loading.value = true
  loadError.value = ''
  try {
    const charges = await platformService.charges(asked)
    // Another month was picked while this one loaded.
    if (month.value === asked) data.value = charges
  } catch (error) {
    loadError.value = errorMessage(error, 'No fue posible cargar los cobros. Inténtalo de nuevo.')
  } finally {
    loading.value = false
  }
}
onMounted(load)
watch(month, load)

const companies = (count: number) => `${count} ${count === 1 ? 'empresa' : 'empresas'}`
const stats = computed(() => {
  const summary = data.value?.summary
  return [
    { title: 'Por generar', amount: summary?.to_bill_total, detail: companies(summary?.to_bill_count ?? 0), color: '' },
    { title: 'Por cobrar', amount: summary?.balance, detail: 'Todo lo que deben hoy', color: '' },
    { title: 'Vencido', amount: summary?.overdue_balance, detail: companies(summary?.overdue_count ?? 0), color: summary?.overdue_balance ? 'text-error' : '' },
    { title: 'Recibido en el mes', amount: summary?.collected, detail: 'Lo mismo que en Ventas', color: 'text-success' },
  ]
})

// --- The list ---
const headers = [
  { title: 'Empresa', key: 'name' },
  { title: 'Mensualidad', key: 'monthly_price', align: 'end' as const },
  { title: 'Pagada hasta', key: 'paid_until', nowrap: true },
  { title: 'Cobro del mes', key: 'state', sortable: false },
  { title: 'Debe', key: 'balance', align: 'end' as const },
  { title: 'Acciones', key: 'actions', sortable: false, minWidth: '300' },
]

const stateOf = (row: PlatformCharge): { title: string; color: string; detail?: string } => {
  switch (row.state) {
    case 'billed': {
      const { number, due_date, balance } = row.invoice!
      if (balance <= 0) return { title: 'Pagada', color: 'success', detail: number }
      const overdue = !!due_date && due_date < todayIso()
      return { title: overdue ? 'Vencida' : 'Por pagar', color: overdue ? 'error' : 'info', detail: `${number} · ${overdue ? 'venció' : 'vence'} ${formatDay(due_date)}` }
    }
    case 'to_bill': return { title: 'Por generar', color: 'warning' }
    case 'paid_ahead': return row.subscription_status === 'trial'
      ? { title: 'En prueba', color: 'info' }
      : { title: 'Al día', color: 'success', detail: 'Este mes ya está pagado' }
    case 'no_document': return { title: 'Falta el NIT', color: 'error' }
    case 'no_price': return { title: 'Sin precio', color: 'secondary', detail: 'Ponlo en Empresas › Suscripción' }
    case 'no_subscription': return { title: 'Sin suscripción', color: 'secondary', detail: 'Créala en Empresas' }
    case 'inactive': return { title: 'Inactiva', color: 'secondary' }
  }
}

type View = 'all' | 'to_bill' | 'owing' | 'missing'
const VIEWS: { value: View; title: string; matches: (row: PlatformCharge) => boolean }[] = [
  { value: 'all', title: 'Todas', matches: () => true },
  { value: 'to_bill', title: 'Por generar', matches: row => row.state === 'to_bill' },
  { value: 'owing', title: 'Deben', matches: row => row.balance > 0 },
  { value: 'missing', title: 'Faltan datos', matches: row => ['no_document', 'no_price', 'no_subscription'].includes(row.state) },
]
const view = ref<View>('all')
const search = ref<string | null>('')
const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const searchedRows = computed(() => {
  const term = fold((search.value ?? '').trim())
  const rows = data.value?.rows ?? []
  return term
    ? rows.filter(row => [row.name, row.billing_data.name, row.billing_data.document_number].some(value => value && fold(value).includes(term)))
    : rows
})
const views = computed(() => VIEWS.map(option => ({ ...option, count: searchedRows.value.filter(option.matches).length })))
const visibleRows = computed(() => searchedRows.value.filter(VIEWS.find(option => option.value === view.value)!.matches))

// --- Generar ---
const generating = ref<number | 'all' | null>(null)
const confirmAll = ref(false)
const generate = async (companyIds: number[], key: number | 'all') => {
  if (generating.value !== null || !data.value) return
  generating.value = key
  try {
    notify(await platformService.generateCharges(data.value.month, companyIds))
    confirmAll.value = false
    await load()
  } catch (error) {
    notify(errorMessage(error, 'No fue posible generar la cuenta de cobro. Inténtalo de nuevo.'), 'error')
  } finally {
    generating.value = null
  }
}
const generateAll = () =>
  generate((data.value?.rows ?? []).filter(row => row.state === 'to_bill').map(row => row.company_id), 'all')

const print = async (invoiceId: number) => {
  const win = openDocumentWindow()
  if (!win) return notify('El navegador bloqueó la ventana de impresión: permite las ventanas emergentes para este sitio', 'error')
  try {
    const doc = await billingService.getInvoiceDocument(invoiceId)
    fillDocumentWindow(win, doc.invoice.document_number, invoiceHtml(doc.business, doc.invoice, doc.resolution, doc.pay_to))
  } catch (error) {
    win.close()
    notify(errorMessage(error, 'No se pudo generar el documento para imprimir'), 'error')
  }
}

// --- Pago ---
const paymentTarget = ref<PlatformCharge | null>(null)
const onPaid = async (message: string) => {
  notify(message)
  paymentTarget.value = null
  await load()
}

// --- Datos de Servify ---
const issuerDialog = ref(false)
const issuerFormRef = ref<InstanceType<typeof BusinessDataForm> | null>(null)
const issuerForm = ref<BusinessForm>(emptyBusiness())
const nextNumber = ref<number | null>(null)
const openIssuer = () => {
  if (!data.value) return
  const { configured: _configured, next_number, complete: _complete, verification_digit: _digit, ...saved } = data.value.issuer
  issuerForm.value = { ...emptyBusiness(), ...saved }
  nextNumber.value = next_number
  issuerDialog.value = true
}
const saveIssuer = async () => {
  if (!(await issuerFormRef.value!.validate()).valid) return
  saving.value = true
  try {
    notify(await platformService.saveIssuer({ ...issuerForm.value, next_number: nextNumber.value || null }))
    issuerDialog.value = false
    await load()
  } catch (error) {
    notify(errorMessage(error, 'No fue posible guardar los datos de Servify. Inténtalo de nuevo.'), 'error')
  } finally {
    saving.value = false
  }
}

// --- Datos de cobro de una empresa ---
const billingTarget = ref<PlatformCharge | null>(null)
const billingFormRef = ref<any>(null)
const billingForm = ref({ name: '', document_type: 'NIT', document_number: '', email: '', phone: '' })
const billingDigit = computed(() => customerVerificationDigit(billingForm.value.document_type, billingForm.value.document_number))
const openBillingData = (row: PlatformCharge) => {
  const { name, document_type, document_number, email, phone } = row.billing_data
  billingForm.value = { name, document_type, document_number: document_number ?? '', email: email ?? '', phone: phone ?? '' }
  billingTarget.value = row
}
const saveBillingData = async () => {
  if (!billingTarget.value || !(await billingFormRef.value.validate()).valid) return
  saving.value = true
  try {
    notify(await platformService.saveBillingData(billingTarget.value.company_id, {
      name: billingForm.value.name.trim(),
      document_type: billingForm.value.document_type,
      document_number: billingForm.value.document_number.trim(),
      email: billingForm.value.email?.trim() || null,
      phone: billingForm.value.phone?.trim() || null,
    }))
    billingTarget.value = null
    await load()
  } catch (error) {
    notify(errorMessage(error, 'No fue posible guardar los datos de cobro. Inténtalo de nuevo.'), 'error')
  } finally {
    saving.value = false
  }
}
</script>
