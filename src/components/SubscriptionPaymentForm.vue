<template>
  <v-form @submit.prevent="save">
    <v-row dense>
      <v-col cols="6">
        <MoneyField v-model="form.amount" label="Monto (COP)" empty-as-zero />
      </v-col>
      <v-col cols="6">
        <v-text-field v-model.number="form.months" label="Meses que cubre" type="number" min="1" max="24" />
      </v-col>
      <v-col cols="12" sm="6">
        <v-select v-model="form.method" label="Método" :items="methodOptions" />
      </v-col>
      <v-col cols="12" sm="6">
        <DateField v-model="form.paid_at" label="Fecha del pago" :max="todayIso()" />
      </v-col>
      <v-col cols="12">
        <v-text-field v-model="form.reference" label="Referencia (opcional)" />
      </v-col>
    </v-row>

    <!-- With its cuenta de cobro and its recibo de caja, counted once (12.1) -->
    <template v-if="issues && hasDocument">
      <p class="text-caption text-medium-emphasis mb-1">
        Debe {{ money(balance) }}. El pago sale con recibo de caja; si paga más de lo que debe, primero se genera la cuenta de
        cobro de los meses que paga.
      </p>
      <v-checkbox v-model="alreadyInCartera" density="compact" hide-details label="Ese abono ya lo registré en Cartera" class="mb-2" />
      <v-text-field
        v-if="alreadyInCartera"
        v-model.number="form.receipt_number"
        type="number"
        min="1"
        prefix="RC-"
        label="Recibo de caja de ese abono"
        class="mb-2"
      />
    </template>
    <v-alert v-else-if="issues" type="info" variant="tonal" density="compact" class="mb-2">
      Le falta el NIT o la cédula: el pago queda en Ventas, pero sin cuenta de cobro ni recibo.
      <router-link v-if="route.path !== '/plataforma/cobros'" to="/plataforma/cobros">Complétalo en Cobros</router-link>
    </v-alert>

    <!-- Pago distinto al acuerdo: el motivo es obligatorio y queda escrito -->
    <template v-if="differs">
      <v-alert type="warning" variant="tonal" density="compact" class="mb-2">
        El valor acordado es {{ money(expected) }} por {{ form.months }} mes(es). Indica el motivo de la diferencia.
      </v-alert>
      <v-textarea v-model="form.discrepancy_reason" rows="2" class="mb-2">
        <template #label>
          Motivo de la diferencia <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
        </template>
      </v-textarea>
    </template>

    <v-btn type="submit" color="primary" block :loading="saving" :disabled="!ready">
      <v-icon start>mdi-cash-check</v-icon>
      Registrar pago y extender periodo
    </v-btn>
  </v-form>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import DateField from './DateField.vue'
import MoneyField from './MoneyField.vue'
import platformService from '../services/platformService'
import { todayIso } from '../utils/dates'
import { errorMessage } from '../utils/errors'
import { money } from '../utils/money'

/** The payment of a company's monthly fee: the same in Empresas and in Cobros. */
const props = defineProps<{
  companyId: number
  monthlyPrice: number | null
  /** What it owes in Cartera */
  balance: number
  /** Datos de Servify is filled in: payments go out with their documents */
  issues: boolean
  /** It has a NIT or cédula to issue them to */
  hasDocument: boolean
}>()

const emit = defineEmits<{ saved: [message: string]; error: [message: string] }>()

const route = useRoute()

const methodOptions = [
  { title: 'Transferencia', value: 'transfer' },
  { title: 'Efectivo', value: 'cash' },
  { title: 'Pasarela', value: 'gateway' },
  { title: 'Otro', value: 'other' },
] as const

// It starts from what it owes: two unpaid months are two months' payment.
const price = computed(() => (props.monthlyPrice && props.monthlyPrice > 0 ? props.monthlyPrice : null))
const owedMonths = price.value && props.balance > 0 ? Math.max(1, Math.round(props.balance / price.value)) : 1
const form = ref({
  amount: props.balance > 0 ? props.balance : price.value ?? 0,
  months: owedMonths,
  method: 'transfer' as 'transfer' | 'cash' | 'gateway' | 'other',
  reference: '',
  discrepancy_reason: '',
  paid_at: todayIso(),
  receipt_number: null as number | null,
})
const alreadyInCartera = ref(false)
const saving = ref(false)

const agreed = (months: number): number | null => (price.value === null ? null : price.value * (months || 1))
// Pago vs. acuerdo: si el monto no es precio × meses, se exige motivo.
const expected = computed(() => agreed(form.value.months))
const differs = computed(
  () => expected.value !== null && form.value.amount > 0 && Math.abs(form.value.amount - expected.value) > 0.01,
)
const ready = computed(() =>
  form.value.amount > 0
  && form.value.months >= 1
  && !!form.value.paid_at
  && (!differs.value || !!form.value.discrepancy_reason.trim())
  && (!alreadyInCartera.value || !!form.value.receipt_number),
)

// More months, their price: only while the amount is still the agreed one.
watch(() => form.value.months, (months, before) => {
  const next = agreed(months)
  if (next !== null && form.value.amount === agreed(before)) form.value.amount = next
})

const save = async () => {
  if (!ready.value || saving.value) return
  saving.value = true
  const billing = !props.issues || !props.hasDocument ? 'none' : alreadyInCartera.value ? 'receipt' : 'abono'
  try {
    const { message, payment } = await platformService.registerPayment(props.companyId, {
      amount: form.value.amount,
      months: form.value.months,
      method: form.value.method,
      reference: form.value.reference || undefined,
      paid_at: form.value.paid_at,
      discrepancy_reason: differs.value ? form.value.discrepancy_reason.trim() : undefined,
      billing,
      receipt_number: billing === 'receipt' ? form.value.receipt_number ?? undefined : undefined,
    })
    // The API names the recibo de caja when the payment went out with one.
    emit('saved', payment.billing_receipt_number ? message : 'Pago registrado y periodo extendido')
  } catch (error) {
    emit('error', errorMessage(error, 'No fue posible registrar el pago. Inténtalo de nuevo.'))
  } finally {
    saving.value = false
  }
}
</script>
