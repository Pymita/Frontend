<template>
  <!-- Taller: the work orders (OT) by status, the vehicles by plate or owner,
       the SOAT and oil change alerts, and (admin) the reception inventory and inspection points. -->
  <v-container fluid>
    <div class="d-flex align-center flex-wrap ga-2 mb-4">
      <h1 class="text-h5">Taller</h1>
      <v-spacer />
      <LockableButton color="primary" prepend-icon="mdi-car-arrow-right" @click="receptionOpen = true">
        Recibir vehículo
      </LockableButton>
    </div>

    <v-tabs v-model="tab" color="primary" class="mb-4">
      <v-tab value="orders">Órdenes de trabajo</v-tab>
      <v-tab value="vehicles">Vehículos</v-tab>
      <v-tab value="alerts">
        Alertas
        <v-badge v-if="alertTotal > 0" :content="alertTotal" color="warning" inline />
      </v-tab>
      <v-tab v-if="authStore.isAdmin" value="lists">Listas</v-tab>
    </v-tabs>

    <v-window v-model="tab">
      <!-- Órdenes de trabajo -->
      <v-window-item value="orders">
        <div class="d-flex flex-wrap ga-3 align-center mb-3">
          <v-btn-toggle v-model="scope" mandatory color="primary" variant="outlined" density="comfortable" divided aria-label="Qué órdenes ver">
            <v-btn value="open">Abiertas</v-btn>
            <v-btn value="all">Todas</v-btn>
          </v-btn-toggle>
          <v-select
            v-model="statusFilter"
            :items="statusItems"
            label="Estado"
            density="compact"
            hide-details
            clearable
            class="filter-field"
          />
          <v-switch v-model="mine" label="Asignadas a mí" color="primary" density="compact" hide-details />
          <v-spacer />
          <v-text-field
            v-model="search"
            label="Buscar por OT, placa o cliente"
            prepend-inner-icon="mdi-magnify"
            density="compact"
            hide-details
            clearable
            class="search-field"
          />
        </div>
        <v-card>
          <v-data-table-server
            v-model:page="page"
            v-model:items-per-page="perPage"
            :headers="orderHeaders"
            :items="workOrders"
            :items-length="total"
            :items-per-page-options="PAGE_SIZE_OPTIONS"
            :loading="loading"
            item-value="id"
            no-data-text="No hay órdenes de trabajo con este filtro."
          >
            <template #item.code="{ item }">
              <router-link :to="`/taller/ordenes/${item.id}`" class="font-weight-bold">{{ item.code }}</router-link>
            </template>
            <template #item.plate="{ item }">
              <span class="plate">{{ item.plate }}</span>
              <div v-if="item.vehicle" class="text-caption text-medium-emphasis">{{ item.vehicle }}</div>
            </template>
            <template #item.customer="{ item }">{{ item.customer?.name ?? '—' }}</template>
            <template #item.status="{ item }">
              <v-chip size="small" :color="WORK_ORDER_STATUS_COLORS[item.status]" variant="flat">{{ item.status_label }}</v-chip>
            </template>
            <template #item.odometer="{ item }">{{ kilometres(item.odometer) }}</template>
            <template #item.mechanic="{ item }">{{ item.mechanic?.name ?? '—' }}</template>
            <template #item.created_at="{ item }">
              {{ formatDateTime(item.created_at) }}
              <div v-if="item.promised_at && !item.delivered_at" class="text-caption" :class="{ 'text-error': isLate(item) }">
                Promesa: {{ formatDay(item.promised_at) }}
              </div>
            </template>
            <template #item.total="{ item }">
              <div>{{ money(item.total) }}</div>
              <div v-if="item.total > 0" class="text-caption" :class="item.paid >= item.total ? 'text-success' : 'text-medium-emphasis'">
                {{ item.paid >= item.total ? 'Pagado' : `Pagado ${money(item.paid)}` }}
              </div>
            </template>
          </v-data-table-server>
        </v-card>
      </v-window-item>

      <!-- Vehículos -->
      <v-window-item value="vehicles">
        <div class="d-flex flex-wrap ga-3 align-center mb-3">
          <v-text-field
            v-model="vehicleSearch"
            label="Buscar por placa, marca o dueño"
            prepend-inner-icon="mdi-magnify"
            density="compact"
            hide-details
            clearable
            class="search-field"
          />
        </div>
        <v-card>
          <v-data-table-server
            v-model:page="vehiclePage"
            v-model:items-per-page="vehiclePerPage"
            :headers="vehicleHeaders"
            :items="vehicles"
            :items-length="vehicleTotal"
            :items-per-page-options="PAGE_SIZE_OPTIONS"
            :loading="loadingVehicles"
            item-value="id"
            no-data-text="Aún no hay vehículos: se registran al recibirlos."
          >
            <template #item.plate="{ item }">
              <router-link :to="`/taller/vehiculos/${item.id}`" class="plate font-weight-bold">{{ item.plate }}</router-link>
            </template>
            <template #item.description="{ item }">{{ [item.description, item.color].filter(Boolean).join(' · ') || '—' }}</template>
            <template #item.customer="{ item }">
              {{ item.customer?.name ?? '—' }}
              <div v-if="item.customer?.phone" class="text-caption text-medium-emphasis">{{ item.customer.phone }}</div>
            </template>
            <template #item.odometer="{ item }">{{ kilometres(item.odometer) }}</template>
          </v-data-table-server>
        </v-card>
      </v-window-item>

      <!-- Alertas -->
      <v-window-item value="alerts">
        <p class="text-body-2 mb-3">
          Vehículos con el SOAT vencido o por vencer en 30 días, y los que por su último kilometraje ya están para cambio de aceite o les faltan 500 km o menos.
        </p>
        <v-card>
          <v-data-table-server
            v-model:page="alertPage"
            v-model:items-per-page="alertPerPage"
            :headers="alertHeaders"
            :items="alertVehicles"
            :items-length="alertTotal"
            :items-per-page-options="PAGE_SIZE_OPTIONS"
            :loading="loadingAlerts"
            item-value="id"
            no-data-text="Ningún vehículo tiene alertas."
          >
            <template #item.plate="{ item }">
              <router-link :to="`/taller/vehiculos/${item.id}`" class="plate font-weight-bold">{{ item.plate }}</router-link>
              <div v-if="item.description" class="text-caption text-medium-emphasis">{{ item.description }}</div>
            </template>
            <template #item.alerts="{ item }"><VehicleAlerts :alerts="item.alerts" class="py-1" /></template>
            <template #item.customer="{ item }">
              {{ item.customer?.name ?? '—' }}
              <div v-if="item.customer?.phone" class="text-caption text-medium-emphasis">{{ item.customer.phone }}</div>
            </template>
            <template #item.odometer="{ item }">{{ kilometres(item.odometer) }}</template>
          </v-data-table-server>
        </v-card>
      </v-window-item>

      <!-- Listas (admin) -->
      <v-window-item v-if="authStore.isAdmin" value="lists">
        <v-card class="pa-4">
          <p class="text-body-2 mb-4">
            Lo que se revisa al recibir un vehículo y en su revisión. Escribe un punto por línea; las órdenes ya creadas conservan los suyos.
          </p>
          <v-row>
            <v-col cols="12" md="6">
              <v-textarea v-model="receivedText" label="Inventario de recepción" rows="10" auto-grow hint="Lo que trae el vehículo al entrar" persistent-hint />
            </v-col>
            <v-col cols="12" md="6">
              <v-textarea v-model="inspectionText" label="Puntos de revisión" rows="10" auto-grow hint="Cada uno se marca Bien, Revisar o Cambiar" persistent-hint />
            </v-col>
          </v-row>
          <div class="d-flex justify-end mt-3">
            <LockableButton color="primary" :loading="savingLists" @click="saveLists">Guardar listas</LockableButton>
          </div>
        </v-card>
      </v-window-item>
    </v-window>

    <ReceptionDialog v-model="receptionOpen" @received="onReceived" />

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" :timeout="snackbar.color === 'error' ? 8000 : 3000">
      {{ snackbar.text }}
    </v-snackbar>
  </v-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import LockableButton from '@/components/LockableButton.vue'
