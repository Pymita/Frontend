<template>
  <!-- Reservas: the calendar of every space, the requests from the public page,
       bookings made for someone at the office, blocks, and (admin) the spaces. -->
  <v-container fluid>
    <div class="d-flex align-center flex-wrap ga-2 mb-4">
      <h1 class="text-h5">Reservas</h1>
      <v-spacer />
      <LockableButton color="primary" variant="tonal" prepend-icon="mdi-cancel" :disabled="spaces.length === 0" @click="openStaff('block')">
        Bloquear fechas
      </LockableButton>
      <LockableButton color="primary" prepend-icon="mdi-plus" :disabled="spaces.length === 0" @click="openStaff('booking')">
        Nueva reserva
      </LockableButton>
    </div>

    <!-- The address residents open. -->
    <v-alert type="info" variant="tonal" class="mb-4" density="comfortable">
      <div class="d-flex align-center flex-wrap ga-2">
        <span>Los residentes piden su reserva en</span>
        <a :href="publicUrl" target="_blank" rel="noopener" class="font-weight-bold">{{ publicUrl }}</a>
        <v-btn size="small" variant="text" prepend-icon="mdi-content-copy" aria-label="Copiar la dirección de reservas" @click="copyLink">
          Copiar
        </v-btn>
      </div>
      <div class="text-body-2">También pueden escribir el código <strong>{{ slug }}</strong> en {{ publicBase }}.</div>
    </v-alert>

    <v-tabs v-model="tab" color="primary" class="mb-4">
      <v-tab value="calendar">Calendario</v-tab>
      <v-tab value="requests">
        Solicitudes
        <v-badge v-if="pendingCount" :content="pendingCount" color="warning" inline />
      </v-tab>
      <v-tab v-if="authStore.isAdmin" value="spaces">Espacios</v-tab>
    </v-tabs>

    <v-window v-model="tab">
      <!-- Calendario -->
      <v-window-item value="calendar">
        <v-alert v-if="spaces.length === 0 && !loadingSpaces" type="info" variant="tonal" class="mb-4">
          {{ authStore.isAdmin ? 'Crea primero los espacios que se pueden reservar (salón social, BBQ, cancha) en la pestaña Espacios.' : 'El administrador aún no ha creado espacios para reservar.' }}
        </v-alert>
        <div class="d-flex flex-wrap ga-3 align-center mb-3">
          <v-select
            v-model="filterSpace"
            :items="spaceFilterItems"
            label="Espacio"
            density="compact"
            hide-details
            class="filter-field"
          />
          <v-select v-model="filterZone" :items="zoneItems" label="Zona" density="compact" hide-details class="filter-field" />
          <v-spacer />
          <div class="text-body-2 d-flex flex-wrap ga-1 align-center">
            <v-chip size="x-small" color="success" variant="flat">Aprobada</v-chip>
            <v-chip size="x-small" color="warning" variant="flat">Pendiente</v-chip>
            <v-chip size="x-small" color="secondary" variant="flat">Bloqueo</v-chip>
          </div>
        </div>
        <v-progress-linear v-if="loadingMonth" indeterminate color="primary" class="mb-2" />
        <ReservationMonth :month="month" :items="monthItems" :max-per-day="4" @update:month="changeMonth" @open="openDetail" />
      </v-window-item>

      <!-- Solicitudes -->
      <v-window-item value="requests">
        <p v-if="pending.length === 0" class="text-body-1 text-medium-emphasis">No hay solicitudes esperando respuesta.</p>
        <v-row v-else dense>
          <v-col v-for="item in pending" :key="item.id" cols="12" md="6">
            <v-card variant="outlined" :aria-label="`Solicitud de ${item.name}`">
              <v-card-title class="text-wrap">{{ item.space?.name }}: {{ spokenWindow(item.starts_at, item.ends_at) }}</v-card-title>
              <v-card-subtitle class="text-wrap">
                Código {{ item.code }} · recibida {{ formatDateTime(item.created_at) }}
              </v-card-subtitle>
              <v-card-text>
                <ReservationFacts :reservation="item" />
              </v-card-text>
              <v-card-actions>
                <v-spacer />
                <LockableButton color="error" variant="text" @click="askDecision(item, 'reject')">Rechazar</LockableButton>
                <LockableButton color="success" variant="flat" :loading="deciding === item.id" @click="decide(item, 'approve')">Aprobar</LockableButton>
              </v-card-actions>
            </v-card>
          </v-col>
        </v-row>
      </v-window-item>

      <!-- Espacios (admin) -->
      <v-window-item v-if="authStore.isAdmin" value="spaces">
        <div class="d-flex mb-3">
          <v-spacer />
          <LockableButton color="primary" prepend-icon="mdi-plus" @click="openSpace()">Nuevo espacio</LockableButton>
        </div>
        <v-table>
          <thead>
            <tr>
              <th>Espacio</th>
              <th>Zona</th>
              <th>Capacidad</th>
              <th>Cómo se reserva</th>
              <th>Página pública</th>
              <th class="text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="space in spaces" :key="space.id">
              <td>
                <div class="font-weight-medium">{{ space.name }}</div>
                <div class="text-caption text-medium-emphasis">{{ space.kind }}</div>
              </td>
              <td>{{ space.zone || '—' }}</td>
              <td>{{ space.capacity ? `${space.capacity} personas` : '—' }}</td>
              <td class="text-body-2">{{ termsOf(space) }}</td>
              <td>
                <v-chip size="small" :color="space.public ? 'success' : 'secondary'" variant="tonal">{{ space.public ? 'Visible' : 'Oculto' }}</v-chip>
              </td>
              <td class="text-right">
                <LockableButton icon="mdi-pencil" variant="text" size="small" :aria-label="`Editar ${space.name}`" @click="openSpace(space)" />
                <LockableButton icon="mdi-delete" variant="text" size="small" color="error" :aria-label="`Eliminar ${space.name}`" @click="removeSpace(space)" />
              </td>
            </tr>
            <tr v-if="spaces.length === 0">
              <td colspan="6" class="text-center text-medium-emphasis py-6">Aún no hay espacios. Crea el primero con «Nuevo espacio».</td>
            </tr>
          </tbody>
        </v-table>
      </v-window-item>
    </v-window>

    <!-- A booking or block of the calendar. -->
    <v-dialog v-model="detailDialog" max-width="560">
      <v-card v-if="detail">
        <v-card-title class="text-wrap">
          {{ detail.kind === 'block' ? `Bloqueo de ${detail.space?.name}` : `${detail.space?.name}: ${detail.name}` }}
        </v-card-title>
        <v-card-subtitle class="text-wrap">{{ spokenWindow(detail.starts_at, detail.ends_at) }}</v-card-subtitle>
        <v-card-text>
          <v-chip
            v-if="detail.kind === 'booking'"
            :color="RESERVATION_STATUS_COLORS[detail.status]"
            variant="flat"
            size="small"
            class="mb-3"
          >
            {{ RESERVATION_STATUS_LABELS[detail.status] }}
          </v-chip>
          <p v-if="detail.kind === 'block'" class="mb-0"><strong>Motivo:</strong> {{ detail.notes }}</p>
          <ReservationFacts v-else :reservation="detail" />
        </v-card-text>
        <v-card-actions>
          <LockableButton v-if="detail.kind === 'block'" color="error" variant="text" @click="removeBlock(detail)">Quitar bloqueo</LockableButton>
          <template v-else>
            <LockableButton
              v-if="detail.status === 'approved' || detail.status === 'pending'"
              color="error"
              variant="text"
              @click="askDecision(detail, 'cancel')"
            >
              Cancelar reserva
            </LockableButton>
            <LockableButton v-if="detail.status === 'pending'" color="error" variant="text" @click="askDecision(detail, 'reject')">Rechazar</LockableButton>
            <LockableButton v-if="detail.status === 'pending'" color="success" variant="flat" @click="decide(detail, 'approve')">Aprobar</LockableButton>
          </template>
          <v-spacer />
          <v-btn variant="text" @click="detailDialog = false">Cerrar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Rejecting or cancelling: the note is what the requester reads with the code. -->
    <v-dialog v-model="noteDialog" max-width="480">
      <v-card v-if="noteTarget">
        <v-card-title class="text-wrap">{{ noteAction === 'reject' ? 'Rechazar la solicitud' : 'Cancelar la reserva' }} de {{ noteTarget.name }}</v-card-title>
        <v-card-text>
          <v-textarea
            v-model="note"
            label="Motivo (opcional)"
            hint="Quien la pidió lo lee al consultar con su código"
            persistent-hint
            rows="2"
            auto-grow
            counter="255"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="noteDialog = false">Volver</v-btn>
          <LockableButton color="error" variant="flat" :loading="deciding === noteTarget.id" @click="confirmDecision">
            {{ noteAction === 'reject' ? 'Rechazar' : 'Cancelar reserva' }}
          </LockableButton>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- A booking for someone at the office, or a block. -->
    <v-dialog v-model="staffDialog" max-width="640">
      <v-card>
        <v-card-title>{{ staffForm.kind === 'block' ? 'Bloquear fechas' : 'Nueva reserva' }}</v-card-title>
        <v-card-text>
          <p class="text-body-2 text-medium-emphasis mb-4">
            {{ staffForm.kind === 'block'
              ? 'Las fechas bloqueadas salen ocupadas en la página pública y nadie puede pedirlas.'
              : 'Para quien no puede pedirla en línea: queda aprobada de una vez.' }}
          </p>
          <v-row dense>
            <v-col cols="12">
              <v-select v-model="staffForm.space_id" :items="spaceItems" label="Espacio *" :error-messages="staffErrors.space_id ?? []" />
            </v-col>
            <v-col cols="12" sm="6">
              <DateField v-model="staffForm.date" label="Fecha *" :error-messages="staffErrors.date ?? []" />
            </v-col>
            <v-col v-if="staffByDay || (staffForm.kind === 'block' && staffForm.all_day)" cols="12" sm="6">
              <DateField v-model="staffForm.end_date" label="Hasta (último día)" :error-messages="staffErrors.end_date ?? []" />
            </v-col>
            <template v-if="!staffByDay && !(staffForm.kind === 'block' && staffForm.all_day)">
              <v-col cols="6" sm="3">
                <v-text-field v-model="staffForm.start_time" label="Desde" placeholder="14:00" :error-messages="staffErrors.start_time ?? []" />
              </v-col>
              <v-col cols="6" sm="3">
                <v-text-field v-model="staffForm.end_time" label="Hasta" placeholder="18:00" :error-messages="staffErrors.end_time ?? []" />
              </v-col>
            </template>
            <v-col v-if="staffForm.kind === 'block' && !staffByDay" cols="12">
              <v-switch v-model="staffForm.all_day" label="Días completos" color="primary" hide-details inset />
            </v-col>
            <template v-if="staffForm.kind === 'booking'">
              <v-col cols="12" sm="6">
                <v-text-field v-model="staffForm.name" label="A nombre de *" :error-messages="staffErrors.name ?? []" />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field v-model="staffForm.document_number" label="Documento" hint="Si es un cliente registrado, la reserva queda a su nombre" persistent-hint />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field v-model="staffForm.phone" label="Teléfono" type="tel" />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field v-model.number="staffForm.guests" type="number" min="1" label="Personas" :error-messages="staffErrors.guests ?? []" />
              </v-col>
              <v-col cols="12">
                <v-text-field v-model="staffForm.event" label="Evento" />
              </v-col>
            </template>
            <v-col cols="12">
              <v-textarea
                v-model="staffForm.notes"
                :label="staffForm.kind === 'block' ? 'Motivo *' : 'Observaciones'"
                :placeholder="staffForm.kind === 'block' ? 'Mantenimiento, evento del conjunto…' : 'Decoración, mesas adicionales…'"
                rows="2"
                auto-grow
                :error-messages="staffErrors.notes ?? []"
              />
            </v-col>
          </v-row>
          <v-alert v-if="staffError" type="error" variant="tonal" class="mt-2">{{ staffError }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="staffDialog = false">Cancelar</v-btn>
          <LockableButton color="primary" variant="flat" :loading="savingStaff" @click="saveStaff">
            {{ staffForm.kind === 'block' ? 'Bloquear' : 'Crear reserva' }}
          </LockableButton>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- A space and its rules (admin). -->
    <v-dialog v-model="spaceDialog" max-width="720">
      <v-card>
        <v-card-title>{{ editingSpace ? `Editar ${editingSpace.name}` : 'Nuevo espacio' }}</v-card-title>
        <v-card-text>
          <v-row dense>
            <v-col cols="12" sm="6">
              <v-text-field v-model="spaceForm.name" label="Nombre *" placeholder="Salón social" :error-messages="spaceErrors.name ?? []" />
            </v-col>
            <v-col cols="12" sm="6">
              <v-combobox v-model="spaceForm.kind" :items="KINDS" label="Tipo" placeholder="Salón, BBQ, cancha…" />
            </v-col>
            <v-col cols="12" sm="6">
              <v-combobox v-model="spaceForm.zone" :items="knownZones" label="Zona" placeholder="Torre 1, zona social…" />
            </v-col>
            <v-col cols="12" sm="6">
              <v-text-field v-model.number="spaceForm.capacity" type="number" min="1" label="Capacidad (personas)" :error-messages="spaceErrors.capacity ?? []" />
            </v-col>
            <v-col cols="12">
              <v-textarea v-model="spaceForm.description" label="Descripción" rows="2" auto-grow placeholder="Con cocina, baños y sonido." />
            </v-col>
            <v-col cols="12">
              <v-textarea v-model="spaceForm.rules" label="Reglas que lee quien reserva" rows="2" auto-grow placeholder="Música hasta las 10 p. m. Se entrega limpio." />
            </v-col>
            <v-col cols="12">
              <v-btn-toggle v-model="spaceForm.booking_unit" mandatory color="primary" variant="outlined" divided>
                <v-btn value="hour">Por horas</v-btn>
                <v-btn value="day">Por días</v-btn>
              </v-btn-toggle>
            </v-col>
            <template v-if="spaceForm.booking_unit === 'hour'">
              <v-col cols="6" sm="3">
                <v-text-field v-model="spaceForm.opens_at" label="Abre" placeholder="08:00" :error-messages="spaceErrors.opens_at ?? []" />
              </v-col>
              <v-col cols="6" sm="3">
                <v-text-field v-model="spaceForm.closes_at" label="Cierra" placeholder="22:00" :error-messages="spaceErrors.closes_at ?? []" />
              </v-col>
              <v-col cols="6" sm="3">
                <v-text-field v-model.number="spaceForm.min_hours" type="number" min="1" label="Mínimo de horas" :error-messages="spaceErrors.min_hours ?? []" />
              </v-col>
              <v-col cols="6" sm="3">
                <v-text-field v-model.number="spaceForm.max_hours" type="number" min="1" label="Máximo de horas" :error-messages="spaceErrors.max_hours ?? []" />
              </v-col>
            </template>
            <v-col v-else cols="12" sm="6">
              <v-text-field v-model.number="spaceForm.max_days" type="number" min="1" label="Máximo de días seguidos" :error-messages="spaceErrors.max_days ?? []" />
            </v-col>
            <v-col cols="6">
              <v-text-field
                v-model.number="spaceForm.lead_days"
                type="number"
                min="0"
                label="Días de anticipación mínima"
                hint="0: se puede pedir para hoy"
                persistent-hint
                :error-messages="spaceErrors.lead_days ?? []"
              />
            </v-col>
            <v-col cols="6">
              <v-text-field
                v-model.number="spaceForm.horizon_days"
                type="number"
                min="1"
                label="Se puede pedir hasta (días)"
                :error-messages="spaceErrors.horizon_days ?? []"
              />
            </v-col>
            <v-col cols="12">
              <v-switch
                v-model="spaceForm.public"
                color="primary"
                inset
                label="Se puede pedir en la página pública"
                hint="Apagado, solo la administración lo reserva"
                persistent-hint
              />
            </v-col>
          </v-row>
          <v-alert v-if="spaceError" type="error" variant="tonal" class="mt-2">{{ spaceError }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="spaceDialog = false">Cancelar</v-btn>
          <LockableButton color="primary" variant="flat" :loading="savingSpace" @click="saveSpace">Guardar</LockableButton>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" timeout="4000">{{ snackbar.text }}</v-snackbar>
  </v-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import DateField from '@/components/DateField.vue'
import LockableButton from '@/components/LockableButton.vue'
import { useChangeMarker } from '@/composables/useLiveRefresh'
import ReservationFacts from '@/components/ReservationFacts.vue'
import ReservationMonth, { type MonthItem } from '@/components/ReservationMonth.vue'
import {
  RESERVATION_STATUS_COLORS,
  RESERVATION_STATUS_LABELS,
  RESERVATIONS_CHANGES,
  reservationsService,
  spokenTime,
  spokenWindow,
  type Reservation,
  type ReservationSpace,
  type SpaceForm,
  type StaffReservation,
} from '@/services/reservationsService'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime, toIsoDate } from '@/utils/dates'
import { errorMessage } from '@/utils/errors'

const authStore = useAuthStore()
const KINDS = ['Salón social', 'BBQ', 'Cancha', 'Piscina', 'Gimnasio', 'Terraza', 'Sala de reuniones']

const tab = ref<'calendar' | 'requests' | 'spaces'>('calendar')
const snackbar = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color: 'success' | 'error' = 'success') => {
  snackbar.value = { show: true, text, color }
}

