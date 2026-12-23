<template>
  <!-- One vehicle: its data and owner, and its history: every work order
       with its reading, what was checked, the parts and what was paid. -->
  <v-container fluid>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" to="/taller" class="mb-2">Taller</v-btn>
    <v-progress-linear v-if="loading && !vehicle" indeterminate color="primary" />
    <v-alert v-if="loadError" type="error" variant="tonal">{{ loadError }}</v-alert>

    <template v-if="vehicle">
      <div class="d-flex align-center flex-wrap ga-3 mb-4">
        <h1 class="text-h5"><span class="plate">{{ vehicle.plate }}</span>{{ vehicle.description ? ` · ${vehicle.description}` : '' }}</h1>
        <v-spacer />
        <v-btn variant="tonal" prepend-icon="mdi-pencil" @click="openEdit">Editar vehículo</v-btn>
        <LockableButton color="primary" prepend-icon="mdi-car-arrow-right" :disabled="!!openOrder" @click="receptionOpen = true">
          Recibir este vehículo
        </LockableButton>
      </div>

      <v-row>
        <v-col cols="12" md="4">
          <v-card class="mb-4">
            <v-card-title class="text-subtitle-1">Datos</v-card-title>
            <v-card-text>
              <dl class="facts">
                <dt>Dueño</dt><dd>{{ vehicle.customer?.name ?? 'Sin dueño registrado' }}</dd>
                <template v-if="vehicle.customer?.phone"><dt>Teléfono</dt><dd>{{ vehicle.customer.phone }}</dd></template>
                <dt>Color</dt><dd>{{ vehicle.color || '—' }}</dd>
                <dt>Combustible</dt><dd>{{ vehicle.fuel || '—' }}</dd>
                <dt>Último kilometraje</dt><dd>{{ kilometres(vehicle.odometer) }}</dd>
                <dt>Vence el SOAT</dt><dd>{{ formatDay(vehicle.soat_expires_at) }}</dd>
                <dt>Próximo cambio de aceite</dt><dd>{{ kilometres(vehicle.next_oil_change_km) }}</dd>
                <template v-if="vehicle.vin"><dt>VIN</dt><dd>{{ vehicle.vin }}</dd></template>
                <template v-if="vehicle.engine"><dt>Motor</dt><dd>{{ vehicle.engine }}</dd></template>
              </dl>
              <VehicleAlerts :alerts="vehicle.alerts" class="mt-3" />
              <p v-if="vehicle.notes" class="text-body-2 mt-2 mb-0">{{ vehicle.notes }}</p>
            </v-card-text>
          </v-card>
          <v-card>
            <v-card-title class="text-subtitle-1">Resumen</v-card-title>
            <v-card-text>
              <div>{{ vehicle.work_orders.length }} {{ vehicle.work_orders.length === 1 ? 'visita' : 'visitas' }}</div>
              <div>Total facturado: {{ money(totalBilled) }}</div>
              <div v-if="totalBilled > totalPaid" class="text-error">Saldo pendiente: {{ money(totalBilled - totalPaid) }}</div>
              <v-alert v-if="openOrder" type="info" variant="tonal" density="compact" class="mt-3">
                Está en el taller:
                <router-link :to="`/taller/ordenes/${openOrder.id}`" class="font-weight-bold">{{ openOrder.code }}</router-link>
                ({{ openOrder.status_label }}).
              </v-alert>
            </v-card-text>
          </v-card>
        </v-col>

        <!-- Historial -->
        <v-col cols="12" md="8">
          <h2 class="text-h6 mb-3">Historial</h2>
          <v-alert v-if="!vehicle.work_orders.length" type="info" variant="tonal">Este vehículo aún no tiene órdenes de trabajo.</v-alert>
          <v-card v-for="visit in vehicle.work_orders" :key="visit.id" class="mb-3" :aria-label="`Orden ${visit.code}`">
            <v-card-title class="d-flex align-center flex-wrap ga-2 text-subtitle-1">
              <router-link :to="`/taller/ordenes/${visit.id}`" class="font-weight-bold">{{ visit.code }}</router-link>
              <span class="text-body-2 text-medium-emphasis">{{ formatDay(visit.created_at) }} · {{ kilometres(visit.odometer) }}</span>
              <v-spacer />
              <v-chip size="small" :color="WORK_ORDER_STATUS_COLORS[visit.status]" variant="flat">{{ visit.status_label }}</v-chip>
            </v-card-title>
            <v-card-text>
              <p class="mb-2 preline">{{ visit.reported_problem }}</p>
              <p v-if="visit.diagnosis" class="mb-2 text-body-2"><span class="text-medium-emphasis">Diagnóstico:</span> {{ visit.diagnosis }}</p>
              <div v-if="findings(visit).length" class="d-flex flex-wrap ga-1 mb-2">
                <v-chip v-for="point in findings(visit)" :key="point.label" size="small" :color="INSPECTION_COLORS[point.result!]" variant="tonal">
                  {{ INSPECTION_LABELS[point.result!] }}: {{ point.label }}
                </v-chip>
              </div>
              <v-table v-if="lines(visit).length" density="compact">
                <tbody>
                  <tr v-for="(line, index) in lines(visit)" :key="index">
                    <td>{{ line.name }}</td>
                    <td class="text-right">{{ lineQuantity(line.quantity, line.unit) }}</td>
                    <td class="text-right">{{ money(line.total) }}</td>
                  </tr>
                </tbody>
              </v-table>
              <div class="d-flex flex-wrap ga-4 mt-2 text-body-2">
                <span v-if="visit.customer && visit.customer.id !== vehicle.customer?.id"><span class="text-medium-emphasis">Lo trajo:</span> {{ visit.customer.name }}</span>
                <span v-if="visit.mechanic"><span class="text-medium-emphasis">Mecánico:</span> {{ visit.mechanic.name }}</span>
                <span v-if="visit.total > 0">
                  <span class="text-medium-emphasis">Total:</span> {{ money(visit.total) }}
                  <span :class="visit.paid >= visit.total ? 'text-success' : 'text-error'">
                    ({{ visit.paid >= visit.total ? 'pagado' : `debe ${money(visit.total - visit.paid)}` }})
                  </span>
                </span>
              </div>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>

    <!-- Editar vehículo -->
    <v-dialog v-model="editOpen" max-width="640" persistent>
      <v-card>
        <v-card-title>Editar vehículo</v-card-title>
        <v-card-text>
          <v-row dense>
            <v-col cols="12" sm="4"><v-text-field v-model="edit.plate" label="Placa *" :error-messages="editErrors.plate" /></v-col>
            <v-col cols="12" sm="8">
              <CustomerPicker v-model="edit.customer_id" :known="ownerOption" label="Dueño" :error-messages="editErrors.customer_id" />
            </v-col>
            <v-col cols="6" sm="4"><v-text-field v-model="edit.brand" label="Marca" /></v-col>
            <v-col cols="6" sm="4"><v-text-field v-model="edit.model" label="Línea o modelo" /></v-col>
            <v-col cols="6" sm="4"><v-text-field v-model.number="edit.year" label="Año" type="number" :error-messages="editErrors.year" /></v-col>
            <v-col cols="6" sm="4"><v-text-field v-model="edit.color" label="Color" /></v-col>
            <v-col cols="12" sm="4"><v-select v-model="edit.fuel" :items="FUELS" label="Combustible" clearable /></v-col>
            <v-col cols="12" sm="4"><v-text-field v-model="edit.vin" label="VIN / chasis" /></v-col>
            <v-col cols="12" sm="6"><v-text-field v-model="edit.engine" label="Número de motor" /></v-col>
            <v-col cols="12" sm="6">
              <DateField v-model="edit.soat_expires_at" label="Vencimiento del SOAT" :error-messages="editErrors.soat_expires_at" />
            </v-col>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model.number="edit.next_oil_change_km"
                label="Próximo cambio de aceite"
                type="number"
                suffix="km"
                :error-messages="editErrors.next_oil_change_km"
              />
            </v-col>
            <v-col cols="12"><v-textarea v-model="edit.notes" label="Notas del vehículo" rows="2" auto-grow /></v-col>
          </v-row>
          <v-alert v-if="editError" type="error" variant="tonal" density="compact">{{ editError }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="editOpen = false">Cancelar</v-btn>
          <LockableButton color="primary" variant="flat" :loading="savingEdit" @click="saveEdit">Guardar</LockableButton>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <ReceptionDialog v-model="receptionOpen" :plate="vehicle?.plate" @received="onReceived" />

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" :timeout="snackbar.color === 'error' ? 8000 : 3000">
      {{ snackbar.text }}
    </v-snackbar>
  </v-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import CustomerPicker from '@/components/CustomerPicker.vue'
import DateField from '@/components/DateField.vue'
import LockableButton from '@/components/LockableButton.vue'
import ReceptionDialog from '@/components/ReceptionDialog.vue'
import VehicleAlerts from '@/components/VehicleAlerts.vue'
import {
  FUELS,
  INSPECTION_COLORS,
  INSPECTION_LABELS,
  OPEN_STATUSES,
  WORK_ORDER_STATUS_COLORS,
  kilometres,
  normalizePlate,
  workshopService,
  type VehicleHistory,
  type WorkOrder,
} from '@/services/workshopService'
import { formatDay } from '@/utils/dates'
import { errorMessage } from '@/utils/errors'
import { lineQuantity, money } from '@/utils/money'

const props = defineProps<{ id: number }>()
const router = useRouter()

const vehicle = ref<VehicleHistory | null>(null)
const loading = ref(false)
const loadError = ref('')
const snackbar = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color: 'success' | 'error' = 'success') => {
  snackbar.value = { show: true, text, color }
}

