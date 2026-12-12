<template>
  <!-- Public on purpose: a resident opens /reservar/<código del lugar> without an
       account, sees when each space is free and asks for it. Nothing here tells
       who booked what. -->
  <div class="bg-background py-4 py-md-8 px-2 px-sm-4 min-h-screen">
    <v-sheet max-width="980" rounded="lg" border class="mx-auto pa-4 pa-md-8">
      <header class="d-flex align-center ga-2 mb-6">
        <img :src="APP_ICON" alt="" width="32" height="32" />
        <span class="text-subtitle-1 font-weight-bold">{{ APP_NAME }}</span>
        <v-spacer />
        <span v-if="place" class="text-body-2 text-medium-emphasis">Reservas</span>
      </header>

      <!-- No code yet, or a wrong one: ask for it. -->
      <section v-if="!place" aria-labelledby="codigo-titulo">
        <h1 id="codigo-titulo" class="text-h5 mb-2">Reserva un espacio</h1>
        <p class="text-body-1 text-medium-emphasis mb-4">
          Escribe el código de tu conjunto o negocio. Te lo da la administración.
        </p>
        <v-form class="d-flex flex-wrap ga-3 align-start" @submit.prevent="openPlace">
          <v-text-field
            v-model="typedCode"
            label="Código del lugar"
            placeholder="Por ejemplo, los-pinos"
            autocomplete="off"
            :error-messages="placeError ? [placeError] : []"
            class="flex-grow-1 code-field"
          />
          <v-btn type="submit" color="primary" size="large" :loading="loadingPlace">Ver espacios</v-btn>
        </v-form>
      </section>

      <template v-else>
        <h1 class="text-h5 mb-1">Reservas en {{ place.company.name }}</h1>
        <p class="text-body-1 text-medium-emphasis mb-6">
          Elige el espacio y la fecha. La administración revisa tu solicitud y con el código que te damos ves si la aprobó.
        </p>

        <!-- Following a request already sent. -->
        <v-expansion-panels v-model="statusPanel" class="mb-6">
          <v-expansion-panel value="status">
            <v-expansion-panel-title>¿Ya pediste una reserva? Consúltala con tu código</v-expansion-panel-title>
            <v-expansion-panel-text>
              <v-form class="d-flex flex-wrap ga-3 align-start" @submit.prevent="lookup">
                <v-text-field
                  v-model="lookupCode"
                  label="Código de la reserva"
                  autocomplete="off"
                  class="flex-grow-1 code-field"
                  :error-messages="lookupError ? [lookupError] : []"
                />
                <v-btn type="submit" color="primary" :loading="lookingUp">Consultar</v-btn>
              </v-form>
              <RequestStatusCard v-if="followed" :reservation="followed" :cancelling="cancelling" @cancel="cancelFollowed" />
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>

        <p v-if="place.spaces.length === 0" class="text-body-1">
          Por ahora no hay espacios para reservar en línea. Comunícate con la administración.
        </p>

        <!-- 1. The space. -->
        <section v-else aria-labelledby="espacio-titulo" class="mb-6">
          <h2 id="espacio-titulo" class="text-h6 mb-3">1. Elige el espacio</h2>
          <v-row dense>
            <v-col v-for="space in place.spaces" :key="space.id" cols="12" sm="6" md="4">
              <v-card
                :variant="space.id === spaceId ? 'tonal' : 'outlined'"
                :color="space.id === spaceId ? 'primary' : undefined"
                class="h-100"
                role="button"
                :aria-pressed="space.id === spaceId"
                :aria-label="`Elegir ${space.name}`"
                @click="chooseSpace(space.id)"
              >
                <v-card-title class="text-wrap">{{ space.name }}</v-card-title>
                <v-card-subtitle class="text-wrap">
                  {{ [space.kind, space.zone, space.capacity ? `hasta ${space.capacity} personas` : null].filter(Boolean).join(' · ') }}
                </v-card-subtitle>
                <v-card-text>
                  <p v-if="space.description" class="mb-2">{{ space.description }}</p>
                  <p class="text-body-2 text-medium-emphasis mb-0">{{ spaceTerms(space) }}</p>
                </v-card-text>
              </v-card>
            </v-col>
          </v-row>
          <v-alert v-if="space?.rules" type="info" variant="tonal" class="mt-3" :title="`Reglas de ${space.name}`">
            <span class="text-pre-wrap">{{ space.rules }}</span>
          </v-alert>
        </section>

        <!-- 2. The day, on the calendar: only what is free or asked, never who. -->
        <section v-if="space" aria-labelledby="fecha-titulo" class="mb-6">
          <h2 id="fecha-titulo" class="text-h6 mb-1">2. Elige la fecha</h2>
          <p class="text-body-2 text-medium-emphasis mb-3">
            <v-chip size="x-small" color="error" variant="flat" class="mr-1">Ocupado</v-chip>
            <v-chip size="x-small" color="warning" variant="flat" class="mr-1">Solicitado</v-chip>
            pendiente de aprobación. Los días que se pueden pedir tienen borde azul.
          </p>
          <v-progress-linear v-if="loadingBusy" indeterminate color="primary" class="mb-2" />
          <ReservationMonth
            :month="month"
            :items="busyItems"
            :selected="form.date"
            :selectable="canChoose"
            :from-month="firstMonth"
            @update:month="changeMonth"
            @select="chooseDay"
          />
        </section>

        <!-- 3. The hours or days, and who asks. -->
        <section v-if="space && form.date" aria-labelledby="datos-titulo">
          <h2 id="datos-titulo" class="text-h6 mb-1">3. Completa tu solicitud</h2>
          <p class="text-body-1 mb-3">
            <strong>{{ space.name }}</strong>, {{ spokenDay(form.date) }}
          </p>
          <v-alert v-if="busyThatDay.length" type="warning" variant="tonal" density="compact" class="mb-3">
            Ese día ya está {{ busyThatDay.map(slot => `${slot.state} de ${slotHours(slot)}`).join('; ') }}.
          </v-alert>

          <v-form ref="formRef" @submit.prevent="send">
            <v-row dense>
              <template v-if="space.booking_unit === 'hour'">
                <v-col cols="6" sm="3">
                  <v-select v-model="form.start_time" :items="startTimes" label="Desde *" :error-messages="fieldError('start_time')" />
                </v-col>
                <v-col cols="6" sm="3">
                  <v-select v-model="form.end_time" :items="endTimes" label="Hasta *" :error-messages="fieldError('end_time')" />
                </v-col>
              </template>
              <v-col v-else cols="12" sm="6">
                <v-select
                  v-model="form.end_date"
                  :items="endDays"
                  label="Último día *"
                  :error-messages="fieldError('end_date')"
                  :hint="space.max_days > 1 ? `Hasta ${space.max_days} días seguidos` : 'Se reserva un día a la vez'"
                  persistent-hint
                />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model.number="form.guests"
                  type="number"
                  min="1"
                  label="¿Cuántas personas? *"
                  :error-messages="fieldError('guests')"
                />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field v-model="form.name" label="A nombre de *" autocomplete="name" :error-messages="fieldError('name')" />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="form.document_number"
                  label="Número de documento *"
                  hint="Con él la administración confirma que eres residente"
                  persistent-hint
                  :error-messages="fieldError('document_number')"
                />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field v-model="form.phone" label="Teléfono de contacto *" type="tel" autocomplete="tel" :error-messages="fieldError('phone')" />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="form.email"
                  label="Correo (opcional)"
                  type="email"
                  autocomplete="email"
                  :error-messages="fieldError('email')"
                />
              </v-col>
              <v-col cols="12">
                <v-text-field
                  v-model="form.event"
                  label="¿Para qué evento es? *"
                  placeholder="Cumpleaños, reunión familiar, asamblea…"
                  :error-messages="fieldError('event')"
                />
              </v-col>
              <v-col cols="12">
                <v-textarea
                  v-model="form.notes"
                  label="Observaciones (opcional)"
                  placeholder="Si necesitas decorar antes, mesas adicionales, sonido…"
                  rows="3"
                  auto-grow
                />
              </v-col>
              <v-col cols="12">
                <v-checkbox v-model="form.accept_privacy" :error-messages="fieldError('accept_privacy')" hide-details="auto">
                  <template #label>
                    <span>
                      Autorizo el tratamiento de mis datos para gestionar esta reserva, según la
                      <a href="/privacidad" target="_blank" rel="noopener" @click.stop>política de privacidad</a>.
                    </span>
                  </template>
                </v-checkbox>
              </v-col>
            </v-row>
            <v-alert v-if="sendError" type="error" variant="tonal" class="my-3">{{ sendError }}</v-alert>
            <v-btn type="submit" color="primary" size="large" block class="mt-3" :loading="sending">Enviar solicitud</v-btn>
          </v-form>
        </section>
      </template>
    </v-sheet>

    <!-- The code, after sending: what the requester keeps. -->
    <v-dialog v-model="sentDialog" max-width="480">
      <v-card v-if="sent">
        <v-card-title class="text-wrap">Recibimos tu solicitud</v-card-title>
        <v-card-text>
          <p class="mb-3">Guarda este código: con él consultas si la administración aprobó tu reserva.</p>
          <p class="text-h4 font-weight-bold text-center letter-spacing my-4" aria-label="Código de la reserva">{{ sent.code }}</p>
          <RequestStatusCard :reservation="sent" :cancelling="false" hide-cancel />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn color="primary" variant="flat" @click="sentDialog = false">Listo</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ReservationMonth, { type MonthItem } from '@/components/ReservationMonth.vue'
