<template>
  <v-container fluid>
    <v-row>
      <v-col cols="12">
        <div class="d-flex flex-wrap justify-space-between align-center ga-4 mb-4">
          <div>
            <h1 class="text-h4">Kardex</h1>
            <p class="text-body-1 text-medium-emphasis">
              Movimientos de inventario con costos y saldos (promedio ponderado)
            </p>
          </div>
          <div class="d-flex flex-wrap ga-2">
            <LockableButton icon="mdi-plus" color="primary" size="large" @click="openMovementDialog">
              Registrar movimiento
            </LockableButton>
            <v-btn
              color="primary"
              variant="outlined"
              size="large"
              :loading="exporting"
              :disabled="!report || report.movements.length === 0"
              @click="exportExcel"
            >
              <v-icon start>mdi-microsoft-excel</v-icon>
              Descargar Excel
            </v-btn>
          </div>
        </div>
      </v-col>
    </v-row>

    <!-- Movimiento manual: devolución de ventas, compra de varios productos,
         etc. Los documentos automáticos (SI, FV, NC) no aparecen: esos los
         genera el sistema con las ventas y los saldos iniciales.
         The pencil reopens a purchase (FC) or adjustment (AJ) here with all
         its lines; who may do it is decided by the API (can_edit_kardex). -->
    <v-dialog v-model="movementDialog" max-width="960" persistent scrollable>
      <v-card>
        <v-card-title class="text-wrap">
          {{ editedMovement ? `Editar ${movementLabel(editedMovement)}` : 'Registrar movimiento de inventario' }}
        </v-card-title>
        <v-card-text>
          <v-form ref="movementFormRef">
            <v-row dense>
              <v-col cols="12" sm="7">
                <v-select
                  v-model="movementForm.document_type_id"
                  :items="manualDocumentTypes"
                  :item-title="(t: any) => `${t.code} — ${t.name}`"
                  item-value="id"
                  :disabled="!!editedMovement"
                >
                  <template #label>
                    Tipo de documento <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                  </template>
                </v-select>
              </v-col>
              <v-col cols="12" sm="5">
                <v-select
                  v-model="movementForm.movement_type"
                  :items="movementTypeOptions"
                  :disabled="movementTypeOptions.length === 1"
                >
                  <template #label>
                    Dirección <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                  </template>
                </v-select>
              </v-col>
            </v-row>
            <v-row dense>
              <v-col cols="12" sm="4">
                <!-- Los documentos no siempre se registran el día que ocurren -->
                <DateField
                  v-model="movementForm.moved_at"
                  :max="today"
                >
                  <template #label>
                    Fecha del movimiento <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                  </template>
                </DateField>
              </v-col>
              <v-col cols="12" sm="4">
                <v-combobox
                  v-model="movementForm.counterparty"
                  :items="counterpartyItems"
                  :label="counterpartyLabel"
                  :hint="counterpartyRequired ? 'Obligatorio para este documento' : 'Opcional'"
                  persistent-hint
                />
              </v-col>
              <v-col cols="12" sm="4">
                <v-text-field
                  v-model="movementForm.reference"
                  :label="selectedDocCode === 'FC' ? 'Número de factura' : 'Referencia'"
                  :hint="selectedDocCode === 'FC' ? 'Opcional. Ej: FE-3321 del proveedor' : 'Ej: la factura POS-105 que se devuelve'"
                  persistent-hint
                />
              </v-col>
            </v-row>

            <PurchaseInvoiceXml
              v-if="isPurchase && (electronicInvoice || !editedMovement)"
              :invoice="electronicInvoice"
              :can-upload="!editedMovement"
              @loaded="fillFromInvoice"
              @clear="electronicInvoice = null"
            />

            <!-- One line per product of the invoice; they all share the date,
                 counterparty, reference and notes above and below. -->
            <div class="text-subtitle-1 mt-2">Productos</div>
            <p class="text-caption text-medium-emphasis mb-2">
              <template v-if="isEntry && editedMovement">
                El costo unitario va antes de impuestos; si lo dejas vacío, una línea guardada conserva su costo y una nueva entra al costo promedio.
              </template>
              <template v-else-if="isEntry">
                El costo unitario va antes de impuestos y trae el último costo del producto; si lo dejas vacío, entra al costo promedio.
              </template>
              Un producto repetido queda como otro movimiento. Las líneas vacías no se registran.
            </p>
            <div
              v-for="(line, index) in movementLines"
              :key="line.key"
              role="group"
              :aria-label="`Línea ${index + 1}`"
              class="mb-2"
            >
              <v-row dense align="center">
                <!-- On a phone the delete button sits beside the product, quantity and cost get half the row each and IVA its own -->
                <v-col cols="10" :sm="isEntry ? 4 : 8">
                  <v-autocomplete
                    v-model="line.product_id"
                    :items="lineProducts(line)"
                    item-title="name"
                    item-value="id"
                    :error="line.error?.field === 'product'"
                    :messages="repeatedLines.has(line.key) ? 'Ya está en otra línea: se registra aparte' : line.invoiceLine ? `En la factura: ${line.invoiceLine.description}` : undefined"
                    hide-details="auto"
                    @update:model-value="onLineProduct(line)"
                  >
                    <template #label>
                      Producto <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                    </template>
                  </v-autocomplete>
                </v-col>
                <v-col :cols="isEntry ? 6 : 12" :sm="isEntry ? 2 : 3" order="3" order-sm="0">
                  <!-- 20,5 kg typed with a comma: a type="number" field read it as nothing. -->
                  <MoneyField
                    v-model="line.quantity"
                    quantity
                    :suffix="unitOf(line.product_id)"
                    :error="line.error?.field === 'quantity'"
                    hide-details="auto"
                    @update:model-value="line.error = null"
                  >
                    <template #label>
                      Cantidad <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                    </template>
                  </MoneyField>
                </v-col>
                <v-col v-if="isEntry" cols="6" sm="2" order="3" order-sm="0">
                  <MoneyField
                    v-model="line.unit_cost"
                    label="Costo unitario"
                    :error="line.error?.field === 'unit_cost'"
                    hide-details="auto"
                    @update:model-value="line.error = null"
                  />
                </v-col>
                <v-col v-if="isEntry" cols="12" sm="3" order="3" order-sm="0">
                  <v-select
                    v-model="line.tax_ids"
                    :items="lineTaxes(line)"
                    :item-title="taxOptionTitle"
                    item-value="id"
                    label="Impuestos"
                    placeholder="Sin impuestos"
                    persistent-placeholder
                    multiple
                    chips
                    closable-chips
                    :menu-props="{ closeOnContentClick: true }"
                    :error="line.error?.field === 'tax'"
                    :messages="costTaxNote(line)"
                    hide-details="auto"
                    @update:model-value="line.error = null"
                  />
                </v-col>
                <v-col cols="2" sm="1" order="2" order-sm="0" class="text-center">
                  <v-btn
                    icon="mdi-delete-outline"
                    variant="text"
                    size="small"
                    :disabled="movementLines.length === 1"
                    :aria-label="line.product_id ? `Quitar ${productName(line.product_id)} del movimiento` : `Quitar la línea ${index + 1}`"
                    @click="movementLines.splice(index, 1)"
                  />
                </v-col>
              </v-row>
              <div v-if="line.error" class="text-caption text-error px-2">{{ line.error.text }}</div>
            </div>
            <p v-if="editedMovement" class="text-body-2 text-medium-emphasis mb-2">
              Las líneas que quites se eliminan del kardex al guardar. Al guardar, el kardex de cada producto se recalcula por fecha.
            </p>
            <div class="d-flex flex-wrap align-start justify-space-between ga-2 mb-4">
              <v-btn variant="tonal" color="primary" prepend-icon="mdi-plus" @click="addMovementLine()">
                Agregar producto
              </v-btn>
              <div v-if="isEntry" role="group" aria-label="Totales del movimiento" class="text-body-1 tabular-nums ml-auto">
                <div
                  v-for="row in summaryRows"
                  :key="row.label"
                  class="d-flex justify-space-between ga-8"
                  :class="{ 'font-weight-bold': row.total }"
                >
                  <span>{{ row.label }}</span>
                  <span>{{ row.value }}</span>
                </div>
              </div>
            </div>
            <!-- Retenciones de la compra: sugeridas por el proveedor y su base mínima,
                 siempre editables; bajan lo que se le paga, nunca el costo. -->
            <div v-if="isPurchase" role="group" aria-label="Retenciones de la compra" class="mb-4">
              <div class="d-flex align-center flex-wrap ga-2 mb-1">
                <div class="text-subtitle-1">Retenciones</div>
                <v-spacer />
                <v-btn size="small" variant="text" prepend-icon="mdi-refresh" :loading="suggestingWithholdings" @click="suggestWithholdings(true)">
                  Sugerir según el proveedor
                </v-btn>
                <v-btn size="small" variant="text" prepend-icon="mdi-plus" @click="addWithholding">Agregar retención</v-btn>
              </div>
              <p class="text-caption text-medium-emphasis mb-2">{{ withholdingHint }}</p>
              <v-row v-for="(row, index) in withholdings" :key="index" dense align="center">
                <v-col cols="12" sm="5">
                  <v-combobox
                    v-model="row.name"
                    :items="conceptNames"
                    label="Concepto"
                    density="compact"
                    hide-details
                    @update:model-value="onWithholdingConcept(row)"
                  />
                </v-col>
                <v-col cols="4" sm="2">
                  <MoneyField
                    v-model="row.rate"
                    label="Tarifa"
                    quantity
                    empty-as-zero
                    suffix="%"
                    density="compact"
                    hide-details
                    @update:model-value="onWithholdingRate(row)"
                  />
                </v-col>
                <v-col cols="6" sm="4">
                  <MoneyField
                    v-model="row.amount"
                    label="Valor retenido"
                    density="compact"
                    :hint="`Base ${money(row.base)}`"
                    persistent-hint
                    empty-as-zero
                    @update:model-value="withholdingsTouched = true"
                  />
                </v-col>
                <v-col cols="2" sm="1" class="text-center">
                  <v-btn
                    icon="mdi-delete-outline"
                    variant="text"
                    size="small"
                    :aria-label="`Quitar la retención ${row.name || index + 1}`"
                    @click="removeWithholding(index)"
                  />
                </v-col>
              </v-row>
            </div>
            <v-textarea
              v-model="movementForm.notes"
              label="Observaciones"
              hint="Opcional. Queda registrada en el kardex junto al movimiento"
              persistent-hint
              rows="2"
            />
          </v-form>
        </v-card-text>
        <!-- Errors stay inside the dialog: the page snackbar would cover its buttons -->
        <v-alert v-if="movementError" type="error" variant="tonal" density="compact" class="mx-4 mt-2">
          {{ movementError }}
        </v-alert>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="movementDialog = false">Cancelar</v-btn>
          <v-btn color="primary" :loading="savingMovement" @click="saveMovement">
            {{ editedMovement ? 'Guardar cambios' : 'Registrar' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Filtros -->
    <v-row>
      <v-col cols="12">
        <v-card class="pa-4">
          <v-row dense align="center">
            <v-col cols="12" md="3">
              <v-autocomplete
                v-model="filters.product_id"
                :items="stockProducts"
                item-title="name"
                item-value="id"
                label="Producto"
                clearable
                hide-details
                prepend-inner-icon="mdi-package-variant"
              />
            </v-col>
            <v-col cols="6" md="2">
              <DateField v-model="filters.from" label="Desde" hide-details />
            </v-col>
            <v-col cols="6" md="2">
              <DateField v-model="filters.to" label="Hasta" hide-details />
            </v-col>
            <v-col cols="6" md="2">
              <v-select
                v-model="filters.document_type_id"
                :items="documentTypes"
                :item-title="(t: any) => `${t.code} — ${t.name}`"
                item-value="id"
                label="Tipo de documento"
                clearable
                hide-details
              />
            </v-col>
            <v-col cols="6" md="2">
              <v-select
                v-model="filters.movement_type"
                :items="[
                  { title: 'Entradas', value: 'in' },
                  { title: 'Salidas', value: 'out' },
                ]"
                label="Movimiento"
                clearable
                hide-details
              />
            </v-col>
            <v-col cols="12" md="1">
              <v-btn color="primary" block :loading="loading" @click="load">
                <v-icon>mdi-magnify</v-icon>
              </v-btn>
            </v-col>
          </v-row>
        </v-card>
      </v-col>
    </v-row>

    <!-- Resumen del producto -->
    <v-row v-if="report?.product">
      <v-col cols="12" md="4">
        <v-card class="pa-4 text-center">
          <div class="text-caption text-medium-emphasis">Existencia actual</div>
          <div class="text-h5" :class="{ 'text-error': report.product.current_stock <= 0 }">{{ quantity(report.product.current_stock) }} {{ report.product.unit }}</div>
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card class="pa-4 text-center">
          <div class="text-caption text-medium-emphasis">Costo promedio</div>
          <div class="text-h5">{{ preciseMoney(report.product.unit_cost) }}</div>
        </v-card>
      </v-col>
      <v-col cols="12" md="4">
        <v-card class="pa-4 text-center">
          <div class="text-caption text-medium-emphasis">Valor del inventario</div>
          <div class="text-h5" :class="{ 'text-error': report.product.current_stock < 0 }">{{ preciseMoney(report.product.current_stock * report.product.unit_cost) }}</div>
        </v-card>
      </v-col>
    </v-row>

    <!-- Tabla kardex -->
    <v-row>
      <v-col cols="12">
        <v-card>
          <v-alert
            v-if="report?.truncated"
            type="warning"
            variant="tonal"
            density="compact"
            class="ma-2"
          >
            Se muestran los primeros 1000 movimientos: acota el rango de fechas para ver el resto.
          </v-alert>
          <v-table density="compact">
            <thead>
              <tr>
                <th class="px-2">Fecha</th>
                <th class="px-2">Doc.</th>
                <th class="px-2">Referencia</th>
                <th v-if="showProductColumn" class="px-2">Producto</th>
                <th class="text-right px-2">Entrada</th>
                <th class="text-right px-2">Salida</th>
                <th class="text-right px-2">Costo unit.</th>
                <th class="text-right px-2">Valor bruto</th>
                <th class="text-right px-2">IVA</th>
                <th class="text-right px-2">Valor neto</th>
                <th class="text-right px-2">Saldo cant.</th>
                <th class="text-right px-2">Saldo costo</th>
                <th class="text-right px-2">Saldo total</th>
                <th class="px-2">Usuario</th>
                <th v-if="canEditKardex" class="px-2"><span class="d-sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="report?.opening_balance" class="bg-surface-light font-weight-medium">
                <td class="px-2">{{ formatDay(loadedFilters.from) }}</td>
                <td class="px-2">—</td>
                <td class="px-2">SALDO ANTERIOR</td>
                <td v-if="showProductColumn"></td>
                <td colspan="6"></td>
                <td class="text-right px-2">{{ quantity(report.opening_balance.quantity) }}</td>
                <td class="text-right px-2">{{ preciseMoney(report.opening_balance.unit_cost) }}</td>
                <td class="text-right px-2">{{ preciseMoney(report.opening_balance.total_cost) }}</td>
                <td></td>
                <td v-if="canEditKardex"></td>
              </tr>
              <tr v-for="m in report?.movements ?? []" :key="m.id">
                <td class="px-2">{{ formatDateTime(m.moved_at) }}</td>
                <td class="text-no-wrap px-2">
                  <v-tooltip :text="m.document_name">
                    <template #activator="{ props }">
                      <v-chip
                        v-bind="props"
                        size="x-small"
                        :color="m.movement_type === 'in' ? 'success' : 'error'"
                        variant="tonal"
                      >
                        {{ m.document_code }}
                      </v-chip>
                    </template>
                  </v-tooltip>
                  <v-tooltip v-if="m.edited_at" :text="editedText(m)">
                    <template #activator="{ props }">
                      <v-icon
                        v-bind="props"
                        icon="mdi-history"
                        size="x-small"
                        class="ml-1 text-medium-emphasis"
                        role="img"
                        tabindex="0"
                        aria-hidden="false"
                        :aria-label="editedText(m)"
                      />
                    </template>
                  </v-tooltip>
                </td>
                <td class="px-2">
                  {{ m.reference || '—' }}
                  <div v-if="m.counterparty" class="text-caption text-medium-emphasis">{{ m.counterparty }}</div>
                  <!-- What a sale took it for: "Combo Burger: Gaseosa", "Consumo de receta: Pizza". -->
                  <div v-if="m.notes" class="text-caption text-medium-emphasis">{{ m.notes }}</div>
                </td>
                <td v-if="showProductColumn" class="px-2">{{ m.product.name }}</td>
                <td class="text-right text-success px-2">
                  {{ m.movement_type === 'in' ? quantity(m.quantity) : '' }}
                </td>
                <td class="text-right text-error px-2">
                  {{ m.movement_type === 'out' ? quantity(m.quantity) : '' }}
                </td>
                <td class="text-right px-2">{{ preciseMoney(m.unit_cost) }}</td>
                <td class="text-right px-2">{{ preciseMoney(m.total_cost) }}</td>
                <td class="text-right text-no-wrap px-2">
                  <template v-if="Number(m.tax_amount) !== 0">
                    {{ preciseMoney(m.tax_amount) }}
                    <div class="text-caption text-medium-emphasis">{{ percent(m.tax_rate) }}</div>
                  </template>
                  <template v-else>—</template>
                </td>
                <td class="text-right px-2">{{ preciseMoney(m.net_total) }}</td>
                <td class="text-right px-2" :class="{ 'text-error font-weight-bold': m.balance_quantity < 0 }">{{ quantity(m.balance_quantity) }}</td>
                <td class="text-right px-2">{{ preciseMoney(m.balance_unit_cost) }}</td>
                <td class="text-right px-2" :class="{ 'text-error font-weight-bold': m.balance_total_cost < 0 }">{{ preciseMoney(m.balance_total_cost) }}</td>
                <td class="text-caption px-2">{{ m.user || '—' }}</td>
                <td v-if="canEditKardex" class="text-right px-2">
                  <v-btn
                    v-if="m.editable"
                    icon
                    size="x-small"
                    variant="text"
                    :disabled="authStore.isReadOnly"
                    :loading="loadingDocument === m.id"
                    :aria-label="`Editar el movimiento ${movementLabel(m)} de ${m.product.name}`"
                    @click="editDocument(m)"
                  >
                    <v-icon size="small">mdi-pencil</v-icon>
                  </v-btn>
                </td>
              </tr>
              <tr v-if="report && report.movements.length === 0">
                <td :colspan="leadingColumns + 6 + trailingColumns" class="text-center text-medium-emphasis py-6">
                  No hay movimientos con los filtros seleccionados
                </td>
              </tr>
            </tbody>
            <tfoot v-if="report && report.movements.length > 0">
              <tr class="font-weight-bold bg-surface-light">
                <td :colspan="leadingColumns">Entradas del periodo</td>
                <td class="text-right text-success px-2">{{ quantity(report.totals.in_quantity) }}</td>
                <td></td>
                <td></td>
                <td class="text-right px-2">{{ preciseMoney(report.totals.in_cost) }}</td>
                <td class="text-right px-2">{{ preciseMoney(report.totals.in_tax) }}</td>
                <td class="text-right px-2">{{ preciseMoney(report.totals.in_net) }}</td>
                <td :colspan="trailingColumns"></td>
              </tr>
              <tr class="font-weight-bold bg-surface-light">
                <td :colspan="leadingColumns">Salidas del periodo</td>
                <td></td>
                <td class="text-right text-error px-2">{{ quantity(report.totals.out_quantity) }}</td>
                <td></td>
                <td class="text-right px-2">{{ preciseMoney(report.totals.out_cost) }}</td>
                <td colspan="2"></td>
                <td :colspan="trailingColumns"></td>
              </tr>
            </tfoot>
          </v-table>
        </v-card>
      </v-col>
    </v-row>

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" :timeout="snackbar.color === 'error' ? 9000 : 3000" closable>
      {{ snackbar.text }}
    </v-snackbar>
  </v-container>
</template>

<script setup lang="ts">
import { money, percent, preciseMoney, quantity } from '@/utils/money'
import { formatDateTime, formatDay, toIsoDate } from '@/utils/dates'
import { errorMessage } from '@/utils/errors'
import { computed, onMounted, ref, watch } from 'vue'
import kardexService, {
  type DocumentType,
  type ElectronicInvoiceSummary,
  type KardexFilters,
  type KardexMovement,
  type KardexReport,
  type PurchaseInvoiceLine,
  type PurchaseInvoicePreview,
  type Tax,
  type WithholdingConcept,
  type WithholdingLine,
} from '../services/kardexService'
import { taxAddsToCost, taxOnCost, taxOptionTitle } from '../utils/taxes'
import { productsService } from '../services/productsService'
import { billingService, type Customer, type Supplier } from '../services/billingService'
import { useAuthStore } from '../stores/auth'
import LockableButton from '../components/LockableButton.vue'
import DateField from '../components/DateField.vue'
import MoneyField from '../components/MoneyField.vue'
import PurchaseInvoiceXml from '../components/PurchaseInvoiceXml.vue'

// Documentos que el sistema genera solo: no se pueden registrar a mano.
// ECS and DCS come from Consignación, which owns the supplier's merchandise.
const AUTOMATIC_CODES = ['SI', 'FV', 'NC', 'ECS', 'DCS']

const DIRECTIONS: { value: 'in' | 'out'; title: string }[] = [
  { value: 'in', title: 'Entrada' },
  { value: 'out', title: 'Salida' },
]

const authStore = useAuthStore()

const movementDialog = ref(false)
const savingMovement = ref(false)
const movementError = ref('')
// Hoy en local (los inputs date usan YYYY-MM-DD).
const today = new Date().toLocaleDateString('sv-SE')
const movementFormRef = ref<any>(null)
const movementForm = ref({
  document_type_id: null as number | null,
  movement_type: 'in' as 'in' | 'out',
  moved_at: today,
  counterparty: '',
  reference: '',
  notes: '',
})
/** The row whose pencil opened the dialog; null while registering a new movement */
const editedMovement = ref<KardexMovement | null>(null)
/** The supplier's electronic invoice: just read (a draft) or the one a registered purchase keeps */
const electronicInvoice = ref<PurchaseInvoicePreview | ElectronicInvoiceSummary | null>(null)
const loadingDocument = ref<number | null>(null)

interface MovementLine {
  key: number
  /** The kardex row a line of the edited document was loaded from */
  saved?: KardexMovement
  product_id: number | null
  /** An emptied number field gives '' */
  quantity: number | null
  unit_cost: number | null
  /** Every tax of the line (IVA, impoconsumo, IBUA…) */
  tax_ids: number[]
  /** The supplier's invoice line it came from: its cost and taxes win over the product's */
  invoiceLine?: PurchaseInvoiceLine
  error: { field: 'product' | 'quantity' | 'unit_cost' | 'tax'; text: string } | null
}
let lineKeys = 0
const movementLines = ref<MovementLine[]>([])

const loading = ref(false)
const exporting = ref(false)
const report = ref<KardexReport | null>(null)
const products = ref<{
  id: number
  name: string
  unit?: string | null
  unit_cost?: number | null
  tracks_stock?: boolean
  tax_id?: number | null
  tax_ids?: number[]
}[]>([])
// Products without inventory have no kardex: listing them only made every picker huge.
const stockProducts = computed(() => products.value.filter(p => p.tracks_stock !== false))
const documentTypes = ref<DocumentType[]>([])
const taxes = ref<Tax[]>([])
const activeTaxes = computed(() => taxes.value.filter(t => t.active))
const taxOf = (id: number) => taxes.value.find(t => t.id === id)
// A "No responsable de IVA" cannot discount the IVA it pays: it is cost (Tax::addsToCost()).
const companyChargesIva = ref(true)

// Terceros para el selector Cliente/Proveedor del movimiento.
const suppliers = ref<Supplier[]>([])
const customers = ref<Customer[]>([])
// Proveedor por defecto (nombre de la empresa): va precargado en el formulario.
const defaultSupplierName = computed(() => suppliers.value.find(s => s.is_default)?.name ?? '')
// Only the suppliers: mixed with the customers, a purchase offered every
// customer as its supplier. A return (DV) comes from a customer: its customers.
const counterpartyItems = computed(() => {
  const names = new Set<string>()
  const parties = selectedDocCode.value === 'DV' ? customers.value : suppliers.value
  parties.forEach(p => p.name && names.add(p.name))
  return Array.from(names)
})

// Sin rango por defecto: se ve todo el historial del kardex, incluidos los
// saldos iniciales retrofechados. El usuario acota el rango si lo necesita.
const filters = ref<KardexFilters>({})

// Filtros con los que se armó la tabla que se está viendo. Las columnas
// dependen de ESTO y no de filters: si no, al elegir un producto la
// columna Producto desaparecía mientras las filas seguían siendo de todos.
const loadedFilters = ref<KardexFilters>({})

const showProductColumn = computed(() => !loadedFilters.value.product_id)

const snackbar = ref({ show: false, text: '', color: 'error' })
// The edited document keeps naming its type even if that type was deactivated since.
const manualDocumentTypes = computed(() =>
  documentTypes.value.filter(
    t => t.id === movementForm.value.document_type_id || (t.active && !AUTOMATIC_CODES.includes(t.code)),
  ),
)

// La dirección se acota a lo que el documento elegido permite.
const movementTypeOptions = computed(() => {
  const doc = documentTypes.value.find(t => t.id === movementForm.value.document_type_id)
  if (!doc || doc.direction === 'both') return DIRECTIONS
  return DIRECTIONS.filter(o => o.value === doc.direction)
})

watch(movementTypeOptions, options => {
  const only = options.length === 1 ? options[0] : null
  if (only) movementForm.value.movement_type = only.value
})

// Compras (FC) y devoluciones (DV) llevan un tercero obligatorio.
const selectedDocCode = computed(
  () => documentTypes.value.find(t => t.id === movementForm.value.document_type_id)?.code ?? null,
)
const counterpartyRequired = computed(() => selectedDocCode.value === 'FC' || selectedDocCode.value === 'DV')
const counterpartyLabel = computed(() => {
  if (selectedDocCode.value === 'FC') return 'Proveedor *'
  if (selectedDocCode.value === 'DV') return 'Cliente *'
  return 'Proveedor'
})

const isEntry = computed(() => movementForm.value.movement_type === 'in')

const productOf = (id: number | null) => products.value.find(p => p.id === id)
const productName = (id: number | null) => productOf(id)?.name ?? 'el producto'
const unitOf = (id: number | null) => productOf(id)?.unit || undefined
// A purchase invoice (FC) charges the product's own taxes; an inactive one is not offered.
const productTaxes = (id: number | null): number[] => {
  const product = productOf(id)
  const ids = product?.tax_ids?.length ? product.tax_ids : product?.tax_id ? [product.tax_id] : []
  return ids.filter(taxId => activeTaxes.value.some(t => t.id === taxId))
}

// A saved line keeps its product and its tax in the lists even if the product
// stopped managing stock or the tax was deactivated since.
const lineProducts = (line: MovementLine) => {
  const own = line.saved?.product
  return !own || stockProducts.value.some(p => p.id === own.id) ? stockProducts.value : [own, ...stockProducts.value]
}
const lineTaxes = (line: MovementLine) => taxes.value.filter(t => t.active || line.tax_ids.includes(t.id))

const newLine = (productId: number | null = null): MovementLine => {
  const cost = productOf(productId)?.unit_cost
  return {
    key: ++lineKeys,
    product_id: productId,
    quantity: null,
    unit_cost: cost != null ? Number(cost) : null,
    tax_ids: selectedDocCode.value === 'FC' ? productTaxes(productId) : [],
    error: null,
  }
}

const addMovementLine = () => movementLines.value.push(newLine())

// Al elegir producto se sugiere su último costo (editable) y, en una compra, su IVA.
const onLineProduct = (line: MovementLine) => {
  line.error = null
  if (!line.product_id) {
    line.unit_cost = null
    if (selectedDocCode.value === 'FC') line.tax_ids = []
    return
  }
  // A line of the supplier's invoice keeps what the invoice says it cost and paid.
  if (line.invoiceLine) return
  const cost = productOf(line.product_id)?.unit_cost
  if (cost != null) line.unit_cost = Number(cost)
  if (selectedDocCode.value === 'FC') line.tax_ids = productTaxes(line.product_id)
}

// The XML fills the purchase; the person still checks every line before registering it.
const fillFromInvoice = (preview: PurchaseInvoicePreview) => {
  electronicInvoice.value = preview
  movementForm.value.counterparty = preview.supplier?.name ?? preview.issuer.name
  movementForm.value.reference = preview.number
  if (preview.issued_at <= today) movementForm.value.moved_at = preview.issued_at
  movementLines.value = preview.lines.map(line => ({
    key: ++lineKeys,
    product_id: line.product?.id ?? null,
    quantity: line.quantity,
    unit_cost: line.unit_cost,
    tax_ids: line.tax_ids,
    invoiceLine: line,
    error: line.product ? null : { field: 'product', text: `Elige el producto de «${line.description}»: no coincide con ninguno de tus productos.` },
  }))
}

// Products picked before choosing FC still get their tax; a saved line without tax stays without.
watch(selectedDocCode, code => {
  if (code !== 'FC') return
  movementLines.value.forEach(line => {
    if (line.product_id && line.tax_ids.length === 0 && !line.saved) line.tax_ids = productTaxes(line.product_id)
  })
})

const hasQuantity = (line: MovementLine) => line.quantity !== null
// A new line with no product, quantity or cost is a leftover row: it is not
// sent. A saved line is only removed with its delete button.
const isBlankLine = (line: MovementLine) =>
  !line.saved && !line.product_id && !hasQuantity(line) && (!isEntry.value || line.unit_cost === null)

// Lines repeating the product of an earlier one: each is its own movement.
const repeatedLines = computed(() => {
  const seen = new Set<number>()
  const repeated = new Set<number>()
  for (const line of movementLines.value) {
    if (!line.product_id) continue
    if (seen.has(line.product_id)) repeated.add(line.key)
    seen.add(line.product_id)
  }
  return repeated
})

// Without a cost a saved line keeps its own and a new one enters at the average cost, the one suggested.
const lineGross = (line: MovementLine) => {
  const cost = line.unit_cost ?? line.saved?.unit_cost ?? productOf(line.product_id)?.unit_cost ?? 0
  return Number(line.quantity) > 0 ? Number(line.quantity) * Number(cost) : 0
}
const linesGross = computed(() => movementLines.value.reduce((total, line) => total + lineGross(line), 0))
// Each tax of each line on its cost before taxes; the ones that are cost go into the inventory.
const lineTaxAmounts = (line: MovementLine) =>
  line.tax_ids.map(taxOf).filter((tax): tax is Tax => !!tax).map(tax => ({
    tax,
    amount: taxOnCost(tax, lineGross(line), Number(line.quantity) || 0),
    inCost: taxAddsToCost(tax, companyChargesIva.value),
  }))
const linesTaxes = computed(() => movementLines.value.flatMap(lineTaxAmounts))
const linesTax = computed(() => linesTaxes.value.filter(t => !t.inCost).reduce((sum, t) => sum + t.amount, 0))
const linesCostTax = computed(() => linesTaxes.value.filter(t => t.inCost).reduce((sum, t) => sum + t.amount, 0))
const linesIva = computed(() => linesTaxes.value.filter(t => t.tax.kind === 'iva').reduce((sum, t) => sum + t.amount, 0))
const costTaxNote = (line: MovementLine) => {
  const inCost = lineTaxAmounts(line).filter(t => t.inCost)
  return inCost.length ? `${inCost.map(t => t.tax.name).join(' y ')} suma al costo` : undefined
}
const withheldTotal = computed(() => withholdings.value.reduce((sum, row) => sum + (Number(row.amount) || 0), 0))

const summaryRows = computed(() => [
  { label: 'Valor bruto', value: money(linesGross.value), total: false },
  ...(linesCostTax.value > 0 ? [{ label: 'Costo por impuestos', value: money(linesCostTax.value), total: false }] : []),
  { label: 'Impuestos', value: money(linesTax.value), total: false },
  { label: 'Valor neto', value: money(linesGross.value + linesCostTax.value + linesTax.value), total: true },
  ...(isPurchase.value && withheldTotal.value > 0
    ? [
        { label: 'Retenciones', value: money(-withheldTotal.value), total: false },
        { label: 'Neto a pagar', value: money(linesGross.value + linesCostTax.value + linesTax.value - withheldTotal.value), total: true },
      ]
    : []),
])

// --- Retenciones de una compra (docs/RETENCIONES.md) ---
const isPurchase = computed(() => selectedDocCode.value === 'FC' && isEntry.value)
const withholdings = ref<WithholdingLine[]>([])
const withholdingConcepts = ref<WithholdingConcept[]>([])
const conceptNames = computed(() => withholdingConcepts.value.filter(c => c.active).map(c => c.name))
// Once edited by hand, a new supplier or total no longer replaces what was typed.
const withholdingsTouched = ref(false)
const suggestingWithholdings = ref(false)
const withholdingHint = computed(() =>
  withholdings.value.length
    ? 'Sugeridas según el proveedor y el valor antes de impuestos; cambia la tarifa o el valor si tu factura dice otro. Bajan lo que le pagas, no el costo.'
    : 'Sin retenciones. Se sugieren cuando el proveedor tiene retenciones asignadas en Clientes › Proveedores y la compra supera su base mínima.',
)
const suggestWithholdings = async (force = false) => {
  if (!isPurchase.value || (withholdingsTouched.value && !force)) return
  const counterparty = (movementForm.value.counterparty || '').trim()
  if (!counterparty || linesGross.value <= 0) {
    if (!withholdingsTouched.value) withholdings.value = []
    return
  }
  suggestingWithholdings.value = true
  try {
    withholdings.value = await kardexService.suggestWithholdings({ counterparty, base: Math.round(linesGross.value * 100) / 100, iva: Math.round(linesIva.value * 100) / 100 })
    withholdingsTouched.value = false
  } catch {
    // Only a suggestion: without it the purchase saves with what is typed.
  } finally {
    suggestingWithholdings.value = false
  }
}
let suggestTimer: ReturnType<typeof setTimeout> | undefined
watch([() => movementForm.value.counterparty, linesGross, linesIva, isPurchase], () => {
  clearTimeout(suggestTimer)
  suggestTimer = setTimeout(() => suggestWithholdings(), 400)
})
const conceptNamed = (name: string) => withholdingConcepts.value.find(c => c.name === name)
const onWithholdingConcept = (row: WithholdingLine) => {
  withholdingsTouched.value = true
  const concept = conceptNamed(row.name)
  if (!concept) return
  row.withholding_concept_id = concept.id
  row.type = concept.type
  row.rate = concept.rate_declarant
  row.base = concept.type === 'iva' ? linesIva.value : linesGross.value
  onWithholdingRate(row)
}
const onWithholdingRate = (row: WithholdingLine) => {
  withholdingsTouched.value = true
  row.amount = Math.round(row.base * (Number(row.rate) || 0) / 100)
}
const addWithholding = () => {
  withholdingsTouched.value = true
  withholdings.value.push({ name: '', type: 'renta', rate: 0, base: Math.round(linesGross.value * 100) / 100, amount: 0 })
}
const removeWithholding = (index: number) => {
  withholdingsTouched.value = true
  withholdings.value.splice(index, 1)
}

const lineProblem = (line: MovementLine): MovementLine['error'] => {
  if (!line.product_id) {
    return { field: 'product', text: 'Elige el producto de esta línea de la lista (no basta con escribirlo)' }
  }
  if (!hasQuantity(line)) return { field: 'quantity', text: `Escribe la cantidad de ${productName(line.product_id)}` }
  if (!(Number(line.quantity) > 0)) {
    return { field: 'quantity', text: `La cantidad de ${productName(line.product_id)} debe ser mayor que 0` }
  }
  return null
}

const LINE_FIELDS: Record<string, NonNullable<MovementLine['error']>['field']> = {
  product_id: 'product',
  quantity: 'quantity',
  unit_cost: 'unit_cost',
  tax_id: 'tax',
  tax_ids: 'tax',
}

const openMovementDialog = () => {
  editedMovement.value = null
  movementForm.value = {
    document_type_id: null,
    movement_type: 'in',
    moved_at: today,
    // Precargado con el proveedor por defecto (nombre de la empresa).
    counterparty: defaultSupplierName.value,
    reference: '',
    notes: '',
  }
  // Con un producto ya filtrado, el movimiento seguramente es para él.
  movementLines.value = [newLine(filters.value.product_id ?? null)]
  electronicInvoice.value = null
  withholdings.value = []
  withholdingsTouched.value = false
  movementError.value = ''
  movementDialog.value = true
}

const saveMovement = async () => {
  const form = movementForm.value
  movementError.value = ''

  // Mensaje específico: decir exactamente qué falta evita adivinar.
  const missing: string[] = []
  if (!form.document_type_id) missing.push('el tipo de documento')
  if (!form.moved_at) missing.push('la fecha')
  if (counterpartyRequired.value && !(form.counterparty || '').trim()) {
    missing.push(selectedDocCode.value === 'FC' ? 'el proveedor de la compra' : 'el cliente de la devolución')
  }

  movementLines.value.forEach(line => (line.error = isBlankLine(line) ? null : lineProblem(line)))
  const lines = movementLines.value.filter(line => !isBlankLine(line))
  if (lines.length === 0) missing.push('el producto (elígelo de la lista, no basta con escribirlo)')

  if (missing.length > 0) {
    movementError.value = `Falta ${missing.join(', ')}`
    return
  }
  const problem = lines.find(line => line.error)?.error
  if (problem) {
    movementError.value = problem.text
    return
  }
  // A cost that does not read as pesos is flagged by its own field.
  const { valid } = await movementFormRef.value.validate()
  if (!valid) {
    movementError.value = 'Revisa los campos marcados en rojo'
    return
  }
  // Solo para que TypeScript sepa que ya no es null (la guarda de arriba cubre).
  if (!form.document_type_id) return
  // An empty cost is not sent: a new line enters at the average cost and a
  // saved one keeps its own. Its taxes always go, so a saved line can lose them.
  const items = lines.map(line => ({
    ...(line.saved ? { id: line.saved.id } : {}),
    product_id: line.product_id as number,
    quantity: Number(line.quantity),
    ...(isEntry.value && line.unit_cost !== null ? { unit_cost: line.unit_cost } : {}),
    ...(isEntry.value ? { tax_ids: line.tax_ids } : {}),
  }))
  // A withholding without a name or a value is a leftover row: it is not sent.
  const typedWithholdings = isPurchase.value
    ? withholdings.value.filter(row => row.name.trim() && Number(row.amount) > 0).map(row => ({ ...row, name: row.name.trim() }))
    : []
  const edited = editedMovement.value
  savingMovement.value = true
  try {
    const result = edited
      ? await kardexService.updateKardexDocument(edited.id, {
          moved_at: form.moved_at,
          counterparty: (form.counterparty || '').trim() || null,
          reference: form.reference.trim() || null,
          notes: form.notes.trim() || null,
          movement_type: form.movement_type,
          items,
          ...(isPurchase.value ? { withholdings: typedWithholdings } : {}),
        })
      : await kardexService.createKardexMovement({
          document_type_id: form.document_type_id,
          movement_type: form.movement_type,
          items,
          moved_at: form.moved_at,
          counterparty: (form.counterparty || '').trim() || undefined,
          reference: form.reference.trim() || undefined,
          notes: form.notes.trim() || undefined,
          ...(typedWithholdings.length ? { withholdings: typedWithholdings } : {}),
          ...(isPurchase.value && electronicInvoice.value && 'draft_id' in electronicInvoice.value
            ? { electronic_invoice_id: electronicInvoice.value.draft_id }
            : {}),
        })
    notify(result.message || (edited ? 'Movimiento actualizado en el kardex' : 'Movimiento registrado en el kardex'), 'success')
    movementDialog.value = false
    load()
  } catch (error: any) {
    // The API indexes the lines it was sent, blank ones already dropped.
    const errors: Record<string, string[]> = error?.response?.data?.errors ?? {}
    for (const [key, messages] of Object.entries(errors)) {
      const [, index, field] = /^items\.(\d+)\.(\w+)$/.exec(key) ?? []
      const line = index !== undefined ? lines[Number(index)] : undefined
      if (line && field) line.error = { field: LINE_FIELDS[field] ?? 'product', text: messages[0] ?? '' }
    }
    movementError.value = errorMessage(
      error,
      edited
        ? 'No fue posible guardar los cambios del movimiento. Inténtalo de nuevo.'
        : 'No fue posible registrar el movimiento. Inténtalo de nuevo.',
    )
  } finally {
    savingMovement.value = false
  }
}

const notify = (text: string, color = 'error') => {
  snackbar.value = { show: true, text, color }
}

const canEditKardex = computed(() => !!authStore.user?.can_edit_kardex)
// Fecha, Doc., Referencia (+ Producto) before the amounts; the balances, Usuario (+ edit) after.
const leadingColumns = computed(() => (showProductColumn.value ? 4 : 3))
const trailingColumns = computed(() => (canEditKardex.value ? 5 : 4))

const movementLabel = (m: KardexMovement) => [m.document_code, m.reference].filter(Boolean).join(' ')
const editedText = (m: KardexMovement) =>
  `Editado${m.edited_by ? ` por ${m.edited_by}` : ''} el ${formatDateTime(m.edited_at)}`
const movementDay = (m: KardexMovement) => toIsoDate(new Date(m.moved_at))

// Rows typed together share a batch, so the pencil reopens every line of the
// document, even the ones the product filter hides.
const editDocument = async (m: KardexMovement) => {
  if (loadingDocument.value !== null) return
  loadingDocument.value = m.id
  try {
    const document = m.batch ? await kardexService.report({ batch: m.batch }) : null
    const found = document?.movements ?? []
    const rows = found.length > 0 ? found : [m]
    const header = rows.find(row => row.id === m.id) ?? rows[0]!
    editedMovement.value = header
    movementForm.value = {
      document_type_id: documentTypes.value.find(t => t.code === header.document_code)?.id ?? null,
      movement_type: header.movement_type,
      moved_at: movementDay(header),
      counterparty: header.counterparty ?? '',
      reference: header.reference ?? '',
      notes: header.notes ?? '',
    }
    movementLines.value = rows.map(row => ({
      key: ++lineKeys,
      saved: row,
      product_id: row.product.id,
      quantity: Number(row.quantity),
      // The cost was typed before taxes: the ones that are cost went on top of it.
      unit_cost: Number(row.unit_cost_before_taxes ?? row.unit_cost),
      tax_ids: row.tax_ids ?? (row.tax_id ? [row.tax_id] : []),
      error: null,
    }))
    withholdings.value = (document?.withholdings ?? []).map(row => ({ ...row }))
    electronicInvoice.value = document?.electronic_invoice ?? null
    // What the document already kept is what was typed: it is not re-suggested.
    withholdingsTouched.value = true
    movementError.value = ''
    movementDialog.value = true
  } catch (error) {
    notify(errorMessage(error, 'No fue posible cargar el movimiento. Inténtalo de nuevo.'))
  } finally {
    loadingDocument.value = null
  }
}

// Cada consulta lleva su número: si una anterior responde tarde (staging es
// lento), no pisa la tabla del filtro que el usuario eligió después.
let latestRequest = 0

const load = async () => {
  const requestId = ++latestRequest
  loading.value = true
  const applied = { ...filters.value }
  try {
    const result = await kardexService.report(applied)
    if (requestId !== latestRequest) return
    report.value = result
    loadedFilters.value = applied
  } catch (error: any) {
    if (requestId !== latestRequest) return
    notify(errorMessage(error, 'No fue posible cargar el kardex. Inténtalo de nuevo.'))
  } finally {
    if (requestId === latestRequest) loading.value = false
  }
}

const exportExcel = async () => {
  exporting.value = true
  try {
    await kardexService.export(filters.value)
  } catch (error) {
    notify(errorMessage(error, 'No fue posible exportar el kardex. Inténtalo de nuevo.'))
  } finally {
    exporting.value = false
  }
}

// Cambiar un filtro consulta solo. Se espera un momento porque las fechas
// se escriben de a poco y no vale la pena una consulta por tecla.
let reloadTimer: ReturnType<typeof setTimeout> | undefined

watch(
  filters,
  () => {
    clearTimeout(reloadTimer)
    reloadTimer = setTimeout(load, 300)
  },
  { deep: true },
)

onMounted(async () => {
  try {
    const [productList, docTypes] = await Promise.all([
      productsService.getAll(),
      kardexService.documentTypes(),
    ])
    products.value = productList
    documentTypes.value = docTypes
  } catch (error) {
    notify(errorMessage(error, 'No fue posible cargar los filtros. Inténtalo de nuevo.'))
  }
  try {
    taxes.value = await kardexService.taxes()
  } catch (error) {
    notify(errorMessage(error, 'No fue posible cargar los impuestos. Inténtalo de nuevo.'))
  }
  // Optional: without them a purchase is typed with no suggestion and the IVA follows the tax's flag.
  kardexService.withholdingConcepts().then(({ concepts }) => (withholdingConcepts.value = concepts)).catch(() => {})
  billingService.getBusiness().then(business => (companyChargesIva.value = business.tax_regime !== 'simplified')).catch(() => {})
  // Terceros para el selector; si fallan, el combobox queda como texto libre.
  try {
    const [sup, cust] = await Promise.all([
      billingService.getSuppliers(),
      billingService.getCustomers().catch(() => [] as Customer[]),
    ])
    suppliers.value = sup
    customers.value = cust
  } catch {
    // sin terceros el movimiento se registra escribiendo el nombre a mano
  }
  await load()
})
</script>