// --- The public address ---
const slug = computed(() => authStore.user?.company?.slug ?? '')
const publicBase = `${window.location.origin}/reservar`
const publicUrl = computed(() => `${publicBase}/${slug.value}`)
const copyLink = async () => {
  try {
    await navigator.clipboard.writeText(publicUrl.value)
    notify('Copiaste la dirección de reservas.')
  } catch {
    notify('No se pudo copiar: selecciona la dirección y cópiala.', 'error')
  }
}

// --- Spaces ---
const spaces = ref<ReservationSpace[]>([])
const loadingSpaces = ref(false)
const loadSpaces = async () => {
  loadingSpaces.value = true
  try {
    spaces.value = await reservationsService.spaces()
  } catch (error) {
    notify(errorMessage(error, 'No se pudieron cargar los espacios.'), 'error')
  } finally {
    loadingSpaces.value = false
  }
}
const spaceItems = computed(() => spaces.value.map(space => ({ title: space.zone ? `${space.name} (${space.zone})` : space.name, value: space.id })))
const knownZones = computed(() => [...new Set(spaces.value.map(space => space.zone).filter((zone): zone is string => !!zone))])
const termsOf = (space: ReservationSpace): string =>
  space.booking_unit === 'day'
    ? `Por días (hasta ${space.max_days}), ${space.lead_days} a ${space.horizon_days} días antes`
    : `Por horas, ${spokenTime(space.opens_at)} a ${spokenTime(space.closes_at)}, ${space.min_hours} a ${space.max_hours} h; ${space.lead_days} a ${space.horizon_days} días antes`

