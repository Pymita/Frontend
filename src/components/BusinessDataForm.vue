<template>
  <v-form ref="formRef">
    <v-row dense>
      <v-col cols="12" md="6">
        <v-text-field v-model="form.legal_name" :rules="[required]">
          <template #label>Nombre o razón social <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
        </v-text-field>
      </v-col>
      <v-col cols="12" md="6">
        <v-text-field v-model="form.trade_name" label="Nombre comercial (opcional)" />
      </v-col>
      <v-col cols="8" md="3">
        <v-text-field
          v-model="form.nit"
          :rules="[required, documentRule('NIT')]"
          hint="Persona natural: tu cédula, que es tu NIT en el RUT"
          persistent-hint
          @blur="tidyNit"
        >
          <template #label>NIT <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
        </v-text-field>
      </v-col>
      <v-col cols="4" md="2">
        <v-text-field
          :model-value="nitDigit ?? ''"
          label="DV"
          readonly
          hint="Lo calcula el sistema"
          persistent-hint
          aria-label="Dígito de verificación del NIT del negocio"
        />
      </v-col>
      <v-col cols="12" md="3">
        <v-select
          v-model="form.tax_regime"
          :items="taxRegimeOptions"
          label="Régimen"
        />
      </v-col>
      <v-col cols="12" md="4">
        <v-text-field v-model="form.phone" :rules="[required]" hint="Puedes poner varios: 3159276091 - 3001571023" persistent-hint>
          <template #label>Teléfonos <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
        </v-text-field>
      </v-col>
      <v-col cols="12" md="6">
        <v-text-field v-model="form.address" :rules="[required]">
          <template #label>Dirección <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
        </v-text-field>
      </v-col>
      <v-col cols="6" md="3">
        <v-text-field v-model="form.city" label="Ciudad" />
      </v-col>
      <v-col cols="6" md="3">
        <v-text-field v-model="form.department" label="Departamento" />
      </v-col>
      <v-col cols="12" md="6">
        <v-text-field v-model="form.email" label="Correo (opcional)" type="email" />
      </v-col>
      <v-col cols="12" md="6">
        <ImageUploader v-model="form.logo_url" folder="companies" label="Logo (opcional)" contain keep-previous :upload="uploadLogo" />
        <p class="text-caption text-medium-emphasis mt-1">
          Sale en el encabezado de cada documento y arriba en la tirilla. Guarda los datos del negocio para usarlo.
        </p>
      </v-col>
      <v-col cols="12">
        <v-textarea
          v-model="form.document_notes"
          :label="notesLabel"
          placeholder="Ej.: Favor consignar en Cta ahorros 37342931449 Bancolombia a nombre de…"
          hint="Salen en las observaciones de cada factura y cuenta de cobro"
          persistent-hint
          rows="2"
          auto-grow
        />
      </v-col>
      <slot />
    </v-row>
  </v-form>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import ImageUploader from './ImageUploader.vue'
import type { BusinessForm } from '../services/billingService'
import { options, taxRegimeLabels } from '../utils/labels'
import { customerVerificationDigit, documentProblem, documentRule, normalizeDocument } from '../utils/validation'

/**
 * The header every document prints: Configuración › Datos del negocio, and
 * Datos de Servify in Plataforma › Cobros. The default slot adds fields.
 */
const form = defineModel<BusinessForm>({ required: true })

withDefaults(defineProps<{
  notesLabel?: string
  /** Where the logo goes when it is not the signed-in user's company */
  uploadLogo?: (file: File) => Promise<string>
}>(), { notesLabel: 'Observaciones de los documentos' })

const formRef = ref<any>(null)
const required = (v: string | null | undefined) => !!(v && String(v).trim()) || 'Este campo es obligatorio'
const taxRegimeOptions = options(taxRegimeLabels)
// Live, as the customer forms show it; the API computes the one every document prints.
const nitDigit = computed(() => customerVerificationDigit('NIT', normalizeDocument(form.value.nit, 'NIT')))
const tidyNit = () => {
  if (!documentProblem(form.value.nit, 'NIT')) {
    form.value.nit = normalizeDocument(form.value.nit, 'NIT')
  }
}

defineExpose({ validate: () => formRef.value.validate() as Promise<{ valid: boolean }> })
</script>
