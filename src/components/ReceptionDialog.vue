<template>
  <!-- Recibir vehículo: the plate finds the vehicle (or registers it), the
       reading, what the customer reports and what came in it. -->
  <v-dialog :model-value="modelValue" max-width="900" persistent scrollable @update:model-value="emit('update:modelValue', $event)">
    <v-card>
      <v-card-title class="bg-primary">
        <v-icon start>mdi-car-wrench</v-icon>
        Recibir vehículo
      </v-card-title>
      <v-card-text class="pt-4">
        <v-form ref="formRef" @submit.prevent="save">
          <v-row dense>
            <v-col cols="12" sm="4">
              <v-text-field
                v-model="form.plate"
                label="Placa *"
                class="plate-field"
                :rules="[value => normalizePlate(value || '').length >= 3 || 'Escribe la placa']"
                :error-messages="errors.plate"
                :loading="lookingUp"
                autofocus
                @update:model-value="onPlateTyped"
              />
            </v-col>
            <v-col cols="12" sm="8">
              <v-alert v-if="known" type="success" variant="tonal" density="compact" data-testid="known-vehicle">
                <strong>{{ known.plate }}</strong>{{ known.description ? ` · ${known.description}` : '' }}{{ known.color ? ` · ${known.color}` : '' }}
                <div class="text-body-2">
                  {{ known.customer ? `De ${known.customer.name}` : 'Sin dueño registrado' }} · última visita: {{ kilometres(known.odometer) }}
                </div>
                <VehicleAlerts :alerts="known.alerts" class="mt-1" />
              </v-alert>
              <v-alert v-else-if="plateChecked" type="info" variant="tonal" density="compact">
                Vehículo nuevo: escribe sus datos y queda registrado con la orden.
              </v-alert>
            </v-col>
          </v-row>

          <!-- A new vehicle: its data. -->
          <v-row v-if="plateChecked && !known" dense>
            <v-col cols="6" sm="3"><v-text-field v-model="form.vehicle.brand" label="Marca" /></v-col>
            <v-col cols="6" sm="3"><v-text-field v-model="form.vehicle.model" label="Línea o modelo" /></v-col>
            <v-col cols="4" sm="2">
              <v-text-field v-model.number="form.vehicle.year" label="Año" type="number" :error-messages="errors['vehicle.year']" />
            </v-col>
            <v-col cols="8" sm="4"><v-text-field v-model="form.vehicle.color" label="Color" /></v-col>
            <v-col cols="12" sm="4"><v-select v-model="form.vehicle.fuel" :items="FUELS" label="Combustible" clearable /></v-col>
            <v-col cols="6" sm="4"><v-text-field v-model="form.vehicle.vin" label="VIN / chasis (opcional)" /></v-col>
            <v-col cols="6" sm="4"><v-text-field v-model="form.vehicle.engine" label="Número de motor (opcional)" /></v-col>
          </v-row>

          <v-row v-if="plateChecked" dense>
            <v-col cols="12" sm="4">
              <DateField
                v-model="soat"
                label="Vencimiento del SOAT (opcional)"
                :error-messages="errors['vehicle.soat_expires_at']"
                hint="Avisamos 30 días antes"
                persistent-hint
              />
            </v-col>
          </v-row>

          <v-row dense>
            <v-col cols="12" sm="8">
              <CustomerPicker
                v-model="form.customer_id"
                :known="knownCustomers"
                label="Cliente que lo trae *"
                hint="Búscalo por nombre o documento"
                persistent-hint
                :error-messages="errors.customer_id"
              />
              <v-btn v-if="!newCustomerOpen" variant="text" color="primary" size="small" prepend-icon="mdi-account-plus" class="mt-1" @click="newCustomerOpen = true">
                Nuevo cliente
              </v-btn>
            </v-col>
            <v-col cols="12" sm="4">
              <v-select v-model="form.mechanic_id" :items="mechanics" item-title="name" item-value="id" label="Mecánico" clearable />
            </v-col>
          </v-row>
          <QuickCustomerForm v-if="newCustomerOpen" class="mb-3" @created="onCustomerCreated" @cancel="newCustomerOpen = false" />

          <v-row dense>
            <v-col cols="12" sm="4">
              <v-text-field
                v-model.number="form.odometer"
                label="Kilometraje *"
                type="number"
                suffix="km"
                :rules="[value => (value !== null && value !== '' && Number(value) >= 0) || 'Escribe el kilometraje']"
                :error-messages="errors.odometer"
                :hint="known?.odometer ? `Última visita: ${kilometres(known.odometer)}` : ''"
                persistent-hint
                @update:model-value="confirmOdometer = false"
              />
              <v-checkbox
                v-if="odometerBelow"
                v-model="confirmOdometer"
                label="Confirmo el kilometraje (cambiaron el tablero)"
                density="compact"
                hide-details
              />
            </v-col>
            <v-col cols="12" sm="8">
              <div class="text-body-2 mb-1" id="fuel-label">Nivel de combustible</div>
              <v-btn-toggle v-model="form.fuel_level" color="primary" variant="outlined" density="comfortable" divided aria-labelledby="fuel-label">
                <v-btn v-for="level in FUEL_LEVELS" :key="level" :value="level" :aria-label="`Combustible ${FUEL_LABELS[level]}`">
                  {{ level }}
                </v-btn>
              </v-btn-toggle>
            </v-col>
          </v-row>

          <v-textarea
            v-model="form.reported_problem"
            label="¿Qué reporta el cliente o qué se le va a hacer? *"
            rows="2"
            auto-grow
            class="mt-2"
            :rules="[value => !!value?.trim() || 'Escribe qué reporta el cliente']"
            :error-messages="errors.reported_problem"
          />
          <v-textarea v-model="form.condition_notes" label="Estado en que llega (rayones, golpes, testigos encendidos)" rows="2" auto-grow />

          <div class="text-subtitle-2 mb-1">Inventario de recepción</div>
          <div class="d-flex flex-wrap received-items">
            <v-checkbox
              v-for="item in form.received_items"
              :key="item.label"
              v-model="item.present"
              :label="item.label"
              density="compact"
              hide-details
            />
          </div>

          <v-row dense class="mt-2">
            <v-col cols="12" sm="4">
              <DateField v-model="promisedDay" label="Entrega prometida" :min="todayIso()" />
            </v-col>
            <v-col cols="12" sm="8">
              <v-text-field v-model="form.notes" label="Observaciones (opcional)" />
            </v-col>
          </v-row>

          <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-2">{{ error }}</v-alert>
        </v-form>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="emit('update:modelValue', false)">Cancelar</v-btn>
        <LockableButton color="primary" variant="flat" :loading="saving" @click="save">Recibir</LockableButton>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CustomerPicker from '@/components/CustomerPicker.vue'