const spaceDialog = ref(false)
const editingSpace = ref<ReservationSpace | null>(null)
const emptySpace = (): SpaceForm => ({
  name: '', kind: null, zone: null, capacity: null, description: null, rules: null, booking_unit: 'hour',
  opens_at: '08:00', closes_at: '22:00', min_hours: 1, max_hours: 4, max_days: 1, lead_days: 1, horizon_days: 60, public: true,
})
const spaceForm = ref<SpaceForm>(emptySpace())
const spaceErrors = ref<Record<string, string[]>>({})
const spaceError = ref<string | null>(null)
const savingSpace = ref(false)
const openSpace = (space?: ReservationSpace) => {
  editingSpace.value = space ?? null
  spaceForm.value = space ? { ...space } : emptySpace()
  spaceErrors.value = {}
  spaceError.value = null
  spaceDialog.value = true
}
const saveSpace = async () => {
  savingSpace.value = true
  spaceErrors.value = {}
  spaceError.value = null
  try {
    const { message } = await reservationsService.saveSpace(spaceForm.value, editingSpace.value?.id)
    notify(message)
    spaceDialog.value = false
    await loadSpaces()
  } catch (error: any) {
    spaceErrors.value = error?.response?.data?.errors ?? {}
    spaceError.value = Object.keys(spaceErrors.value).length ? null : errorMessage(error, 'No se pudo guardar el espacio.')
  } finally {
    savingSpace.value = false
  }
}
const removeSpace = async (space: ReservationSpace) => {
  if (!window.confirm(`¿Eliminar ${space.name}? Deja de salir para reservar; sus reservas pasadas se conservan.`)) return
  try {
    notify(await reservationsService.deleteSpace(space.id))
    await loadSpaces()
    await loadMonth()
  } catch (error) {
    notify(errorMessage(error, 'No se pudo eliminar el espacio.'), 'error')
  }
}

