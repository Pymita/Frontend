<template>
  <!-- A vehicle's SOAT and oil change alerts, as chips. -->
  <div v-if="alerts.length" class="d-flex flex-wrap ga-1">
    <v-chip
      v-for="alert in alerts"
      :key="alert.type"
      size="small"
      variant="tonal"
      :color="alert.overdue ? 'error' : 'warning'"
      :prepend-icon="alert.type === 'soat' ? 'mdi-shield-car' : 'mdi-oil'"
      class="alert-chip"
    >
      {{ alert.message }}
    </v-chip>
  </div>
</template>

<script setup lang="ts">
import type { VehicleAlert } from '@/services/workshopService'

defineProps<{ alerts: VehicleAlert[] }>()
</script>

<style scoped>
/* The whole message on a phone: it wraps instead of being cut. */
.alert-chip {
  height: auto;
  min-height: 24px;
  white-space: normal;
}
</style>
