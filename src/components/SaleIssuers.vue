<template>
  <!-- Segundo emisor: a natural person not obligated to invoice who sells
       their own products here, with a cuenta de cobro under their name. Which
       products are theirs is set here, so nobody chooses the document when charging. -->
  <v-card class="pa-4">
    <div class="d-flex flex-wrap align-center ga-2 mb-1">
      <h2 class="text-h6">Otros emisores</h2>
      <v-spacer />
      <LockableButton color="primary" variant="tonal" icon="mdi-plus" @click="edit(null)">Agregar emisor</LockableButton>
    </div>
    <p class="text-body-2 text-medium-emphasis mb-3">
      Para otra persona que vende sus propios productos en tu negocio y no está obligada a facturar. Lo que venda sale con
      una cuenta de cobro a su nombre y con su cédula, y no suma en las ventas de tu empresa. Lo que vende tu empresa sigue
      saliendo con el documento de tu empresa.
    </p>

    <v-progress-linear v-if="loading" indeterminate class="mb-3" />
    <v-list v-else-if="issuers.length" class="border rounded" lines="three">
      <v-list-item v-for="issuer in issuers" :key="issuer.id" :title="issuer.name">
        <v-list-item-subtitle>
          {{ issuer.document_type }} {{ issuer.document_number }} · Próxima cuenta de cobro {{ issuer.prefix }}-{{ issuer.last_number + 1 }}
        </v-list-item-subtitle>
        <div class="text-body-2 mt-1">
          {{ issuer.products.length ? issuer.products.map(p => p.name).join(', ') : 'Sin productos: todavía no vende nada.' }}
        </div>
        <div class="text-caption text-medium-emphasis">Vendió {{ money(issuer.year_sales) }} este año en tu negocio</div>
        <template #append>
          <v-chip v-if="!issuer.active" size="small" variant="tonal" class="mr-2">Inactivo</v-chip>
          <v-btn v-else variant="text" size="small" @click="chooseProducts(issuer)">Productos</v-btn>
          <v-btn icon="mdi-pencil" variant="text" size="small" :aria-label="`Editar a ${issuer.name}`" @click="edit(issuer)" />
        </template>
      </v-list-item>
    </v-list>
    <p v-if="issuers.length" class="text-caption text-medium-emphasis mt-2">
      Una persona deja de estar entre los no obligados a facturar, entre otras cosas, cuando sus ingresos del año llegan a
      3.500 UVT (cuentan todos, no solo los de aquí). Revísalo con el contador.
    </p>
    <v-alert v-if="error && !dialog && !productsOf" type="error" variant="tonal" density="compact" class="mt-2">{{ error }}</v-alert>
    <v-alert v-if="success" type="success" variant="tonal" density="compact" class="mt-2">{{ success }}</v-alert>

    <v-dialog v-model="dialog" max-width="620" persistent scrollable>
      <v-card>
        <v-card-title>{{ editing ? 'Editar emisor' : 'Agregar emisor' }}</v-card-title>
        <v-card-text>
          <v-row dense>
            <v-col cols="12">
              <v-text-field v-model="form.name" label="Nombre completo" hint="Como aparece en su cédula" persistent-hint />
            </v-col>
            <v-col cols="12" sm="5">
              <v-select v-model="form.document_type" :items="documentTypes" label="Tipo de documento" :disabled="numbered" />
            </v-col>
            <v-col cols="12" sm="7">
              <v-text-field v-model="form.document_number" label="Número de documento" :disabled="numbered" />
            </v-col>
            <v-col cols="12" sm="5">
              <v-text-field
                v-model="form.prefix"
                label="Prefijo de sus cuentas de cobro"
                maxlength="6"
                :hint="`Saldrán como ${form.prefix.trim().toUpperCase() || 'MR'}-${(editing?.last_number ?? 0) + 1}`"
                persistent-hint
              />
            </v-col>
            <v-col cols="12" sm="7">
              <v-text-field v-model="form.phone" label="Teléfono (opcional)" />
            </v-col>
            <v-col cols="12" sm="7">
              <v-text-field v-model="form.address" label="Dirección (opcional)" />
            </v-col>
            <v-col cols="12" sm="5">
              <v-text-field v-model="form.city" label="Ciudad (opcional)" />
            </v-col>
          </v-row>
          <v-switch v-if="editing" v-model="form.active" color="primary" inset hide-details label="Activo" />
          <template v-else>
            <v-checkbox
              v-model="declared"
              color="primary"
              hide-details
              label="Confirmo que esta persona no está obligada a facturar, que vende estos productos por su cuenta y que declara este ingreso como suyo."
            />
            <p class="text-caption text-medium-emphasis mt-1">
              No sirve para repartir las ventas de tu empresa: si los productos son de tu empresa, van con el documento de tu empresa.
            </p>
          </template>
          <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-2">{{ error }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="dialog = false">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :loading="saving" :disabled="!editing && !declared" @click="save">Guardar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :model-value="!!productsOf" max-width="620" persistent scrollable>
      <v-card v-if="productsOf">
        <v-card-title>Productos de {{ productsOf.name }}</v-card-title>
        <v-card-text>
          <v-autocomplete
            v-model="productIds"
            :items="productOptions"
            :loading="loadingProducts"
            label="Productos que vende"
            hint="Desde ahora salen a su nombre. Los pedidos que ya los tenían no cambian."
            persistent-hint
            multiple
            chips
            closable-chips
          />
          <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3">{{ error }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="productsOf = null">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :loading="saving" :disabled="loadingProducts" @click="saveProducts">Guardar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import invoicingService, { type SaleIssuer } from '../services/invoicingService'