import DateField from '@/components/DateField.vue'
import LockableButton from '@/components/LockableButton.vue'
import QuickCustomerForm from '@/components/QuickCustomerForm.vue'
import VehicleAlerts from '@/components/VehicleAlerts.vue'
import type { CustomerLookup } from '@/services/billingService'
import {
  FUELS,
  FUEL_LABELS,
  FUEL_LEVELS,
  kilometres,
  normalizePlate,
  workshopService,
  type Reception,
  type Vehicle,
  type WorkOrder,
} from '@/services/workshopService'
import { todayIso } from '@/utils/dates'
import { errorMessage } from '@/utils/errors'

const props = defineProps<{ modelValue: boolean; plate?: string | null }>()
const emit = defineEmits<{ 'update:modelValue': [open: boolean]; received: [workOrder: WorkOrder, message: string] }>()

const empty = (): Reception => ({
  plate: '',
  customer_id: null,
  vehicle: { brand: null, model: null, year: null, color: null, vin: null, engine: null, fuel: null },
  odometer: null,
  fuel_level: null,
  reported_problem: '',
  condition_notes: null,
  received_items: [],
  promised_at: null,
  mechanic_id: null,
  notes: null,
})

const form = ref<Reception>(empty())
const formRef = ref<any>(null)
const promisedDay = ref<string | null>(null)
const soat = ref<string | null>(null)
const known = ref<Vehicle | null>(null)
const plateChecked = ref(false)
const lookingUp = ref(false)
const mechanics = ref<{ id: number; name: string }[]>([])
const knownCustomers = ref<{ id: number; name: string; document_number?: string | null }[]>([])
const newCustomerOpen = ref(false)
const confirmOdometer = ref(false)
const errors = ref<Record<string, string[]>>({})
const error = ref('')
const saving = ref(false)