import RequestStatusCard from '@/components/RequestStatusCard.vue'
import {
  reservationsService,
  spokenDay,
  spokenTime,
  type BusySlot,
  type RequesterReservation,
  type ReservationSpace,
} from '@/services/reservationsService'
import { APP_ICON, APP_NAME } from '@/utils/branding'
import { toIsoDate } from '@/utils/dates'
import { errorMessage } from '@/utils/errors'

const route = useRoute()
const router = useRouter()

const typedCode = ref(String(route.params.codigo ?? ''))
const place = ref<{ company: { name: string }; spaces: ReservationSpace[] } | null>(null)
const placeError = ref<string | null>(null)
const loadingPlace = ref(false)

const code = computed(() => String(route.params.codigo ?? '').trim())

const pad = (n: number) => String(n).padStart(2, '0')
const monthOf = (iso: string) => iso.slice(0, 7)
const addDays = (days: number): string => {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + days)
  return toIsoDate(date)
}

const spaceId = ref<number | null>(null)
const space = computed(() => place.value?.spaces.find(candidate => candidate.id === spaceId.value) ?? null)
const firstMonth = computed(() => (space.value ? monthOf(addDays(space.value.lead_days)) : null))
const month = ref(monthOf(toIsoDate(new Date())))
const busy = ref<BusySlot[]>([])
const loadingBusy = ref(false)