// --- Calendar ---
const month = ref(toIsoDate(new Date()).slice(0, 7))
const monthReservations = ref<Reservation[]>([])
const loadingMonth = ref(false)
const filterSpace = ref<number | null>(null)
const filterZone = ref<string | null>(null)
const spaceFilterItems = computed(() => [{ title: 'Todos los espacios', value: null }, ...spaceItems.value])
const zoneItems = computed(() => [{ title: 'Todas las zonas', value: null }, ...knownZones.value.map(zone => ({ title: zone, value: zone }))])

const loadMonth = async () => {
  const [year = 0, number = 0] = month.value.split('-').map(Number)
  const last = new Date(year, number, 0).getDate()
  loadingMonth.value = true
  try {
    const { data, pending } = await reservationsService.list({ from: `${month.value}-01`, to: `${month.value}-${String(last).padStart(2, '0')}` })
    monthReservations.value = data
    pendingCount.value = pending
  } catch (error) {
    notify(errorMessage(error, 'No se pudo cargar el calendario.'), 'error')
  } finally {
    loadingMonth.value = false
  }
}
const changeMonth = (next: string) => {
  month.value = next
  loadMonth()
}

const shownOnCalendar = (item: Reservation) =>
  (item.kind === 'block' || item.status === 'approved' || item.status === 'pending') &&
  (filterSpace.value === null || item.space?.id === filterSpace.value) &&
  (filterZone.value === null || item.space?.zone === filterZone.value)