const odometerBelow = computed(() => (errors.value.odometer ?? []).some(message => message.includes('menor')) || confirmOdometer.value)

// The plate is looked up as it is typed (once it has a few characters).
let plateTimer: ReturnType<typeof setTimeout> | undefined
let plateRequest = 0
const onPlateTyped = (value: string) => {
  form.value.plate = (value || '').toUpperCase()
  clearTimeout(plateTimer)
  known.value = null
  plateChecked.value = false
  soat.value = null
  if (normalizePlate(value || '').length < 3) return
  plateTimer = setTimeout(() => lookup(value), 350)
}
const lookup = async (plate: string) => {
  const request = ++plateRequest
  lookingUp.value = true
  try {
    const vehicle = await workshopService.byPlate(plate)
    if (request !== plateRequest) return
    known.value = vehicle
    soat.value = vehicle?.soat_expires_at ?? null
    plateChecked.value = true
    // The owner brings it, unless someone else was already picked.
    if (vehicle?.customer && !form.value.customer_id) {
      knownCustomers.value = [vehicle.customer]
      form.value.customer_id = vehicle.customer.id
    }
  } catch {
    // Without the lookup the reception still works: the API finds the plate when it saves.
  } finally {
    if (request === plateRequest) lookingUp.value = false
  }
}

const onCustomerCreated = (customer: CustomerLookup) => {
  knownCustomers.value = [...knownCustomers.value, customer]
  form.value.customer_id = customer.id
  newCustomerOpen.value = false
}

const open = async () => {
  form.value = empty()
  promisedDay.value = null
  soat.value = null
  known.value = null
  plateChecked.value = false
  knownCustomers.value = []
  newCustomerOpen.value = false
  confirmOdometer.value = false
  errors.value = {}
  error.value = ''
  try {
    const [lists, people] = await Promise.all([workshopService.checklists(), workshopService.mechanics()])
    form.value.received_items = lists.received.map(label => ({ label, present: false }))
    mechanics.value = people
  } catch (failure) {
    error.value = errorMessage(failure, 'No se pudieron cargar las listas del taller.')
  }
  if (props.plate) onPlateTyped(props.plate)
}
watch(() => props.modelValue, isOpen => {
  if (isOpen) open()
})

const save = async () => {
  const { valid } = await formRef.value.validate()
  if (!valid) return
  saving.value = true
  errors.value = {}
  error.value = ''
  try {
    const { data, message } = await workshopService.receive({
      ...form.value,
      plate: normalizePlate(form.value.plate),
      promised_at: promisedDay.value ? `${promisedDay.value} 17:00` : null,
      // A known vehicle keeps its data (only a new one sends it), except the SOAT, renewed every year.
      vehicle: { ...(known.value ? {} : form.value.vehicle), soat_expires_at: soat.value },
      ...(confirmOdometer.value ? { confirm_odometer: true } : {}),
    })
    emit('received', data, message)
    emit('update:modelValue', false)
  } catch (failure: any) {
    errors.value = failure?.response?.data?.errors ?? {}
    error.value = errorMessage(failure, 'No se pudo recibir el vehículo.')
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.plate-field :deep(input) {
  text-transform: uppercase;
  font-weight: 600;
  letter-spacing: 0.08em;
}
.received-items > * {
  flex: 0 0 auto;
  min-width: 220px;
}
</style>