const emptyForm = () => ({
  date: null as string | null,
  end_date: null as string | null,
  start_time: null as string | null,
  end_time: null as string | null,
  guests: null as number | null,
  name: '',
  document_number: '',
  phone: '',
  email: '',
  event: '',
  notes: '',
  accept_privacy: false,
})
const form = ref(emptyForm())
const errors = ref<Record<string, string[]>>({})
const sendError = ref<string | null>(null)
const sending = ref(false)
const sent = ref<RequesterReservation | null>(null)
const sentDialog = ref(false)

const statusPanel = ref<string | undefined>(undefined)
const lookupCode = ref('')
const lookupError = ref<string | null>(null)
const lookingUp = ref(false)
const followed = ref<RequesterReservation | null>(null)
const cancelling = ref(false)

const fieldError = (field: string): string[] => errors.value[field] ?? []

const spaceTerms = (candidate: ReservationSpace): string =>
  candidate.booking_unit === 'day'
    ? `Por días${candidate.max_days > 1 ? `, hasta ${candidate.max_days} seguidos` : ''}. Pídelo con ${candidate.lead_days === 1 ? '1 día' : `${candidate.lead_days} días`} de anticipación.`
    : `Por horas, de ${spokenTime(candidate.opens_at)} a ${spokenTime(candidate.closes_at)}, entre ${candidate.min_hours} y ${candidate.max_hours} horas. Pídelo con ${candidate.lead_days === 1 ? '1 día' : `${candidate.lead_days} días`} de anticipación.`