import ReceptionDialog from '@/components/ReceptionDialog.vue'
import VehicleAlerts from '@/components/VehicleAlerts.vue'
import { PAGE_SIZE_OPTIONS, useServerPage } from '@/composables/useServerPage'
import {
  WORK_ORDER_STATUSES,
  WORK_ORDER_STATUS_COLORS,
  WORK_ORDER_STATUS_LABELS,
  kilometres,
  workshopService,
  type Vehicle,
  type WorkOrder,
  type WorkOrderStatus,
  type WorkOrderSummary,
} from '@/services/workshopService'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime, formatDay, todayIso } from '@/utils/dates'
import { errorMessage } from '@/utils/errors'
import { money } from '@/utils/money'

const authStore = useAuthStore()
const router = useRouter()
const tab = ref<'orders' | 'vehicles' | 'alerts' | 'lists'>('orders')
const snackbar = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color: 'success' | 'error' = 'success') => {
  snackbar.value = { show: true, text, color }
}

// --- Órdenes de trabajo ---
const scope = ref<'open' | 'all'>('open')
const statusFilter = ref<WorkOrderStatus | null>(null)
const mine = ref(false)
const statusItems = computed(() =>
  WORK_ORDER_STATUSES.filter(status => scope.value === 'all' || !['delivered', 'cancelled'].includes(status)).map(status => ({
    title: WORK_ORDER_STATUS_LABELS[status],
    value: status,
  })),
)
watch(scope, () => {
  if (statusFilter.value && !statusItems.value.some(item => item.value === statusFilter.value)) statusFilter.value = null
})

