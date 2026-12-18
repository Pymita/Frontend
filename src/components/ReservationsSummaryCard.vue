<template>
  <!-- Inicio: the days the spaces are taken in the next two weeks, by space and zone,
       and the requests waiting for an answer (Reservas). -->
  <v-card class="mb-4" aria-labelledby="reservas-inicio">
    <v-card-title id="reservas-inicio" class="d-flex align-center flex-wrap ga-2">
      <v-icon>mdi-calendar-check</v-icon>
      Reservas de los próximos 14 días
      <v-spacer />
      <v-btn v-if="pending > 0" color="warning" variant="flat" size="small" to="/reservas">
        {{ pending === 1 ? '1 solicitud por responder' : `${pending} solicitudes por responder` }}
      </v-btn>
      <v-btn variant="text" size="small" to="/reservas">Ver calendario</v-btn>
    </v-card-title>
    <v-card-text>
      <v-progress-linear v-if="loading" indeterminate color="primary" />
      <p v-else-if="days.length === 0" class="text-body-2 text-medium-emphasis mb-0">Ningún espacio está ocupado en estos días.</p>
      <div v-else class="d-flex flex-column ga-3">
        <div v-for="day in days" :key="day.iso">
          <div class="text-subtitle-2">{{ upperFirst(spokenDay(day.iso)) }}</div>
          <div class="d-flex flex-wrap ga-1 mt-1">
            <v-chip
              v-for="item in day.items"
              :key="item.id"
              size="small"
              :color="item.kind === 'block' ? 'secondary' : RESERVATION_STATUS_COLORS[item.status]"
              variant="tonal"
            >
              {{ chipText(item) }}
            </v-chip>
          </div>
        </div>
      </div>
    </v-card-text>
  </v-card>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RESERVATION_STATUS_COLORS, RESERVATIONS_CHANGES, reservationsService, spokenDay, spokenTime, upperFirst, type Reservation } from '@/services/reservationsService'
import { useChangeMarker } from '@/composables/useLiveRefresh'
import { toIsoDate } from '@/utils/dates'

const loading = ref(true)
const reservations = ref<Reservation[]>([])
const pending = ref(0)

const isoIn = (days: number): string => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return toIsoDate(date)
}

const days = computed(() => {
  const result: { iso: string; items: Reservation[] }[] = []
  for (let i = 0; i < 14; i++) {
    const iso = isoIn(i)
    const items = reservations.value.filter(
      item =>
        (item.kind === 'block' || item.status === 'approved' || item.status === 'pending') &&
        item.starts_at < `${iso}T24:00` &&
        item.ends_at > `${iso}T00:00`,
    )
    if (items.length) result.push({ iso, items })
  }
  return result
})

const chipText = (item: Reservation): string => {
  const place = item.space?.zone ? `${item.space.name} (${item.space.zone})` : item.space?.name ?? ''
  const whole = item.starts_at.slice(11, 16) === '00:00' && item.ends_at.slice(11, 16) === '00:00'
  const hours = whole ? 'todo el día' : `${spokenTime(item.starts_at.slice(11, 16))} a ${spokenTime(item.ends_at.slice(11, 16))}`
  const who = item.kind === 'block' ? 'bloqueado' : item.status === 'pending' ? `${item.name}, por aprobar` : item.name
  return `${place}: ${hours} · ${who}`
}

const load = async () => {
  try {
    const { data, pending: count } = await reservationsService.list({ from: isoIn(0), to: isoIn(13) })
    reservations.value = data
    pending.value = count
  } catch {
    // Only a summary: Reservas shows the error when opened.
  } finally {
    loading.value = false
  }
}

onMounted(load)
// A request from the public page shows up without leaving and coming back.
useChangeMarker(RESERVATIONS_CHANGES, () => load(), 15000)
</script>
