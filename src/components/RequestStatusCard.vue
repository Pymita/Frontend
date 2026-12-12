<template>
  <!-- A request as its requester reads it with the code: its status, when and what, and the
       administration's note when it was rejected or cancelled. -->
  <v-card variant="outlined" class="mt-3" :aria-label="`Reserva ${reservation.code}`">
    <v-card-text>
      <div class="d-flex align-center flex-wrap ga-2 mb-2">
        <v-chip :color="RESERVATION_STATUS_COLORS[reservation.status]" variant="flat" size="small">
          {{ RESERVATION_STATUS_LABELS[reservation.status] }}
        </v-chip>
        <span class="text-body-2 text-medium-emphasis">Código {{ reservation.code }}</span>
      </div>
      <p class="text-body-1 mb-1">
        <strong>{{ reservation.space }}</strong>, {{ spokenWindow(reservation.starts_at, reservation.ends_at) }}
      </p>
      <p class="text-body-2 mb-1">
        A nombre de {{ reservation.name }}{{ reservation.guests ? `, ${reservation.guests} personas` : '' }}{{ reservation.event ? ` · ${reservation.event}` : '' }}
      </p>
      <p class="text-body-2 text-medium-emphasis mb-0">{{ explanation }}</p>
      <p v-if="reservation.decision_note" class="text-body-2 mt-2 mb-0">
        <strong>Nota de la administración:</strong> {{ reservation.decision_note }}
      </p>
    </v-card-text>
    <v-card-actions v-if="reservation.can_cancel && !hideCancel">
      <v-spacer />
      <v-btn color="error" variant="text" :loading="cancelling" @click="$emit('cancel')">Cancelar mi reserva</v-btn>
    </v-card-actions>
  </v-card>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  RESERVATION_STATUS_COLORS,
  RESERVATION_STATUS_LABELS,
  spokenWindow,
  type RequesterReservation,
} from '@/services/reservationsService'

const props = defineProps<{ reservation: RequesterReservation; cancelling: boolean; hideCancel?: boolean }>()
defineEmits<{ cancel: [] }>()

const explanation = computed(() => {
  switch (props.reservation.status) {
    case 'pending':
      return 'La administración la está revisando. Consulta de nuevo con tu código.'
    case 'approved':
      return 'Tu reserva está aprobada: el espacio es tuyo en ese horario.'
    case 'rejected':
      return 'La administración no aprobó esta solicitud.'
    default:
      return 'Esta reserva está cancelada: el espacio quedó libre.'
  }
})
</script>
