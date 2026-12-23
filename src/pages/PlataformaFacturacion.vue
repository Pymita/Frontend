<template>
  <!-- The tenant's own page, as Servify (12.1). -->
  <template v-if="configured">
    <FacturacionAutomatica v-if="route.meta.module === 'billing'" />
    <Cartera v-else />
  </template>

  <v-container v-else fluid>
    <div class="d-flex align-center mb-4">
      <v-icon size="40" class="mr-3" color="primary">{{ route.meta.module === 'billing' ? 'mdi-calendar-sync' : 'mdi-wallet' }}</v-icon>
      <h1 class="text-h4">{{ route.meta.module === 'billing' ? 'Facturación automática' : 'Cartera' }}</h1>
    </div>

    <v-progress-linear v-if="loading" indeterminate color="primary" />

    <v-alert v-else-if="loadError" type="error" variant="tonal">
      {{ loadError }}
      <template #append>
        <v-btn variant="text" @click="load">Reintentar</v-btn>
      </template>
    </v-alert>

    <!-- Nothing to issue with yet: Cobros asks for Servify's data. -->
    <v-card v-else max-width="640">
      <v-card-title class="text-wrap">Primero completa los datos de Servify</v-card-title>
      <v-card-text>
        <p class="text-body-2 mb-4">
          Son el nombre, el NIT o la cédula y las cuentas que salen en cada cuenta de cobro. Se llenan una sola vez, en Cobros.
        </p>
        <v-btn color="primary" variant="flat" to="/plataforma/cobros">Ir a Cobros</v-btn>
      </v-card-text>
    </v-card>
  </v-container>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import FacturacionAutomatica from './FacturacionAutomatica.vue'
import Cartera from './Cartera.vue'
import platformService from '../services/platformService'
import { errorMessage } from '../utils/errors'

const route = useRoute()
const configured = ref(false)
const loading = ref(true)
const loadError = ref('')

const load = async () => {
  loading.value = true
  loadError.value = ''
  try {
    configured.value = (await platformService.getIssuer()).configured
  } catch (error) {
    loadError.value = errorMessage(error, 'No fue posible cargar los datos de Servify. Inténtalo de nuevo.')
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>