const monthItems = computed<MonthItem[]>(() =>
  monthReservations.value.filter(shownOnCalendar).map(item => {
    const hours = item.starts_at.slice(11, 16) === '00:00' && item.ends_at.slice(11, 16) === '00:00' ? '' : `${item.starts_at.slice(11, 16)} `
    const who = item.kind === 'block' ? 'Bloqueo' : item.name
    return {
      key: item.id,
      starts_at: item.starts_at,
      ends_at: item.ends_at,
      text: `${hours}${item.space?.name}: ${who}`,
      color: item.kind === 'block' ? 'secondary' : RESERVATION_STATUS_COLORS[item.status],
      ariaLabel: `${item.kind === 'block' ? 'Bloqueo' : RESERVATION_STATUS_LABELS[item.status]} de ${item.space?.name}, ${who}, ${spokenWindow(item.starts_at, item.ends_at)}`,
    }
  }),
)

const detail = ref<Reservation | null>(null)
const detailDialog = ref(false)
const openDetail = (key: string | number) => {
  detail.value = monthReservations.value.find(item => item.id === key) ?? null
  detailDialog.value = !!detail.value
}

// --- Requests ---
const pending = ref<Reservation[]>([])
const pendingCount = ref(0)
const loadPending = async () => {
  try {
    const { data, pending: count } = await reservationsService.list({ status: 'pending' })
    pending.value = data
    pendingCount.value = count
  } catch (error) {
    notify(errorMessage(error, 'No se pudieron cargar las solicitudes.'), 'error')
  }
}

