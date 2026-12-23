<template>
  <!-- One work order: the vehicle and its owner, the reception, the
       inspection and diagnosis, its status, and its account (Pedidos embedded). -->
  <v-container fluid>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" to="/taller" class="mb-2">Taller</v-btn>
    <v-progress-linear v-if="loading && !order" indeterminate color="primary" />
    <v-alert v-if="loadError" type="error" variant="tonal">{{ loadError }}</v-alert>

    <template v-if="order">
      <div class="d-flex align-center flex-wrap ga-3 mb-4">
        <h1 class="text-h5">{{ order.code }} · <span class="plate">{{ order.plate }}</span></h1>
        <v-chip :color="WORK_ORDER_STATUS_COLORS[order.status]" variant="flat" data-testid="work-order-status">{{ order.status_label }}</v-chip>
        <v-spacer />
        <v-btn variant="tonal" prepend-icon="mdi-printer" @click="print">Imprimir orden</v-btn>
        <v-menu v-if="!closed" location="bottom end">
          <template #activator="{ props: menuProps }">
            <!-- A plain button: LockableButton takes the click for itself and the menu would not open. -->
            <v-btn v-bind="menuProps" color="primary" variant="tonal" append-icon="mdi-chevron-down" :disabled="authStore.isReadOnly">Cambiar estado</v-btn>
          </template>
          <v-list density="compact" aria-label="Estados de la orden">
            <v-list-item
              v-for="status in OPEN_STATUSES"
              :key="status"
              :title="WORK_ORDER_STATUS_LABELS[status]"
              :active="status === order.status"
              color="primary"
              @click="setStatus(status)"
            />
            <v-divider />
            <v-list-item title="Cancelar orden" base-color="error" @click="setStatus('cancelled')" />
          </v-list>
        </v-menu>
        <LockableButton v-if="!closed" color="primary" prepend-icon="mdi-car-key" :loading="changingStatus" @click="askDeliver">
          Entregar
        </LockableButton>
      </div>

      <v-alert v-if="justReceived" type="success" variant="tonal" closable class="mb-4" @click:close="justReceived = false">
        Recibiste {{ order.plate }}: orden {{ order.code }}. Imprímela para que el cliente la firme.
      </v-alert>

      <v-row>
        <!-- Vehículo y cliente -->
        <v-col cols="12" md="4">
          <v-card class="mb-4">
            <v-card-title class="text-subtitle-1">Vehículo</v-card-title>
            <v-card-text>
              <div class="plate text-h6">{{ order.plate }}</div>
              <div>{{ [order.vehicle_data?.description, order.vehicle_data?.color].filter(Boolean).join(' · ') || 'Sin datos del vehículo' }}</div>
              <div class="mt-2"><span class="text-medium-emphasis">Kilometraje al entrar:</span> {{ kilometres(order.odometer) }}</div>
              <div><span class="text-medium-emphasis">Combustible:</span> {{ order.fuel_level ? FUEL_LABELS[order.fuel_level] : '—' }}</div>
              <VehicleAlerts v-if="!closed" :alerts="order.vehicle_data?.alerts ?? []" class="mt-2" />
              <v-btn variant="text" color="primary" size="small" class="mt-2 px-0" :to="`/taller/vehiculos/${order.vehicle_id}`" prepend-icon="mdi-history">
                Ver historial del vehículo
              </v-btn>
            </v-card-text>
          </v-card>
          <v-card class="mb-4">
            <v-card-title class="text-subtitle-1">Cliente</v-card-title>
            <v-card-text>
              <div class="font-weight-medium">{{ order.customer_data?.name ?? '—' }}</div>
              <div v-if="order.customer_data?.document_number">{{ order.customer_data.document_type }} {{ order.customer_data.document_number }}</div>
              <div v-if="order.customer_data?.phone">{{ order.customer_data.phone }}</div>
            </v-card-text>
          </v-card>
        </v-col>

        <!-- Recepción -->
        <v-col cols="12" md="8">
          <v-card class="mb-4">
            <v-card-title class="d-flex align-center text-subtitle-1">
              Recepción
              <v-spacer />
              <v-btn v-if="!closed" variant="text" size="small" prepend-icon="mdi-pencil" @click="openEdit">Editar</v-btn>
            </v-card-title>
            <v-card-text>
              <div class="text-medium-emphasis text-body-2">Lo que reporta el cliente</div>
              <p class="mb-3 preline">{{ order.reported_problem }}</p>
              <template v-if="order.condition_notes">
                <div class="text-medium-emphasis text-body-2">Estado en que llega</div>
                <p class="mb-3 preline">{{ order.condition_notes }}</p>
              </template>
              <div class="d-flex flex-wrap ga-4 text-body-2 mb-3">
                <span><span class="text-medium-emphasis">Recibido:</span> {{ formatDateTime(order.created_at) }}{{ order.created_by ? ` · ${order.created_by}` : '' }}</span>
                <span><span class="text-medium-emphasis">Mecánico:</span> {{ order.mechanic?.name ?? 'Sin asignar' }}</span>
                <span><span class="text-medium-emphasis">Entrega prometida:</span> {{ order.promised_at ? formatDay(order.promised_at) : '—' }}</span>
                <span v-if="order.delivered_at"><span class="text-medium-emphasis">Entregado:</span> {{ formatDateTime(order.delivered_at) }}</span>
              </div>
              <div v-if="order.received_items.length" class="d-flex flex-wrap ga-1" aria-label="Inventario de recepción">
                <v-chip
                  v-for="item in order.received_items"
                  :key="item.label"
                  size="small"
                  :color="item.present ? 'success' : undefined"
                  :variant="item.present ? 'tonal' : 'outlined'"
                  :prepend-icon="item.present ? 'mdi-check' : 'mdi-close'"
                >
                  {{ item.label }}<span class="d-sr-only">: {{ item.present ? 'sí' : 'no' }}</span>
                </v-chip>
              </div>
              <p v-if="order.notes" class="mt-3 mb-0 text-body-2"><span class="text-medium-emphasis">Observaciones:</span> {{ order.notes }}</p>
            </v-card-text>
          </v-card>

          <!-- Revisión y diagnóstico -->
          <v-card class="mb-4">
            <v-card-title class="text-subtitle-1">Revisión y diagnóstico</v-card-title>
            <v-card-text>
              <v-table density="compact" class="mb-3">
                <thead>
                  <tr><th>Punto</th><th>Resultado</th><th>Nota</th></tr>
                </thead>
                <tbody>
                  <tr v-for="point in inspection" :key="point.label">
                    <td>{{ point.label }}</td>
                    <td>
                      <v-btn-toggle
                        v-model="point.result"
                        density="compact"
                        variant="outlined"
                        divided
                        :disabled="closed"
                        :aria-label="`Resultado de ${point.label}`"
                      >
                        <v-btn v-for="result in RESULTS" :key="result" :value="result" :color="INSPECTION_COLORS[result]" size="small">
                          {{ INSPECTION_LABELS[result] }}
                        </v-btn>
                      </v-btn-toggle>
                    </td>
                    <td>
                      <v-text-field v-model="point.note" density="compact" hide-details class="note-field" :disabled="closed" :aria-label="`Nota de ${point.label}`" />
                    </td>
                  </tr>
                </tbody>
              </v-table>
              <v-textarea v-model="diagnosis" label="Diagnóstico" rows="2" auto-grow :disabled="closed" />
              <div v-if="!closed" class="d-flex justify-end">
                <LockableButton color="primary" variant="tonal" :loading="savingInspection" @click="saveInspection">Guardar revisión</LockableButton>
              </div>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>

      <!-- La cuenta: repuestos y mano de obra, cobrados como cualquier pedido -->
      <v-card class="mb-4">
        <v-card-title class="d-flex align-center flex-wrap ga-2 text-subtitle-1">
          Repuestos y mano de obra
          <v-spacer />
          <span class="text-body-2">
            Total {{ money(order.total) }} · pagado {{ money(order.paid) }}
            <template v-if="order.total > order.paid"> · saldo <strong>{{ money(order.total - order.paid) }}</strong></template>
          </span>
        </v-card-title>
        <v-card-text>
          <!-- Accounts already paid: what they carried. -->
          <v-table v-if="paidLines.length" density="compact" class="mb-4">
            <thead>
              <tr><th>Ya cobrado</th><th class="text-right">Cantidad</th><th class="text-right">Valor</th></tr>
            </thead>
            <tbody>
              <tr v-for="(line, index) in paidLines" :key="index">
                <td>{{ line.name }}</td>
                <td class="text-right">{{ lineQuantity(line.quantity, line.unit) }}</td>
                <td class="text-right">{{ money(line.total) }}</td>
              </tr>
            </tbody>
          </v-table>
          <Pedidos
            v-if="takesOrders"
            embedded
            :work-order-id="order.id"
            :work-order-customer-id="order.customer_data?.id ?? null"
            :work-order-closed="closed"
            @changed="reload"
          />
          <v-alert v-else type="info" variant="tonal" density="compact">
            Los repuestos y la mano de obra los agrega quien tiene acceso a Pedidos.
          </v-alert>
        </v-card-text>
      </v-card>
    </template>

    <!-- Editar recepción -->
    <v-dialog v-model="editOpen" max-width="720" persistent scrollable>
      <v-card>
        <v-card-title>Editar recepción de {{ order?.code }}</v-card-title>
        <v-card-text>
          <v-row dense>
            <v-col cols="12" sm="6">
              <v-text-field v-model.number="edit.odometer" label="Kilometraje" type="number" suffix="km" :error-messages="editErrors.odometer" @update:model-value="confirmOdometer = false" />
              <v-checkbox
                v-if="(editErrors.odometer ?? []).some(message => message.includes('menor')) || confirmOdometer"
                v-model="confirmOdometer"
                label="Confirmo el kilometraje (cambiaron el tablero)"
                density="compact"
                hide-details
              />
            </v-col>
            <v-col cols="12" sm="6">
              <v-select v-model="edit.fuel_level" :items="fuelItems" label="Combustible" clearable />
            </v-col>
          </v-row>
          <v-textarea v-model="edit.reported_problem" label="¿Qué reporta el cliente? *" rows="2" auto-grow :error-messages="editErrors.reported_problem" />
          <v-textarea v-model="edit.condition_notes" label="Estado en que llega" rows="2" auto-grow />
          <div class="text-subtitle-2 mb-1">Inventario de recepción</div>
          <div class="d-flex flex-wrap ga-2 mb-2">
            <v-checkbox v-for="item in edit.received_items" :key="item.label" v-model="item.present" :label="item.label" density="compact" hide-details />
          </div>
          <v-row dense>
            <v-col cols="12" sm="6">
              <v-select v-model="edit.mechanic_id" :items="mechanics" item-title="name" item-value="id" label="Mecánico" clearable />
            </v-col>
            <v-col cols="12" sm="6"><DateField v-model="editPromised" label="Entrega prometida" /></v-col>
          </v-row>
          <v-text-field v-model="edit.notes" label="Observaciones" />
          <v-alert v-if="editError" type="error" variant="tonal" density="compact">{{ editError }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="editOpen = false">Cancelar</v-btn>
          <LockableButton color="primary" variant="flat" :loading="savingEdit" @click="saveEdit">Guardar</LockableButton>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Entregar: says what is still owed. -->
    <v-dialog v-model="deliverOpen" max-width="480">
      <v-card>
        <v-card-title>Entregar {{ order?.plate }}</v-card-title>
        <v-card-text>
          <p v-if="order && order.total > order.paid">
            La cuenta tiene un saldo de <strong>{{ money(order.total - order.paid) }}</strong>. Cóbralo antes de entregar, o entrega y cóbralo después desde Pedidos.
          </p>
          <p v-else>La orden queda cerrada: no se le pueden cambiar la recepción ni la revisión.</p>
          <v-text-field
            v-model.number="nextOil"
            class="mt-4"
            label="Próximo cambio de aceite (opcional)"
            type="number"
            suffix="km"
            :error-messages="nextOilError"
            hint="Si le cambiaste el aceite, escribe a qué kilometraje le toca otra vez y te avisamos."
            persistent-hint
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="deliverOpen = false">Volver</v-btn>
          <LockableButton color="primary" variant="flat" :loading="changingStatus" @click="setStatus('delivered')">Entregar</LockableButton>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" :timeout="snackbar.color === 'error' ? 8000 : 3000">
      {{ snackbar.text }}
    </v-snackbar>
  </v-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import DateField from '@/components/DateField.vue'
import LockableButton from '@/components/LockableButton.vue'
import VehicleAlerts from '@/components/VehicleAlerts.vue'
import Pedidos from '@/pages/Pedidos.vue'
import { billingService } from '@/services/billingService'
import {
  FUEL_LABELS,
  FUEL_LEVELS,
  INSPECTION_COLORS,
  INSPECTION_LABELS,
  OPEN_STATUSES,
  WORK_ORDER_STATUS_COLORS,
  WORK_ORDER_STATUS_LABELS,
  kilometres,
  workshopService,
  type InspectionPoint,
  type InspectionResult,
  type ReceivedItem,
  type WorkOrder,
  type WorkOrderStatus,
} from '@/services/workshopService'
import { useAuthStore } from '@/stores/auth'
import { effectiveFeatures } from '@/types/auth'
import { formatDateTime, formatDay } from '@/utils/dates'
import { errorMessage } from '@/utils/errors'
import { lineQuantity, money } from '@/utils/money'
import { fillDocumentWindow, openDocumentWindow, workOrderHtml } from '@/utils/printDocuments'

const props = defineProps<{ id: number }>()
const route = useRoute()
const authStore = useAuthStore()
const RESULTS: InspectionResult[] = ['ok', 'check', 'replace']
const fuelItems = FUEL_LEVELS.map(level => ({ title: FUEL_LABELS[level], value: level }))

const order = ref<WorkOrder | null>(null)
const loading = ref(false)
const loadError = ref('')
const justReceived = ref(route.query.recibida === '1')
const snackbar = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color: 'success' | 'error' = 'success') => {
  snackbar.value = { show: true, text, color }
}

