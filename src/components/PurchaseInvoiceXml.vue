<template>
  <!-- La factura electrónica del proveedor: su XML llena la compra (FC) y queda con ella. -->
  <div role="group" aria-label="Factura electrónica del proveedor" class="mb-3">
    <template v-if="invoice">
      <v-alert type="info" variant="tonal" density="compact" icon="mdi-file-xml-box">
        <div class="font-weight-medium">
          Factura electrónica {{ invoice.number }} de {{ issuerName }}
        </div>
        <div class="text-caption text-break">
          NIT {{ issuerNit }} · {{ formatDay(invoice.issued_at) }} · Total {{ money(total) }}
        </div>
        <div class="text-caption text-break">CUFE {{ invoice.cufe }}</div>
        <ul v-if="warnings.length" class="text-caption mt-1 pl-4">
          <li v-for="warning in warnings" :key="warning">{{ warning }}</li>
        </ul>
        <template #append>
          <v-btn
            v-if="registered"
            size="small"
            variant="text"
            prepend-icon="mdi-download"
            :loading="downloading"
            @click="download"
          >
            Descargar XML
          </v-btn>
          <v-btn
            v-else
            size="small"
            variant="text"
            prepend-icon="mdi-close"
            aria-label="Quitar la factura electrónica"
            @click="emit('clear')"
          >
            Quitar
          </v-btn>
        </template>
      </v-alert>
    </template>
    <div v-else-if="canUpload" class="d-flex flex-wrap align-center ga-2">
      <v-btn
        variant="tonal"
        color="primary"
        prepend-icon="mdi-file-upload-outline"
        :loading="reading"
        @click="input?.click()"
      >
        Cargar XML de factura electrónica
      </v-btn>
      <span class="text-caption text-medium-emphasis">
        Opcional. El XML o el ZIP que te envió el proveedor llena el proveedor, el número, la fecha y los productos.
      </span>
      <input
        ref="input"
        type="file"
        accept=".xml,.zip,text/xml,application/xml,application/zip"
        class="d-none"
        data-testid="purchase-invoice-file"
        @change="read"
      >
    </div>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-2">{{ error }}</v-alert>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import kardexService, { type ElectronicInvoiceSummary, type PurchaseInvoicePreview } from '../services/kardexService'
import { money } from '@/utils/money'
import { formatDay } from '@/utils/dates'
import { errorMessage } from '@/utils/errors'

const props = defineProps<{
  /** The XML just read (a draft) or the one a registered purchase keeps */
  invoice: PurchaseInvoicePreview | ElectronicInvoiceSummary | null
  /** A new purchase takes an XML; a registered one only shows its own */
  canUpload: boolean
}>()

const emit = defineEmits<{
  loaded: [preview: PurchaseInvoicePreview]
  clear: []
}>()

const input = ref<HTMLInputElement | null>(null)
const reading = ref(false)
const downloading = ref(false)
const error = ref('')

const registered = computed(() => !!props.invoice && 'id' in props.invoice)
const issuerName = computed(() => (props.invoice && 'issuer' in props.invoice ? props.invoice.issuer.name : (props.invoice as ElectronicInvoiceSummary | null)?.issuer_name ?? ''))
const issuerNit = computed(() => (props.invoice && 'issuer' in props.invoice ? props.invoice.issuer.nit : (props.invoice as ElectronicInvoiceSummary | null)?.issuer_nit ?? ''))
const total = computed(() => (props.invoice && 'totals' in props.invoice ? props.invoice.totals.total : (props.invoice as ElectronicInvoiceSummary | null)?.total ?? 0))
const warnings = computed(() => (props.invoice && 'warnings' in props.invoice ? props.invoice.warnings : []))

const read = async (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  // The same file chosen again after "Quitar" must fire again.
  target.value = ''
  if (!file) return
  error.value = ''
  reading.value = true
  try {
    emit('loaded', await kardexService.previewPurchaseInvoice(file))
  } catch (e) {
    error.value = errorMessage(e, 'No fue posible leer el XML. Revisa que sea la factura electrónica del proveedor.')
  } finally {
    reading.value = false
  }
}

const download = async () => {
  if (!props.invoice || !('id' in props.invoice)) return
  downloading.value = true
  try {
    await kardexService.downloadPurchaseInvoiceXml(props.invoice)
  } catch (e) {
    error.value = errorMessage(e, 'No fue posible descargar el XML.')
  } finally {
    downloading.value = false
  }
}
</script>