const deciding = ref<number | null>(null)
const noteDialog = ref(false)
const noteTarget = ref<Reservation | null>(null)
const noteAction = ref<'reject' | 'cancel'>('reject')
const note = ref('')
const askDecision = (item: Reservation, action: 'reject' | 'cancel') => {
  noteTarget.value = item
  noteAction.value = action
  note.value = ''
  noteDialog.value = true
}
const confirmDecision = async () => {
  if (!noteTarget.value) return
  const done = await decide(noteTarget.value, noteAction.value, note.value)
  if (done) noteDialog.value = false
}
const decide = async (item: Reservation, action: 'approve' | 'reject' | 'cancel', withNote?: string): Promise<boolean> => {
  deciding.value = item.id
  try {
    const { message } = await reservationsService.decide(item.id, action, withNote || null)
    notify(message)
    detailDialog.value = false
    await Promise.all([loadPending(), loadMonth()])
    return true
  } catch (error) {
    notify(errorMessage(error, 'No se pudo guardar la decisión.'), 'error')
    return false
  } finally {
    deciding.value = null
  }
}
const removeBlock = async (item: Reservation) => {
  try {
    notify(await reservationsService.removeBlock(item.id))
    detailDialog.value = false
    await loadMonth()
  } catch (error) {
    notify(errorMessage(error, 'No se pudo quitar el bloqueo.'), 'error')
  }
}