const closed = computed(() => order.value?.status === 'delivered' || order.value?.status === 'cancelled')
const takesOrders = computed(() => effectiveFeatures(authStore.user).includes('orders'))
// Accounts already paid (the open one is in Pedidos, below).
const paidLines = computed(() => (order.value?.accounts ?? []).filter(account => account.payment_status === 'paid').flatMap(account => account.items))

// The inspection: the order's own points, else the business's list.
const inspection = ref<InspectionPoint[]>([])
const diagnosis = ref('')
const fillInspection = async (workOrder: WorkOrder) => {
  diagnosis.value = workOrder.diagnosis ?? ''
  if (workOrder.inspection.length) {
    inspection.value = workOrder.inspection.map(point => ({ ...point, note: point.note ?? '' }))
    return
  }
  try {
    const lists = await workshopService.checklists()
    inspection.value = lists.inspection.map(label => ({ label, result: null, note: '' }))
  } catch {
    inspection.value = []
  }
}

const load = async () => {
  loading.value = true
  loadError.value = ''
  try {
    order.value = await workshopService.workOrder(props.id)
    await fillInspection(order.value)
  } catch (error) {
    loadError.value = errorMessage(error, 'No se pudo cargar la orden de trabajo.')
  } finally {
    loading.value = false
  }
}
// After a charge or new parts in the embedded account: the totals, without touching the inspection being typed.
const reload = async () => {
  try {
    const fresh = await workshopService.workOrder(props.id)
    if (order.value) order.value = { ...fresh, inspection: order.value.inspection, diagnosis: order.value.diagnosis }
  } catch {
    // The next action shows the error.
  }
}

