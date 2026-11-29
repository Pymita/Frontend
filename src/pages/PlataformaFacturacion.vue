<template>
  <!-- The tenant's own page, as the platform's billing company (12.1). -->
  <template v-if="biller">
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

    <!-- No billing company yet: the platform still works, and one step sets it. -->
    <v-card v-else max-width="640">
      <v-card-title class="text-wrap">Elige con qué empresa facturas la plataforma</v-card-title>
      <v-card-text>
        <p class="text-body-2 mb-4">
          Las cuentas de cobro y los recibos de caja salen con el nombre, el NIT y la numeración de una empresa tuya
          con Facturación automática. Cada empresa de la plataforma queda como cliente suyo y aquí ves su cuota,
          lo que debe y sus abonos.
        </p>
        <template v-if="candidates.length">
          <v-select
            v-model="chosen"
            :items="candidates"
            item-title="name"
            item-value="id"
            label="Empresa que factura"
            density="compact"
          />
          <v-btn color="primary" variant="flat" :disabled="!chosen" :loading="saving" @click="choose">
            Facturar con esta empresa
          </v-btn>
        </template>
        <p v-else class="text-body-2">
          Ninguna empresa tiene Facturación automática. Crea la tuya en
          <router-link to="/plataforma">Empresas</router-link> con el tipo "Cobro mensual" y vuelve aquí.
        </p>
      </v-card-text>
    </v-card>

    <v-snackbar v-model="snackbar.show" :color="snackbar.color">{{ snackbar.text }}</v-snackbar>
  </v-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import FacturacionAutomatica from './FacturacionAutomatica.vue'
import Cartera from './Cartera.vue'
import platformService from '../services/platformService'
import type { PlatformCompany } from '../types/platform'
import { errorMessage } from '../utils/errors'

const route = useRoute()
const companies = ref<PlatformCompany[]>([])
const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const chosen = ref<number | null>(null)
const snackbar = ref({ show: false, text: '', color: 'success' })

const biller = computed(() => companies.value.find(company => company.is_platform_biller) ?? null)
// The same rule as the API's mark: a real company with Facturación automática.
const candidates = computed(() =>
  companies.value.filter(company => !company.is_template && company.modules.includes('recurring_billing')),
)

const load = async () => {
  loading.value = true
  loadError.value = ''
  try {
    companies.value = await platformService.listCompanies()
    if (candidates.value.length === 1) chosen.value = candidates.value[0]!.id
  } catch (error) {
    loadError.value = errorMessage(error, 'No fue posible cargar las empresas. Inténtalo de nuevo.')
  } finally {
    loading.value = false
  }
}

const choose = async () => {
  if (!chosen.value) return
  saving.value = true
  try {
    await platformService.updateCompany(chosen.value, { is_platform_biller: true })
    await load()
  } catch (error) {
    snackbar.value = { show: true, text: errorMessage(error, 'No fue posible elegir la empresa. Inténtalo de nuevo.'), color: 'error' }
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>