const orderHeaders = [
  { title: 'Orden', key: 'code', sortable: false },
  { title: 'Placa', key: 'plate', sortable: false },
  { title: 'Cliente', key: 'customer', sortable: false },
  { title: 'Estado', key: 'status', sortable: false },
  { title: 'Kilometraje', key: 'odometer', sortable: false },
  { title: 'Mecánico', key: 'mechanic', sortable: false },
  { title: 'Recibido', key: 'created_at', sortable: false },
  { title: 'Cuenta', key: 'total', sortable: false, align: 'end' as const },
]

const {
  items: workOrders,
  total,
  page,
  perPage,
  search,
  loading,
  load,
} = useServerPage<WorkOrderSummary>(
  query =>
    workshopService.workOrders({
      ...query,
      open: scope.value === 'open',
      status: statusFilter.value,
      mechanic_id: mine.value ? authStore.user?.id ?? null : null,
    }),
  {
    filters: [scope, statusFilter, mine],
    onError: error => notify(errorMessage(error, 'No se pudieron cargar las órdenes de trabajo.'), 'error'),
  },
)

const isLate = (item: WorkOrderSummary): boolean => !!item.promised_at && item.promised_at.slice(0, 10) < todayIso()

// --- Vehículos ---
const vehicleHeaders = [
  { title: 'Placa', key: 'plate', sortable: false },
  { title: 'Vehículo', key: 'description', sortable: false },
  { title: 'Dueño', key: 'customer', sortable: false },
  { title: 'Último kilometraje', key: 'odometer', sortable: false },
]
const {
  items: vehicles,
  total: vehicleTotal,
  page: vehiclePage,
  perPage: vehiclePerPage,
  search: vehicleSearch,
  loading: loadingVehicles,
  load: loadVehicles,
} = useServerPage<Vehicle>(query => workshopService.vehicles(query), {
  onError: error => notify(errorMessage(error, 'No se pudieron cargar los vehículos.'), 'error'),
})

// --- Alertas (loaded with the page: the tab carries how many) ---
const alertHeaders = [
  { title: 'Vehículo', key: 'plate', sortable: false },
  { title: 'Alertas', key: 'alerts', sortable: false },
  { title: 'Dueño', key: 'customer', sortable: false },
  { title: 'Último kilometraje', key: 'odometer', sortable: false },
]
const {
  items: alertVehicles,
  total: alertTotal,
  page: alertPage,
  perPage: alertPerPage,
  loading: loadingAlerts,
  load: loadAlerts,
} = useServerPage<Vehicle>(query => workshopService.vehicles({ ...query, alerts: true }), {
  onError: error => notify(errorMessage(error, 'No se pudieron cargar las alertas.'), 'error'),
})

let vehiclesLoaded = false
watch(tab, current => {
  if (current === 'vehicles' && !vehiclesLoaded) {
    vehiclesLoaded = true
    loadVehicles()
  }
  if (current === 'lists') loadLists()
})

// --- Listas ---
const receivedText = ref('')
const inspectionText = ref('')
const savingLists = ref(false)
const lines = (text: string): string[] => [...new Set(text.split('\n').map(line => line.trim()).filter(Boolean))]
const loadLists = async () => {
  try {
    const lists = await workshopService.checklists()
    receivedText.value = lists.received.join('\n')
    inspectionText.value = lists.inspection.join('\n')
  } catch (error) {
    notify(errorMessage(error, 'No se pudieron cargar las listas.'), 'error')
  }
}
const saveLists = async () => {
  savingLists.value = true
  try {
    const { data, message } = await workshopService.saveChecklists({ received: lines(receivedText.value), inspection: lines(inspectionText.value) })
    receivedText.value = data.received.join('\n')
    inspectionText.value = data.inspection.join('\n')
    notify(message)
  } catch (error) {
    notify(errorMessage(error, 'No se pudieron guardar las listas.'), 'error')
  } finally {
    savingLists.value = false
  }
}

// --- Recepción ---
const receptionOpen = ref(false)
const onReceived = (workOrder: WorkOrder) => {
  router.push({ path: `/taller/ordenes/${workOrder.id}`, query: { recibida: '1' } })
}

onMounted(() => {
  load()
  loadAlerts()
})
</script>

<style scoped>
.filter-field {
  min-width: 200px;
  max-width: 260px;
}
.search-field {
  min-width: 260px;
  max-width: 360px;
}
.plate {
  font-weight: 600;
  letter-spacing: 0.06em;
}
</style>