const openOrder = computed(() => vehicle.value?.work_orders.find(visit => OPEN_STATUSES.includes(visit.status)) ?? null)
const totalBilled = computed(() => (vehicle.value?.work_orders ?? []).reduce((sum, visit) => sum + visit.total, 0))
const totalPaid = computed(() => (vehicle.value?.work_orders ?? []).reduce((sum, visit) => sum + visit.paid, 0))
const findings = (visit: WorkOrder) => visit.inspection.filter(point => point.result === 'check' || point.result === 'replace')
const lines = (visit: WorkOrder) => visit.accounts.flatMap(account => account.items)

const load = async () => {
  loading.value = true
  loadError.value = ''
  try {
    vehicle.value = await workshopService.vehicle(props.id)
  } catch (error) {
    loadError.value = errorMessage(error, 'No se pudo cargar el vehículo.')
  } finally {
    loading.value = false
  }
}

// --- Editar ---
const editOpen = ref(false)
const edit = ref({
  plate: '',
  customer_id: null as number | null,
  brand: null as string | null,
  model: null as string | null,
  year: null as number | null,
  color: null as string | null,
  vin: null as string | null,
  engine: null as string | null,
  fuel: null as string | null,
  soat_expires_at: null as string | null,
  next_oil_change_km: null as number | null,
  notes: null as string | null,
})
const ownerOption = computed(() => (vehicle.value?.customer ? [vehicle.value.customer] : []))
const editErrors = ref<Record<string, string[]>>({})
const editError = ref('')
const savingEdit = ref(false)
const openEdit = () => {
  if (!vehicle.value) return
  const { plate, customer, brand, model, year, color, vin, engine, fuel, soat_expires_at, next_oil_change_km, notes } = vehicle.value
  edit.value = { plate, customer_id: customer?.id ?? null, brand, model, year, color, vin, engine, fuel, soat_expires_at, next_oil_change_km, notes }
  editErrors.value = {}
  editError.value = ''
  editOpen.value = true
}
const saveEdit = async () => {
  if (!vehicle.value) return
  savingEdit.value = true
  editErrors.value = {}
  editError.value = ''
  try {
    const { message } = await workshopService.saveVehicle(vehicle.value.id, {
      ...edit.value,
      plate: normalizePlate(edit.value.plate),
      // A cleared number field holds "".
      next_oil_change_km: edit.value.next_oil_change_km || null,
    })
    notify(message)
    editOpen.value = false
    await load()
  } catch (error: any) {
    editErrors.value = error?.response?.data?.errors ?? {}
    editError.value = errorMessage(error, 'No se pudo guardar el vehículo.')
  } finally {
    savingEdit.value = false
  }
}

// --- Recibir otra vez ---
const receptionOpen = ref(false)
const onReceived = (workOrder: WorkOrder) => {
  router.push({ path: `/taller/ordenes/${workOrder.id}`, query: { recibida: '1' } })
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
.facts {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 4px 12px;
}
.facts dt {
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.facts dd {
  margin: 0;
}
</style>
