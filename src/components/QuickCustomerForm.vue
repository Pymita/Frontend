<template>
  <v-card variant="outlined" class="pa-3">
    <v-form ref="formRef" @submit.prevent="create">
      <div class="text-subtitle-2 mb-2">Nuevo cliente</div>
      <v-row dense>
        <v-col cols="12" sm="5">
          <v-select v-model="form.document_type" :items="options(customerDocumentTypeLabels)" label="Tipo de documento" density="compact" />
        </v-col>
        <v-col cols="12" sm="7">
          <v-text-field
            v-model="form.document_number"
            label="Número de documento"
            density="compact"
            :rules="[filled('Escribe el número de documento'), documentRule(form.document_type)]"
          />
        </v-col>
        <v-col cols="12" sm="7">
          <v-text-field v-model="form.name" label="Nombre" density="compact" :rules="[filled('Escribe el nombre del cliente')]" />
        </v-col>
        <v-col cols="12" sm="5">
          <v-text-field v-model="form.phone" label="Teléfono (opcional)" density="compact" />
        </v-col>
      </v-row>
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-2">{{ error }}</v-alert>
      <div class="d-flex justify-end ga-2">
        <v-btn variant="text" @click="emit('cancel')">Cancelar</v-btn>
        <v-btn type="submit" color="primary" variant="tonal" :loading="saving">Crear cliente</v-btn>
      </div>
    </v-form>
  </v-card>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { billingService, type CustomerLookup } from '@/services/billingService'
import { errorMessage } from '@/utils/errors'
import { customerDocumentTypeLabels, options } from '@/utils/labels'
import { documentRule } from '@/utils/validation'

/**
 * A customer registered on the spot (`POST /customers/quick`): whoever
 * receives a vehicle registers its owner without leaving the form.
 */
const emit = defineEmits<{ created: [customer: CustomerLookup]; cancel: [] }>()

const form = ref({ document_type: 'CC', document_number: '', name: '', phone: '' })
const formRef = ref<any>(null)
const saving = ref(false)
const error = ref('')
const filled = (message: string) => (value: string | null) => !!value?.trim() || message

const create = async () => {
  const { valid } = await formRef.value.validate()
  if (!valid) return
  saving.value = true
  error.value = ''
  try {
    const { data } = await billingService.quickCreateCustomer({
      ...form.value,
      name: form.value.name.trim(),
      phone: form.value.phone.trim() || undefined,
    })
    emit('created', data)
  } catch (failure) {
    error.value = errorMessage(failure, 'No fue posible crear el cliente. Inténtalo de nuevo.')
  } finally {
    saving.value = false
  }
}
</script>