const apply = (workOrder: WorkOrder, message: string) => {
  order.value = workOrder
  notify(message)
}

// --- Revisión ---
const savingInspection = ref(false)
const saveInspection = async () => {
  if (!order.value) return
  savingInspection.value = true
  try {
    const { data, message } = await workshopService.update(order.value.id, {
      inspection: inspection.value.map(point => ({ label: point.label, result: point.result, note: point.note?.trim() || null })),
      diagnosis: diagnosis.value.trim() || null,
    })
    apply(data, message)
  } catch (error) {
    notify(errorMessage(error, 'No se pudo guardar la revisión.'), 'error')
  } finally {
    savingInspection.value = false
  }
}

// --- Estado ---
const changingStatus = ref(false)
const deliverOpen = ref(false)
const nextOil = ref<number | null>(null)
const nextOilError = ref<string[]>([])
const askDeliver = () => {
  nextOil.value = null
  nextOilError.value = []
  deliverOpen.value = true
}
const setStatus = async (status: WorkOrderStatus) => {
  if (!order.value) return
  changingStatus.value = true
  nextOilError.value = []
  try {
    const { data, message } = await workshopService.setStatus(order.value.id, status, status === 'delivered' ? nextOil.value || null : null)
    apply({ ...data, inspection: order.value.inspection }, message)
    deliverOpen.value = false
  } catch (error: any) {
    nextOilError.value = error?.response?.data?.errors?.next_oil_change_km ?? []
    if (!nextOilError.value.length) notify(errorMessage(error, 'No se pudo cambiar el estado.'), 'error')
  } finally {
    changingStatus.value = false
  }
}