const loadPlace = async () => {
  if (!code.value) return
  loadingPlace.value = true
  placeError.value = null
  try {
    place.value = await reservationsService.publicPlace(code.value)
    const only = place.value.spaces.length === 1 ? place.value.spaces[0] : undefined
    if (only) chooseSpace(only.id)
  } catch (error) {
    place.value = null
    placeError.value = errorMessage(error, 'No pudimos abrir las reservas. Revisa tu conexión e intenta de nuevo.')
  } finally {
    loadingPlace.value = false
  }
}

const openPlace = () => {
  const typed = typedCode.value.trim().toLowerCase()
  if (!typed) {
    placeError.value = 'Escribe el código del lugar.'
    return
  }
  router.push({ name: 'ReservarEspacio', params: { codigo: typed } })
}

const loadBusy = async () => {
  if (!space.value) return
  const [year = 0, number = 0] = month.value.split('-').map(Number)
  const last = new Date(year, number, 0).getDate()
  loadingBusy.value = true
  try {
    busy.value = await reservationsService.availability(code.value, space.value.id, `${month.value}-01`, `${month.value}-${pad(last)}`)
  } catch {
    busy.value = []
  } finally {
    loadingBusy.value = false
  }
}

const chooseSpace = (id: number) => {
  spaceId.value = id
  form.value = { ...emptyForm(), name: form.value.name, document_number: form.value.document_number, phone: form.value.phone, email: form.value.email }
  errors.value = {}
  if (firstMonth.value && month.value < firstMonth.value) month.value = firstMonth.value
  loadBusy()
}

const changeMonth = (next: string) => {
  month.value = next
  loadBusy()
}

/** A day inside the space's days ahead, not taken whole. */
const canChoose = (iso: string): boolean => {
  if (!space.value) return false
  if (iso < addDays(space.value.lead_days) || iso > addDays(space.value.horizon_days)) return false
  if (space.value.booking_unit === 'day') return !busy.value.some(slot => slot.starts_at < `${iso}T24:00` && slot.ends_at > `${iso}T00:00`)
  return true
}

const busyItems = computed<MonthItem[]>(() =>
  busy.value.map((slot, index) => ({
    key: index,
    starts_at: slot.starts_at,
    ends_at: slot.ends_at,
    text: space.value?.booking_unit === 'day' ? (slot.state === 'ocupado' ? 'Ocupado' : 'Solicitado') : slotHours(slot),
    color: slot.state === 'ocupado' ? 'error' : 'warning',
    ariaLabel: `${slot.state === 'ocupado' ? 'Ocupado' : 'Solicitado'}: ${slotHours(slot)}`,
  })),
)

const slotHours = (slot: BusySlot): string =>
  slot.starts_at.slice(11, 16) === '00:00' && slot.ends_at.slice(11, 16) === '00:00'
    ? 'todo el día'
    : `${spokenTime(slot.starts_at.slice(11, 16))} a ${spokenTime(slot.ends_at.slice(11, 16))}`

const busyThatDay = computed(() =>
  form.value.date ? busy.value.filter(slot => slot.starts_at < `${form.value.date}T24:00` && slot.ends_at > `${form.value.date}T00:00`) : [],
)

const chooseDay = (iso: string) => {
  form.value.date = iso
  form.value.end_date = iso
  form.value.start_time = null
  form.value.end_time = null
  errors.value = {}
}

