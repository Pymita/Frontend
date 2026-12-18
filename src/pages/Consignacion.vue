<template>
  <v-container fluid>
    <div class="d-flex flex-wrap justify-space-between align-center ga-4 mb-4">
      <div>
        <h1 class="text-h4">Consignación</h1>
        <p class="text-body-1 text-medium-emphasis">
          Mercancía que tus proveedores te dejan: sigue siendo suya y solo les pagas lo que vendes.
        </p>
      </div>
      <LockableButton icon="mdi-truck-delivery-outline" color="primary" size="large" @click="openDocument('receive')">
        Recibir mercancía
      </LockableButton>
    </div>

    <div v-if="loading" class="text-center py-8">
      <v-progress-circular indeterminate color="primary" />
    </div>

    <v-alert v-else-if="consignors.length === 0" type="info" variant="tonal" class="mb-4">
      Todavía no tienes mercancía en consignación. Cuando un proveedor te deje productos, regístralos con
      «Recibir mercancía» al precio que pactaron: se venden como cualquier producto y al final liquidas lo vendido.
      Si el producto no existe, créalo antes en Productos, sin saldo inicial.
    </v-alert>

    <v-row v-else>
      <!-- Each consignor is a "bodega" of the merchandise that is theirs. -->
      <v-col cols="12" md="4">
        <v-card variant="outlined">
          <v-card-title class="text-subtitle-1">Proveedores en consignación</v-card-title>
          <v-list density="comfortable" aria-label="Proveedores en consignación" class="py-0">
            <v-list-item
              v-for="consignor in consignors"
              :key="consignor.id"
              :active="selectedId === consignor.id"
              color="primary"
              :title="consignor.name"
              @click="select(consignor.id)"
            >
              <v-list-item-subtitle>
                {{ productsCount(consignor.products_count) }} · Por liquidar {{ money(consignor.pending_value) }}
              </v-list-item-subtitle>
              <template #append>
                <v-chip v-if="consignor.unpaid_total > 0" size="small" color="warning" variant="tonal">
                  Por pagar {{ money(consignor.unpaid_total) }}
                </v-chip>
              </template>
            </v-list-item>
          </v-list>
        </v-card>
      </v-col>

      <v-col cols="12" md="8">
        <v-card v-if="detail" variant="outlined">
          <v-card-title class="d-flex flex-wrap align-center ga-2">
            <span class="text-h6 text-wrap">{{ detail.supplier.name }}</span>
            <span v-if="detail.supplier.document_number" class="text-body-2 text-medium-emphasis">
              NIT {{ detail.supplier.document_number }}{{ detail.supplier.verification_digit ? `-${detail.supplier.verification_digit}` : '' }}
            </span>
          </v-card-title>
          <v-card-text>
            <div class="d-flex flex-wrap ga-2 mb-4">
              <LockableButton icon="mdi-truck-delivery-outline" color="primary" variant="tonal" @click="openDocument('receive', detail.supplier.id)">
                Recibir
              </LockableButton>
              <LockableButton icon="mdi-keyboard-return" variant="tonal" :disabled="!hasStock" @click="openDocument('return', detail.supplier.id)">
                Devolver
              </LockableButton>
              <LockableButton icon="mdi-cash-check" variant="tonal" color="success" :disabled="detail.pending.length === 0" @click="openSettle">
                Liquidar ventas
              </LockableButton>
            </div>

            <v-row dense class="mb-2">
              <v-col cols="12" sm="4">
                <div class="text-caption text-medium-emphasis">En existencia (del proveedor)</div>
                <div class="text-h6">{{ money(stockValue) }}</div>
              </v-col>
              <v-col cols="12" sm="4">
                <div class="text-caption text-medium-emphasis">Vendido sin liquidar</div>
                <div class="text-h6">{{ money(detail.pending_value) }}</div>
              </v-col>
              <v-col cols="12" sm="4">
                <div class="text-caption text-medium-emphasis">Liquidaciones por pagar</div>
                <div class="text-h6">{{ money(unpaidTotal) }}</div>
              </v-col>
            </v-row>

            <v-tabs v-model="tab" color="primary" show-arrows class="mb-2">
              <v-tab value="products">Productos</v-tab>
              <v-tab value="settlements">Liquidaciones</v-tab>
              <v-tab value="documents">Entradas y devoluciones</v-tab>
            </v-tabs>

            <v-window v-model="tab">
              <v-window-item value="products">
                <v-table density="compact">
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th class="text-right">Existencia</th>
                      <th class="text-right">Precio pactado</th>
                      <th class="text-right">Valor</th>
                      <th class="text-right">Vendido sin liquidar</th>
                      <th><span class="d-sr-only">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="product in detail.products" :key="product.id">
                      <td>{{ product.name }}</td>
                      <td class="text-right">{{ units(product.stock, product.unit) }}</td>
                      <td class="text-right">{{ money(product.unit_cost) }}</td>
                      <td class="text-right">{{ money(product.stock_value) }}</td>
                      <td class="text-right">{{ product.pending_quantity ? units(product.pending_quantity, product.unit) : '—' }}</td>
                      <td class="text-right">
                        <v-btn
                          icon="mdi-link-variant-off"
                          variant="text"
                          size="small"
                          :aria-label="`Quitar ${product.name} de la consignación`"
                          @click="releaseTarget = product"
                        />
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </v-window-item>

              <v-window-item value="settlements">
                <p v-if="detail.settlements.length === 0" class="text-body-2 text-medium-emphasis py-4">
                  Aún no hay liquidaciones con este proveedor.
                </p>
                <v-table v-else density="compact">
                  <thead>
                    <tr>
                      <th>No.</th>
                      <th>Ventas hasta</th>
                      <th class="text-right">Total</th>
                      <th>Estado</th>
                      <th><span class="d-sr-only">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="settlement in detail.settlements" :key="settlement.id">
                      <td>{{ settlement.label }}</td>
                      <td>{{ formatDay(settlement.cut_off) }}</td>
                      <td class="text-right">{{ money(settlement.total) }}</td>
                      <td>
                        <v-chip size="small" variant="tonal" :color="SETTLEMENT_STATUS_COLORS[settlement.status]">
                          {{ statusText(settlement) }}
                        </v-chip>
                      </td>
                      <td class="text-right">
                        <v-btn size="small" variant="text" color="primary" :aria-label="`Ver la liquidación ${settlement.label}`" @click="openSettlement(settlement.id)">
                          Ver
                        </v-btn>
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </v-window-item>

              <v-window-item value="documents">
                <p v-if="detail.documents.length === 0" class="text-body-2 text-medium-emphasis py-4">
                  Sin entradas ni devoluciones.
                </p>
                <v-table v-else density="compact">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Documento</th>
                      <th>Referencia</th>
                      <th>Productos</th>
                      <th class="text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="document in detail.documents" :key="document.batch ?? document.moved_at">
                      <td>{{ formatDay(document.moved_at) }}</td>
                      <td>{{ document.code }} · {{ document.name }}</td>
                      <td>{{ document.reference || '—' }}</td>
                      <td>{{ document.lines.map(line => `${line.product} × ${quantity(line.quantity)}`).join(', ') }}</td>
                      <td class="text-right">{{ money(document.value) }}</td>
                    </tr>
                  </tbody>
                </v-table>
              </v-window-item>
            </v-window>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <!-- ECS (recibir) and DCS (devolver): one document, several products. -->
    <v-dialog v-model="documentDialog" max-width="860" persistent scrollable>
      <v-card>
        <v-card-title class="text-wrap">{{ documentMode === 'receive' ? 'Recibir mercancía en consignación' : 'Devolver mercancía al proveedor' }}</v-card-title>
        <v-card-text>
          <v-row dense>
            <v-col cols="12" sm="6">
              <v-autocomplete
                v-model="documentForm.supplier_id"
                :items="documentMode === 'receive' ? suppliers : consignorOptions"
                item-title="name"
                item-value="id"
                :error-messages="documentErrors.supplier_id"
                @update:model-value="documentErrors = {}"
              >
                <template #label>
                  Proveedor <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                </template>
              </v-autocomplete>
            </v-col>
            <v-col cols="12" sm="3">
              <DateField v-model="documentForm.moved_at" :max="today" label="Fecha" />
            </v-col>
            <v-col cols="12" sm="3">
              <v-text-field
                v-model="documentForm.reference"
                :label="documentMode === 'receive' ? 'Remisión del proveedor' : 'Referencia'"
                hint="Opcional"
                persistent-hint
              />
            </v-col>
          </v-row>

          <div class="text-subtitle-1 mt-2">Productos</div>
          <p class="text-caption text-medium-emphasis mb-2">
            <template v-if="documentMode === 'receive'">
              El precio pactado es lo que le pagas al proveedor por cada unidad que vendas. Un producto tuyo
              sin saldo pasa a ser del proveedor; si no existe, créalo en Productos sin saldo inicial.
            </template>
            <template v-else>Solo puedes devolver lo que todavía tienes del proveedor.</template>
          </p>
          <div v-for="(line, index) in documentLines" :key="line.key" role="group" :aria-label="`Línea ${index + 1}`" class="mb-2">
            <v-row dense align="center">
              <v-col cols="10" :sm="documentMode === 'receive' ? 6 : 8">
                <v-autocomplete
                  v-model="line.product_id"
                  :items="lineProducts"
                  item-title="name"
                  item-value="id"
                  :error-messages="documentErrors[`items.${index}.product_id`]"
                  hide-details="auto"
                  @update:model-value="onLineProduct(line)"
                >
                  <template #label>
                    Producto <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                  </template>
                </v-autocomplete>
              </v-col>
              <v-col cols="12" sm="3" order="3" order-sm="0">
                <MoneyField
                  v-model="line.quantity"
                  quantity
                  :suffix="unitOf(line.product_id)"
                  :error-messages="documentErrors[`items.${index}.quantity`]"
                  hide-details="auto"
                >
                  <template #label>
                    Cantidad <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                  </template>
                </MoneyField>
              </v-col>
              <v-col v-if="documentMode === 'receive'" cols="12" sm="2" order="3" order-sm="0">
                <MoneyField
                  v-model="line.unit_cost"
                  :error-messages="documentErrors[`items.${index}.unit_cost`]"
                  hide-details="auto"
                >
                  <template #label>
                    Precio pactado <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                  </template>
                </MoneyField>
              </v-col>
              <v-col cols="2" sm="1" order="2" order-sm="0" class="text-center">
                <v-btn
                  icon="mdi-delete-outline"
                  variant="text"
                  size="small"
                  :disabled="documentLines.length === 1"
                  :aria-label="line.product_id ? `Quitar ${productName(line.product_id)} del documento` : `Quitar la línea ${index + 1}`"
                  @click="documentLines.splice(index, 1)"
                />
              </v-col>
            </v-row>
          </div>
          <v-btn variant="tonal" color="primary" prepend-icon="mdi-plus" class="mb-4" @click="addLine">Agregar producto</v-btn>
          <v-textarea v-model="documentForm.notes" label="Observaciones" rows="2" auto-grow hint="Opcional" persistent-hint />
          <v-alert v-if="documentError" type="error" variant="tonal" class="mt-4">{{ documentError }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="documentDialog = false">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :loading="saving" @click="saveDocument">
            {{ documentMode === 'receive' ? 'Registrar entrada' : 'Registrar devolución' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- LQ-n: what was sold up to a date, at the agreed price. -->
    <v-dialog v-model="settleDialog" max-width="720" scrollable>
      <v-card v-if="detail">
        <v-card-title class="text-wrap">Liquidar ventas de {{ detail.supplier.name }}</v-card-title>
        <v-card-text>
          <p class="text-body-2 mb-4">
            Toma lo vendido hasta la fecha de corte que aún no se ha liquidado, menos lo que los clientes devolvieron,
            al precio pactado. Una venta registrada después con una fecha anterior entra en la siguiente liquidación.
          </p>
          <DateField v-model="cutOff" :max="today" label="Ventas hasta" @update:model-value="loadPreview" />
          <v-table density="compact" class="mt-2">
            <thead>
              <tr>
                <th>Producto</th>
                <th class="text-right">Vendido</th>
                <th class="text-right">Devuelto</th>
                <th class="text-right">A pagar</th>
                <th class="text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="preview.lines.length === 0">
                <td colspan="5" class="text-medium-emphasis">No hay ventas por liquidar hasta esa fecha.</td>
              </tr>
              <tr v-for="line in preview.lines" :key="line.product_id">
                <td>{{ line.product }}</td>
                <td class="text-right">{{ units(line.out_quantity, line.unit) }}</td>
                <td class="text-right">{{ line.back_quantity ? units(line.back_quantity, line.unit) : '—' }}</td>
                <td class="text-right">{{ units(line.quantity, line.unit) }}</td>
                <td class="text-right">{{ money(line.value) }}</td>
              </tr>
              <tr class="font-weight-bold">
                <td colspan="4">Total a pagar al proveedor</td>
                <td class="text-right">{{ money(preview.total) }}</td>
              </tr>
            </tbody>
          </v-table>
          <v-textarea v-model="settleNotes" label="Observaciones" rows="2" auto-grow hint="Opcional" persistent-hint class="mt-4" />
          <v-alert v-if="settleError" type="error" variant="tonal" class="mt-4">{{ settleError }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="settleDialog = false">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :loading="saving" :disabled="preview.lines.length === 0" @click="settle">Crear liquidación</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="settlementDialog" max-width="720" scrollable>
      <v-card v-if="settlement">
        <v-card-title class="d-flex flex-wrap align-center ga-2">
          <span class="text-wrap">Liquidación {{ settlement.label }}</span>
          <v-chip size="small" variant="tonal" :color="SETTLEMENT_STATUS_COLORS[settlement.status]">{{ statusText(settlement) }}</v-chip>
        </v-card-title>
        <v-card-text>
          <p class="text-body-2 mb-2">
            {{ settlement.supplier?.name }} · ventas hasta el {{ formatDay(settlement.cut_off) }}
            <template v-if="settlement.user"> · elaboró {{ settlement.user }}</template>
          </p>
          <v-table density="compact">
            <thead>
              <tr>
                <th>Producto</th>
                <th class="text-right">A pagar</th>
                <th class="text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="line in settlement.lines" :key="line.product_id">
                <td>{{ line.product }}</td>
                <td class="text-right">{{ units(line.quantity, line.unit) }}</td>
                <td class="text-right">{{ money(line.value) }}</td>
              </tr>
              <tr class="font-weight-bold">
                <td colspan="2">Total</td>
                <td class="text-right">{{ money(settlement.total) }}</td>
              </tr>
            </tbody>
          </v-table>
          <p v-if="settlement.notes" class="text-body-2 mt-2">{{ settlement.notes }}</p>
          <p v-if="settlement.payment_note" class="text-body-2 mt-2">Pago: {{ settlement.payment_note }}</p>

          <!-- Paying records the date and how; the supplier invoices this total. -->
          <v-row v-if="settlement.status === 'pending'" dense class="mt-4">
            <v-col cols="12" sm="5">
              <DateField v-model="paidAt" :max="today" label="Fecha del pago" />
            </v-col>
            <v-col cols="12" sm="7">
              <v-text-field v-model="paymentNote" label="Cómo se pagó" hint="Opcional. Ej: transferencia Bancolombia" persistent-hint />
            </v-col>
          </v-row>
          <v-alert v-if="settlementError" type="error" variant="tonal" class="mt-4">{{ settlementError }}</v-alert>
        </v-card-text>
        <v-card-actions class="flex-wrap">
          <v-btn variant="text" prepend-icon="mdi-printer" @click="print(settlement)">Imprimir</v-btn>
          <v-btn
            v-if="settlement.status === 'pending' && authStore.isAdmin"
            variant="text"
            color="error"
            :loading="saving"
            @click="cancelSettlement(settlement)"
          >
            Anular
          </v-btn>
          <v-spacer />
          <v-btn variant="text" @click="settlementDialog = false">Cerrar</v-btn>
          <v-btn v-if="settlement.status === 'pending'" color="success" variant="flat" :loading="saving" @click="pay(settlement)">
            Registrar pago
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :model-value="releaseTarget !== null" max-width="480" @update:model-value="releaseTarget = null">
      <v-card v-if="releaseTarget">
        <v-card-title class="text-wrap">¿Quitar {{ releaseTarget.name }} de la consignación?</v-card-title>
        <v-card-text>
          El producto vuelve a ser tuyo. Solo se puede con existencia en cero y sus ventas ya liquidadas.
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="releaseTarget = null">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :loading="saving" @click="release(releaseTarget)">Quitar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" timeout="5000">{{ snackbar.text }}</v-snackbar>
  </v-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import DateField from '@/components/DateField.vue'
import LockableButton from '@/components/LockableButton.vue'
import MoneyField from '@/components/MoneyField.vue'
import { billingService, type Supplier } from '@/services/billingService'
import {
  SETTLEMENT_STATUS_COLORS,
  SETTLEMENT_STATUS_LABELS,
  consignmentService,
  type ConsignableProduct,
  type ConsignedProduct,
  type Consignor,
  type ConsignorDetail,
  type Settlement,
  type SettlementLine,
  type SettlementSummary,
} from '@/services/consignmentService'
import { useAuthStore } from '@/stores/auth'
import { formatDay, todayIso } from '@/utils/dates'
import { errorMessage } from '@/utils/errors'
import { money, quantity } from '@/utils/money'
import { consignmentSettlementHtml, fillDocumentWindow, openDocumentWindow } from '@/utils/printDocuments'

const authStore = useAuthStore()
const today = todayIso()

const loading = ref(true)
const saving = ref(false)
const consignors = ref<Consignor[]>([])
const selectedId = ref<number | null>(null)
const detail = ref<ConsignorDetail | null>(null)
const tab = ref('products')
const suppliers = ref<Supplier[]>([])
const products = ref<ConsignableProduct[]>([])

const snackbar = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color: 'success' | 'error' = 'success') => {
  snackbar.value = { show: true, text, color }
}

/** Stock and sold units read as counted ("7 und", "1,5 kg"), not with the order lines' fixed decimals. */
const units = (value: number, unit: string | null) => `${quantity(value)}${unit ? ` ${unit}` : ''}`
const productsCount = (count: number) => (count === 1 ? '1 producto' : `${count} productos`)
const statusText = (settlement: SettlementSummary) =>
  settlement.status === 'paid' && settlement.paid_at
    ? `Pagada el ${formatDay(settlement.paid_at)}`
    : SETTLEMENT_STATUS_LABELS[settlement.status]

const stockValue = computed(() => detail.value?.products.reduce((sum, product) => sum + product.stock_value, 0) ?? 0)
const hasStock = computed(() => detail.value?.products.some(product => product.stock > 0) ?? false)
const unpaidTotal = computed(() =>
  detail.value?.settlements.filter(s => s.status === 'pending').reduce((sum, s) => sum + s.total, 0) ?? 0,
)
const consignorOptions = computed(() => consignors.value.map(c => ({ id: c.id, name: c.name })))

const load = async (keep = true) => {
  try {
    consignors.value = await consignmentService.consignors()
    const next = keep && consignors.value.some(c => c.id === selectedId.value) ? selectedId.value : consignors.value[0]?.id ?? null
    if (next !== null) await select(next)
    else detail.value = null
  } catch (error) {
    notify(errorMessage(error, 'No se pudo cargar la consignación.'), 'error')
  } finally {
    loading.value = false
  }
}

const select = async (id: number) => {
  selectedId.value = id
  try {
    detail.value = await consignmentService.consignor(id)
  } catch (error) {
    notify(errorMessage(error, 'No se pudo cargar el proveedor.'), 'error')
  }
}

// ===== Recibir y devolver =====

type DocumentMode = 'receive' | 'return'
interface DocumentLine {
  key: number
  product_id: number | null
  quantity: number | null
  unit_cost: number | null
}

const documentDialog = ref(false)
const documentMode = ref<DocumentMode>('receive')
const documentForm = ref({ supplier_id: null as number | null, moved_at: today, reference: '', notes: '' })
const documentLines = ref<DocumentLine[]>([])
const documentErrors = ref<Record<string, string[]>>({})
const documentError = ref<string | null>(null)
let lineKey = 0

const newLine = (): DocumentLine => ({ key: ++lineKey, product_id: null, quantity: null, unit_cost: null })
const addLine = () => documentLines.value.push(newLine())

const openDocument = async (mode: DocumentMode, supplierId: number | null = null) => {
  documentMode.value = mode
  documentForm.value = { supplier_id: supplierId, moved_at: today, reference: '', notes: '' }
  documentLines.value = [newLine()]
  documentErrors.value = {}
  documentError.value = null
  documentDialog.value = true
  try {
    ;[suppliers.value, products.value] = await Promise.all([billingService.getSuppliers(), consignmentService.products()])
  } catch (error) {
    documentError.value = errorMessage(error, 'No se pudieron cargar los proveedores y productos.')
  }
}

/** An entry: the supplier's products and the store's without stock. A return: only the supplier's. */
const lineProducts = computed(() => {
  const supplier = documentForm.value.supplier_id
  return products.value.filter(product =>
    documentMode.value === 'return'
      ? product.consignor_id === supplier
      : product.consignor_id === supplier || (product.consignor_id === null && Math.abs(product.stock) < 0.0001),
  )
})

const productOf = (id: number | null) => products.value.find(product => product.id === id)
const productName = (id: number | null) => productOf(id)?.name ?? ''
const unitOf = (id: number | null) => productOf(id)?.unit ?? undefined

const onLineProduct = (line: DocumentLine) => {
  const product = productOf(line.product_id)
  // The supplier's product brings the price it came in at.
  if (documentMode.value === 'receive' && line.unit_cost === null && product?.consignor_id) line.unit_cost = product.unit_cost
  documentErrors.value = {}
}

const saveDocument = async () => {
  documentErrors.value = {}
  documentError.value = null
  const lines = documentLines.value.filter(line => line.product_id !== null || line.quantity !== null)
  if (!documentForm.value.supplier_id) {
    documentErrors.value = { supplier_id: ['Elige el proveedor.'] }
    return
  }
  if (lines.length === 0) {
    documentError.value = 'Agrega al menos un producto.'
    return
  }
  saving.value = true
  try {
    const payload = {
      supplier_id: documentForm.value.supplier_id,
      moved_at: documentForm.value.moved_at || null,
      reference: documentForm.value.reference || null,
      notes: documentForm.value.notes || null,
      items: lines.map(line => ({
        product_id: line.product_id as number,
        quantity: line.quantity as number,
        ...(documentMode.value === 'receive' ? { unit_cost: line.unit_cost as number } : {}),
      })),
    }
    const message = documentMode.value === 'receive'
      ? await consignmentService.receive(payload)
      : await consignmentService.giveBack(payload)
    documentDialog.value = false
    notify(message)
    selectedId.value = payload.supplier_id
    await load()
  } catch (error: any) {
    const fieldErrors: Record<string, string[]> = error?.response?.data?.errors ?? {}
    documentErrors.value = fieldErrors
    // Line errors show under each line; the alert is for the rest.
    const onFields = Object.keys(fieldErrors).some(key => key.startsWith('items.') || key === 'supplier_id')
    documentError.value = onFields ? null : errorMessage(error, 'No se pudo registrar el documento.')
  } finally {
    saving.value = false
  }
}

// ===== Liquidar =====

const settleDialog = ref(false)
const cutOff = ref(today)
const settleNotes = ref('')
const settleError = ref<string | null>(null)
const preview = ref<{ lines: SettlementLine[]; total: number }>({ lines: [], total: 0 })

const loadPreview = async () => {
  if (!detail.value || !cutOff.value) return
  settleError.value = null
  try {
    preview.value = await consignmentService.preview(detail.value.supplier.id, cutOff.value)
  } catch (error) {
    preview.value = { lines: [], total: 0 }
    settleError.value = errorMessage(error, 'No se pudo calcular la liquidación.')
  }
}

const openSettle = async () => {
  cutOff.value = today
  settleNotes.value = ''
  settleDialog.value = true
  await loadPreview()
}

const settle = async () => {
  if (!detail.value) return
  saving.value = true
  settleError.value = null
  try {
    const { data, message } = await consignmentService.settle(detail.value.supplier.id, cutOff.value, settleNotes.value || null)
    settleDialog.value = false
    notify(message)
    await load()
    showSettlement(data)
  } catch (error) {
    settleError.value = errorMessage(error, 'No se pudo crear la liquidación.')
  } finally {
    saving.value = false
  }
}

// ===== Una liquidación =====

const settlementDialog = ref(false)
const settlement = ref<Settlement | null>(null)
const settlementError = ref<string | null>(null)
const paidAt = ref(today)
const paymentNote = ref('')

const showSettlement = (data: Settlement) => {
  settlement.value = data
  settlementError.value = null
  paidAt.value = today
  paymentNote.value = ''
  settlementDialog.value = true
}

const openSettlement = async (id: number) => {
  try {
    showSettlement(await consignmentService.settlement(id))
  } catch (error) {
    notify(errorMessage(error, 'No se pudo abrir la liquidación.'), 'error')
  }
}

const pay = async (target: Settlement) => {
  saving.value = true
  settlementError.value = null
  try {
    const { data, message } = await consignmentService.pay(target.id, paidAt.value, paymentNote.value || null)
    settlement.value = data
    notify(message)
    await load()
  } catch (error) {
    settlementError.value = errorMessage(error, 'No se pudo registrar el pago.')
  } finally {
    saving.value = false
  }
}

const cancelSettlement = async (target: Settlement) => {
  saving.value = true
  settlementError.value = null
  try {
    const { data, message } = await consignmentService.cancel(target.id)
    settlement.value = data
    notify(message)
    await load()
  } catch (error) {
    settlementError.value = errorMessage(error, 'No se pudo anular la liquidación.')
  } finally {
    saving.value = false
  }
}

const print = async (target: Settlement) => {
  const win = openDocumentWindow()
  if (!win) {
    notify('El navegador bloqueó la ventana de impresión: permite las ventanas emergentes para este sitio', 'error')
    return
  }
  try {
    fillDocumentWindow(win, `Liquidación ${target.label}`, consignmentSettlementHtml(await billingService.getBusiness(), target))
  } catch (error) {
    win.close()
    notify(errorMessage(error, 'No fue posible generar la liquidación para imprimir. Inténtalo de nuevo.'), 'error')
  }
}

// ===== Quitar de la consignación =====

const releaseTarget = ref<ConsignedProduct | null>(null)

const release = async (product: ConsignedProduct) => {
  saving.value = true
  try {
    notify(await consignmentService.release(product.id))
    releaseTarget.value = null
    await load()
  } catch (error) {
    releaseTarget.value = null
    notify(errorMessage(error, 'No se pudo quitar el producto de la consignación.'), 'error')
  } finally {
    saving.value = false
  }
}

onMounted(() => load(false))
</script>