import { productsService } from '../services/productsService'
import { errorMessage } from '@/utils/errors'
import { money } from '@/utils/money'
import LockableButton from './LockableButton.vue'

const documentTypes = [
  { value: 'CC', title: 'Cédula de ciudadanía' },
  { value: 'CE', title: 'Cédula de extranjería' },
]
const emptyForm = () => ({
  name: '', document_type: 'CC' as SaleIssuer['document_type'], document_number: '', prefix: '', phone: '', address: '', city: '', active: true,
})

const issuers = ref<SaleIssuer[]>([])
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const success = ref('')

const dialog = ref(false)
const editing = ref<SaleIssuer | null>(null)
const form = ref(emptyForm())
const declared = ref(false)
/** With numbers issued, the ID is on documents already printed. */
const numbered = computed(() => (editing.value?.last_number ?? 0) > 0)

const productsOf = ref<SaleIssuer | null>(null)
const productIds = ref<number[]>([])
const productOptions = ref<{ value: number; title: string }[]>([])
const loadingProducts = ref(false)

const edit = (issuer: SaleIssuer | null) => {
  editing.value = issuer
  form.value = issuer
    ? {
        name: issuer.name, document_type: issuer.document_type, document_number: issuer.document_number, prefix: issuer.prefix,
        phone: issuer.phone ?? '', address: issuer.address ?? '', city: issuer.city ?? '', active: issuer.active,
      }
    : emptyForm()
  declared.value = false
  error.value = ''
  success.value = ''
  dialog.value = true
}

const run = async (action: () => Promise<{ issuers: SaleIssuer[]; message: string }>, fallback: string): Promise<boolean> => {
  saving.value = true
  error.value = ''
  try {
    const result = await action()
    issuers.value = result.issuers
    success.value = result.message
    return true
  } catch (e) {
    error.value = errorMessage(e, fallback)
    return false
  } finally {
    saving.value = false
  }
}

const save = async () => {
  const { active, ...data } = form.value
  const saved = await run(
    () => invoicingService.saveIssuer(editing.value?.id ?? null, {
      ...data,
      phone: data.phone.trim() || null,
      address: data.address.trim() || null,
      city: data.city.trim() || null,
      ...(editing.value ? { active } : { declared: declared.value }),
    }),
    'No fue posible guardar el emisor.',
  )
  if (saved) dialog.value = false
}

const chooseProducts = async (issuer: SaleIssuer) => {
  productsOf.value = issuer
  productIds.value = issuer.products.map(product => product.id)
  productOptions.value = issuer.products.map(product => ({ value: product.id, title: product.name }))
  error.value = ''
  success.value = ''
  loadingProducts.value = true
  try {
    // What could never be theirs is left out; the API says why for the rest.
    productOptions.value = (await productsService.getAll('final'))
      .filter(product => product.sale_issuer?.id === issuer.id
        || (!product.sale_issuer && !product.consignor_id && !product.is_combo && !product.taxes?.length))
      .map(product => ({ value: product.id, title: product.name }))
  } catch (e) {
    error.value = errorMessage(e, 'No fue posible cargar los productos.')
  } finally {
    loadingProducts.value = false
  }
}

const saveProducts = async () => {
  const issuer = productsOf.value
  if (!issuer) return
  if (await run(() => invoicingService.saveIssuerProducts(issuer.id, productIds.value), 'No fue posible guardar los productos.')) {
    productsOf.value = null
  }
}

onMounted(async () => {
  try {
    issuers.value = await invoicingService.issuers()
  } catch (e) {
    error.value = errorMessage(e, 'No fue posible cargar los otros emisores.')
  } finally {
    loading.value = false
  }
})
</script>