// --- A booking for someone, or a block ---
const staffDialog = ref(false)
const emptyStaff = (kind: 'booking' | 'block'): StaffReservation => ({
  kind, space_id: spaces.value[0]?.id ?? 0, date: '', end_date: null, start_time: null, end_time: null, all_day: kind === 'block',
  name: '', document_number: null, phone: null, guests: null, event: null, notes: null,
})
const staffForm = ref<StaffReservation>(emptyStaff('booking'))
const staffErrors = ref<Record<string, string[]>>({})
const staffError = ref<string | null>(null)
const savingStaff = ref(false)
const staffByDay = computed(() => spaces.value.find(space => space.id === staffForm.value.space_id)?.booking_unit === 'day')
const openStaff = (kind: 'booking' | 'block') => {
  staffForm.value = emptyStaff(kind)
  staffErrors.value = {}
  staffError.value = null
  staffDialog.value = true
}
const saveStaff = async () => {
  savingStaff.value = true
  staffErrors.value = {}
  staffError.value = null
  try {
    const form = { ...staffForm.value }
    if (!form.end_date) form.end_date = form.date
    const { message, data } = await reservationsService.create(form)
    notify(message)
    staffDialog.value = false
    month.value = data.starts_at.slice(0, 7)
    tab.value = 'calendar'
    await loadMonth()
  } catch (error: any) {
    staffErrors.value = error?.response?.data?.errors ?? {}
    staffError.value = errorMessage(error, 'No se pudo guardar.')
  } finally {
    savingStaff.value = false
  }
}

onMounted(async () => {
  await loadSpaces()
  await Promise.all([loadMonth(), loadPending()])
})

// Requests from the public page, decisions made at another desk and
// cancellations by the requester show up without leaving and coming back.
useChangeMarker<{ version: string; pending: number }>(
  RESERVATIONS_CHANGES,
  async (next, previous) => {
    await Promise.all([loadSpaces(), loadMonth(), loadPending()])
    if (next.pending > previous.pending) {
      notify(next.pending - previous.pending === 1 ? 'Llegó una solicitud nueva.' : `Llegaron ${next.pending - previous.pending} solicitudes nuevas.`)
    }
  },
  10000,
)
</script>

<style scoped>
.filter-field {
  min-width: 220px;
  max-width: 320px;
}
</style>