/** Half-hour steps between the space's opening and closing. */
const halfHours = computed(() => {
  if (!space.value) return []
  const [openH = 0, openM = 0] = space.value.opens_at.split(':').map(Number)
  const [closeH = 0, closeM = 0] = space.value.closes_at.split(':').map(Number)
  const steps: string[] = []
  for (let minutes = openH * 60 + openM; minutes <= closeH * 60 + closeM; minutes += 30) {
    steps.push(`${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`)
  }
  return steps
})
const toItems = (times: string[]) => times.map(time => ({ title: spokenTime(time), value: time }))
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
const startTimes = computed(() =>
  toItems(halfHours.value.filter(time => space.value && minutesOf(time) + space.value.min_hours * 60 <= minutesOf(space.value.closes_at))),
)
const endTimes = computed(() => {
  if (!space.value) return []
  const start = form.value.start_time
  return toItems(
    halfHours.value.filter(time =>
      start
        ? minutesOf(time) >= minutesOf(start) + space.value!.min_hours * 60 && minutesOf(time) <= minutesOf(start) + space.value!.max_hours * 60
        : minutesOf(time) > minutesOf(space.value!.opens_at),
    ),
  )
})
const endDays = computed(() => {
  if (!space.value || !form.value.date) return []
  const [year = 0, number = 0, day = 0] = form.value.date.split('-').map(Number)
  return Array.from({ length: space.value.max_days }, (_, i) => {
    const date = new Date(year, number - 1, day + i)
    const iso = toIsoDate(date)
    return { title: spokenDay(iso), value: iso }
  })
})

watch(
  () => form.value.start_time,
  start => {
    if (start && form.value.end_time && !endTimes.value.some(item => item.value === form.value.end_time)) form.value.end_time = null
  },
)

const send = async () => {
  if (!space.value || !form.value.date) return
  errors.value = {}
  sendError.value = null
  sending.value = true
  try {
    const { data } = await reservationsService.request(code.value, {
      space_id: space.value.id,
      date: form.value.date,
      end_date: space.value.booking_unit === 'day' ? form.value.end_date : null,
      start_time: space.value.booking_unit === 'hour' ? form.value.start_time : null,
      end_time: space.value.booking_unit === 'hour' ? form.value.end_time : null,
      name: form.value.name,
      document_number: form.value.document_number,
      phone: form.value.phone,
      email: form.value.email || null,
      guests: form.value.guests,
      event: form.value.event,
      notes: form.value.notes || null,
      accept_privacy: form.value.accept_privacy,
    })
    sent.value = data
    sentDialog.value = true
    lookupCode.value = data.code
    followed.value = data
    form.value = emptyForm()
    loadBusy()
  } catch (error: any) {
    errors.value = error?.response?.data?.errors ?? {}
    // A field error is shown on its field; "date" belongs to the calendar, so it is shown here too.
    sendError.value = Object.keys(errors.value).length === 0 || errors.value.date
      ? errorMessage(error, 'No pudimos enviar la solicitud. Intenta de nuevo.')
      : 'Revisa los campos marcados.'
  } finally {
    sending.value = false
  }
}

const lookup = async () => {
  lookupError.value = null
  if (!lookupCode.value.trim()) {
    lookupError.value = 'Escribe el código que te dimos.'
    return
  }
  lookingUp.value = true
  try {
    followed.value = await reservationsService.status(code.value, lookupCode.value.trim())
  } catch (error) {
    followed.value = null
    lookupError.value = errorMessage(error, 'No encontramos una reserva con ese código.')
  } finally {
    lookingUp.value = false
  }
}

const cancelFollowed = async () => {
  if (!followed.value) return
  cancelling.value = true
  try {
    followed.value = (await reservationsService.cancelOwn(code.value, followed.value.code)).data
    loadBusy()
  } catch (error) {
    lookupError.value = errorMessage(error, 'No pudimos cancelar la reserva. Intenta de nuevo.')
  } finally {
    cancelling.value = false
  }
}

watch(code, () => {
  typedCode.value = code.value
  place.value = null
  spaceId.value = null
  loadPlace()
})

let previousTitle = ''
onMounted(() => {
  previousTitle = document.title
  document.title = `Reservas · ${APP_NAME}`
  loadPlace()
})
onUnmounted(() => {
  document.title = previousTitle
})
</script>

<style scoped>
.code-field {
  min-width: 220px;
}
.letter-spacing {
  letter-spacing: 0.12em;
}
.text-pre-wrap {
  white-space: pre-wrap;
}
</style>
