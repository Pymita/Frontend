<template>
  <!-- Facturación electrónica con Aliaddo: la organización de la empresa en
       Aliaddo (token, ambiente, set de pruebas de la DIAN). Apagada hasta que
       la conexión se prueba; la emisión desde las ventas llega en la fase 3. -->
  <v-card class="pa-4">
    <div class="d-flex flex-wrap align-center ga-2 mb-1">
      <h2 class="text-h6">Facturación electrónica (Aliaddo)</h2>
      <v-spacer />
      <v-chip v-if="settings" :color="settings.enabled ? 'success' : undefined" size="small" variant="tonal">
        {{ settings.enabled ? `Activa · ${modeLabel(settings.mode)}` : 'Apagada' }}
      </v-chip>
    </div>
    <p class="text-body-2 text-medium-emphasis mb-3">
      Cada empresa es una organización en Aliaddo. Genera su token en el
      <a :href="settings?.portal_url ?? 'https://nitro.aliaddo.com'" target="_blank" rel="noopener">portal de Aliaddo</a>
      › Integración › Ver tokens › Generar nuevo token, pégalo aquí y prueba la conexión antes de activarla.
    </p>

    <v-progress-linear v-if="loading" indeterminate class="mb-3" />
    <v-form v-else-if="settings" @submit.prevent="save()">
      <v-row dense>
        <v-col cols="12" md="4">
          <v-select v-model="form.mode" :items="modes" label="Ambiente" hint="Pruebas no tiene efectos legales" persistent-hint />
        </v-col>
        <v-col cols="12" md="8">
          <PasswordField
            v-model="form.token"
            label="Token de la organización"
            :placeholder="settings.has_token ? 'Guardado. Escribe uno nuevo solo para cambiarlo' : 'Pégalo desde Aliaddo'"
            persistent-placeholder
            autocomplete="off"
            hint="Se guarda cifrado y no se vuelve a mostrar"
            persistent-hint
          />
        </v-col>
        <v-col v-if="form.mode === 'Habilitation'" cols="12" md="8">
          <v-text-field
            v-model="form.test_set_id"
            label="ID del set de pruebas de la DIAN"
            hint="Lo asigna la DIAN al habilitar la facturación. Ej: 8bfbe140-05e3-4e54-b516-85dd8a567e12"
            persistent-hint
          />
        </v-col>
        <v-col cols="12">
          <v-switch
            v-model="form.enabled"
            color="primary"
            inset
            hide-details
            label="Activar la facturación electrónica con esta organización"
          />
        </v-col>
      </v-row>
      <v-alert v-if="form.mode === 'Production'" type="warning" variant="tonal" density="compact" class="my-2">
        En producción cada documento tiene efectos legales ante la DIAN. Úsalo solo cuando la empresa haya terminado la habilitación.
      </v-alert>
      <div class="d-flex flex-wrap ga-2 mt-3">
        <LockableButton color="primary" type="submit" :loading="saving">Guardar</LockableButton>
        <v-btn variant="tonal" :disabled="!settings.has_token" :loading="checking" @click="check">Probar conexión</v-btn>
        <v-btn v-if="settings.has_token" variant="text" color="error" :disabled="saving" @click="clearToken">Borrar token</v-btn>
      </div>
      <p class="text-caption text-medium-emphasis mt-2">
        {{ settings.checked_at ? `Última conexión correcta: ${formatDateTime(settings.checked_at)}` : 'La conexión no se ha probado con este token y ambiente.' }}
      </p>
      <v-alert v-if="resolutions" type="info" variant="tonal" density="compact" class="mt-2">
        <template v-if="resolutions.length === 0">La organización aún no tiene resoluciones de la DIAN en Aliaddo.</template>
        <template v-else>
          <div v-for="r in resolutions" :key="r.key">
            Resolución {{ r.number }} · prefijo {{ r.prefix }} · del {{ r.range_from }} al {{ r.range_to }}
            <template v-if="r.valid_until"> · vigente hasta {{ formatDay(r.valid_until) }}</template>
          </div>
        </template>
      </v-alert>
    </v-form>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-2">{{ error }}</v-alert>
    <v-alert v-if="success" type="success" variant="tonal" density="compact" class="mt-2">{{ success }}</v-alert>
  </v-card>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import invoicingService, {
  type DianResolution,
  type ElectronicInvoicingMode,
  type ElectronicInvoicingSettings,
} from '../services/invoicingService'
import { formatDateTime, formatDay } from '@/utils/dates'
import { errorMessage } from '@/utils/errors'
import LockableButton from './LockableButton.vue'
import PasswordField from './PasswordField.vue'

const modes: { value: ElectronicInvoicingMode; title: string }[] = [
  { value: 'Test', title: 'Pruebas' },
  { value: 'Habilitation', title: 'Habilitación (DIAN)' },
  { value: 'Production', title: 'Producción' },
]
const modeLabel = (mode: ElectronicInvoicingMode) => modes.find(m => m.value === mode)?.title ?? mode

const settings = ref<ElectronicInvoicingSettings | null>(null)
const resolutions = ref<DianResolution[] | null>(null)
const form = ref({ mode: 'Test' as ElectronicInvoicingMode, token: '', test_set_id: '', enabled: false })
const loading = ref(true)
const saving = ref(false)
const checking = ref(false)
const error = ref('')
const success = ref('')

const apply = (data: ElectronicInvoicingSettings) => {
  settings.value = data
  form.value = { mode: data.mode, token: '', test_set_id: data.test_set_id ?? '', enabled: data.enabled }
}

const fail = (e: unknown, fallback: string) => {
  success.value = ''
  error.value = errorMessage(e, fallback)
}

const save = async (extra: { clear_token?: boolean } = {}) => {
  error.value = ''
  saving.value = true
  try {
    const { settings: data, message } = await invoicingService.saveElectronic({
      mode: form.value.mode,
      test_set_id: form.value.mode === 'Habilitation' ? form.value.test_set_id.trim() || null : settings.value?.test_set_id ?? null,
      enabled: form.value.enabled,
      ...(form.value.token.trim() ? { token: form.value.token.trim() } : {}),
      ...extra,
    })
    apply(data)
    resolutions.value = null
    success.value = message
  } catch (e) {
    fail(e, 'No fue posible guardar la configuración de facturación electrónica.')
    // The API keeps what was typed, off: show it as it stayed.
    settings.value = await invoicingService.electronic().catch(() => settings.value)
    form.value.enabled = settings.value?.enabled ?? false
  } finally {
    saving.value = false
  }
}

const clearToken = () => save({ clear_token: true })

const check = async () => {
  error.value = ''
  checking.value = true
  try {
    const { settings: data, message } = await invoicingService.checkElectronic()
    apply(data)
    resolutions.value = data.resolutions
    success.value = message
  } catch (e) {
    fail(e, 'No fue posible probar la conexión con Aliaddo.')
  } finally {
    checking.value = false
  }
}

onMounted(async () => {
  try {
    apply(await invoicingService.electronic())
  } catch (e) {
    fail(e, 'No fue posible cargar la configuración de facturación electrónica.')
  } finally {
    loading.value = false
  }
})
</script>