// --- Editar recepción ---
const editOpen = ref(false)
const mechanics = ref<{ id: number; name: string }[]>([])
const edit = ref({
  odometer: null as number | null,
  fuel_level: null as string | null,
  reported_problem: '',
  condition_notes: '' as string | null,
  received_items: [] as ReceivedItem[],
  mechanic_id: null as number | null,
  notes: '' as string | null,
})
const editPromised = ref<string | null>(null)
const editErrors = ref<Record<string, string[]>>({})
const editError = ref('')
const confirmOdometer = ref(false)
const savingEdit = ref(false)
const openEdit = async () => {
  if (!order.value) return
  edit.value = {
    odometer: order.value.odometer,
    fuel_level: order.value.fuel_level,
    reported_problem: order.value.reported_problem,
    condition_notes: order.value.condition_notes,
    received_items: order.value.received_items.map(item => ({ ...item })),
    mechanic_id: order.value.mechanic?.id ?? null,
    notes: order.value.notes,
  }
  editPromised.value = order.value.promised_at?.slice(0, 10) ?? null
  editErrors.value = {}
  editError.value = ''
  confirmOdometer.value = false
  editOpen.value = true
  if (!mechanics.value.length) {
    try {
      mechanics.value = await workshopService.mechanics()
    } catch {
      // The select stays empty; the rest still saves.
    }
  }
}
const saveEdit = async () => {
  if (!order.value) return
  savingEdit.value = true
  editErrors.value = {}
  editError.value = ''
  try {
    const { data, message } = await workshopService.update(order.value.id, {
      ...edit.value,
      promised_at: editPromised.value ? `${editPromised.value} 17:00` : null,
      ...(confirmOdometer.value ? { confirm_odometer: true } : {}),
    })
    apply({ ...data, inspection: order.value.inspection }, message)
    editOpen.value = false
  } catch (error: any) {
    editErrors.value = error?.response?.data?.errors ?? {}
    editError.value = errorMessage(error, 'No se pudo guardar la recepción.')
  } finally {
    savingEdit.value = false
  }
}

// --- Imprimir ---
const print = async () => {
  if (!order.value) return
  const win = openDocumentWindow()
  if (!win) {
    notify('El navegador bloqueó la ventana de impresión: permite las ventanas emergentes para este sitio', 'error')
    return
  }
  try {
    const current: WorkOrder = { ...order.value, inspection: inspection.value.filter(point => point.result) }
    fillDocumentWindow(win, `Orden de trabajo ${current.code}`, workOrderHtml(await billingService.getBusiness(), current))
  } catch (error) {
    win.close()
    notify(errorMessage(error, 'No fue posible generar la orden para imprimir. Inténtalo de nuevo.'), 'error')
  }
}

watch(() => props.id, load)
onMounted(load)
</script>

<style scoped>
.plate {
  font-weight: 600;
  letter-spacing: 0.06em;
}
.preline {
  white-space: pre-line;
}
.note-field {
  min-width: 220px;
}
</style>
