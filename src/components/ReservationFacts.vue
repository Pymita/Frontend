<template>
  <!-- Who asked and for what: the staff's view of a booking (Reservas). -->
  <dl class="facts text-body-2">
    <dt>A nombre de</dt>
    <dd>
      {{ reservation.name }}
      <v-chip v-if="reservation.customer" size="x-small" color="success" variant="tonal" class="ml-1">
        Cliente registrado: {{ reservation.customer.name }}
      </v-chip>
      <v-chip v-else-if="reservation.kind === 'booking' && reservation.source === 'public'" size="x-small" color="warning" variant="tonal" class="ml-1">
        Documento no registrado
      </v-chip>
    </dd>
    <template v-if="reservation.document_number">
      <dt>Documento</dt>
      <dd>{{ reservation.document_number }}</dd>
    </template>
    <template v-if="reservation.phone">
      <dt>Teléfono</dt>
      <dd>
        <a :href="`tel:${reservation.phone}`">{{ reservation.phone }}</a>
      </dd>
    </template>
    <template v-if="reservation.email">
      <dt>Correo</dt>
      <dd>{{ reservation.email }}</dd>
    </template>
    <template v-if="reservation.guests">
      <dt>Personas</dt>
      <dd>{{ reservation.guests }}</dd>
    </template>
    <template v-if="reservation.event">
      <dt>Evento</dt>
      <dd>{{ reservation.event }}</dd>
    </template>
    <template v-if="reservation.notes">
      <dt>Observaciones</dt>
      <dd class="pre-wrap">{{ reservation.notes }}</dd>
    </template>
    <dt>Origen</dt>
    <dd>{{ reservation.source === 'public' ? 'Página pública' : 'Creada por la administración' }} · código {{ reservation.code }}</dd>
    <template v-if="reservation.decided_by && reservation.status !== 'pending'">
      <dt>Decidió</dt>
      <dd>{{ reservation.decided_by }}{{ reservation.decided_at ? `, ${formatDateTime(reservation.decided_at)}` : '' }}</dd>
    </template>
    <template v-if="reservation.decision_note">
      <dt>Nota</dt>
      <dd>{{ reservation.decision_note }}</dd>
    </template>
  </dl>
</template>

<script setup lang="ts">
import type { Reservation } from '@/services/reservationsService'
import { formatDateTime } from '@/utils/dates'

defineProps<{ reservation: Reservation }>()
</script>

<style scoped>
.facts {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 4px 12px;
  margin: 0;
}
.facts dt {
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.facts dd {
  margin: 0;
}
.pre-wrap {
  white-space: pre-wrap;
}
</style>
