<template>
  <v-row>
    <!-- Categorías principales en el orden de la app de meseros; de lado a lado, sin empujar la lista. -->
    <v-col v-if="menu.length > 1" cols="12" class="pb-0">
      <v-slide-group>
        <v-chip
          v-for="option in categoryOptions"
          :key="option.id ?? 'all'"
          size="small"
          class="mr-2"
          role="button"
          :aria-pressed="category === option.id"
          :color="category === option.id ? 'primary' : undefined"
          :variant="category === option.id ? 'flat' : 'tonal'"
          @click="category = option.id"
        >
          {{ option.label }}
        </v-chip>
      </v-slide-group>
    </v-col>

    <!-- Catálogo: un clic agrega una unidad -->
    <v-col cols="12" md="7">
      <!--
        The customer buys at a price list: the prices below are that list's.
        With "Cambiar precio en pedidos" it also says the base prices and
        lets the seller choose another list for the whole order.
      -->
      <v-alert
        v-if="priceList || priceLists"
        type="info"
        variant="tonal"
        density="compact"
        icon="mdi-tag-multiple"
        class="mb-2"
      >
        <div class="d-flex align-center flex-wrap ga-2">
          <span class="flex-grow-1">{{ priceList ? `Precios de la lista «${priceList}»` : BASE_PRICES_BANNER }}</span>
          <v-menu v-if="priceLists" location="bottom end">
            <template #activator="{ props: menuProps }">
              <v-btn
                v-bind="menuProps"
                size="small"
                variant="text"
                append-icon="mdi-chevron-down"
                aria-label="Cambiar la lista de precios del pedido"
              >
                Cambiar
              </v-btn>
            </template>
            <v-list density="compact" class="py-0" aria-label="Lista de precios del pedido">
              <v-list-item
                v-for="option in listChoices"
                :key="String(option.value)"
                :title="option.title"
                :subtitle="option.subtitle"
                :active="option.value === (priceListChoice ?? null)"
                color="primary"
                @click="$emit('choose-list', option.value)"
              />
            </v-list>
          </v-menu>
        </div>
      </v-alert>
      <v-text-field
        v-model="search"
        prepend-inner-icon="mdi-magnify"
        label="Buscar producto"
        density="compact"
        hide-details
        clearable
        class="mb-2"
      />

      <div v-if="loading" class="text-center py-8">
        <v-progress-circular indeterminate color="primary" />
      </div>

      <v-list v-else density="compact" class="picker-list border rounded">
        <v-list-item
          v-for="item in filteredItems"
          :key="item.id"
          :title="item.name"
          :subtitle="item.sold_by_fraction ? `${money(priceOf(item))} / ${fractionUnitOf(item)}` : money(priceOf(item))"
          @click="$emit('add', item, guest)"
        >
          <template #append>
            <v-icon color="primary">mdi-plus-circle</v-icon>
          </template>
        </v-list-item>

        <v-list-item v-if="filteredItems.length === 0">
          <v-list-item-title class="text-medium-emphasis">
            {{ items.length === 0 ? 'No hay productos en el menú' : 'Sin resultados' }}
          </v-list-item-title>
        </v-list-item>
      </v-list>
    </v-col>

    <!-- Lo que lleva el pedido -->
    <v-col cols="12" md="5">
      <h4 class="mb-2">En el pedido</h4>

      <!--
        Cuentas separadas: se elige la persona ANTES de tocar los productos
        y todo lo que se agregue va para ella. Sin separar, todo es
        "compartido" y la mesa paga junta.
      -->
      <div class="d-flex align-center flex-wrap ga-1 mb-2">
        <span class="text-caption text-medium-emphasis mr-1">Para:</span>
        <v-chip
          size="small"
          :color="guest === null ? 'primary' : undefined"
          :variant="guest === null ? 'flat' : 'tonal'"
          @click="setGuest(null)"
        >
          Compartido
        </v-chip>
        <v-chip
          v-for="n in guestCount"
          :key="n"
          size="small"
          :color="guest === n ? 'primary' : undefined"
          :variant="guest === n ? 'flat' : 'tonal'"
          @click="setGuest(n)"
        >
          {{ guestLabel(n, guestNames) }}
          <!-- Lapicito: renombrar la persona (por defecto "Persona N"). -->
          <v-icon size="x-small" class="ml-1" title="Editar nombre" @click.stop="startEdit(n)">
            mdi-pencil
          </v-icon>
        </v-chip>
        <v-chip size="small" variant="outlined" prepend-icon="mdi-account-plus" @click="addGuest">
          Persona
        </v-chip>
      </div>

      <!-- Editor de nombre en línea de la persona seleccionada. -->
      <div v-if="editingGuest !== null" class="d-flex align-center ga-2 mb-2">
        <v-text-field
          v-model="editingName"
          :label="`Nombre de la Persona ${editingGuest}`"
          :placeholder="`Persona ${editingGuest}`"
          density="compact"
          hide-details
          autofocus
          maxlength="40"
          max-width="260"
          @keyup.enter="confirmEdit"
        />
        <v-btn size="small" color="primary" variant="tonal" @click="confirmEdit">Guardar</v-btn>
        <v-btn size="small" variant="text" @click="editingGuest = null">Cancelar</v-btn>
      </div>

      <p v-if="selection.length === 0" class="text-medium-emphasis text-body-2">
        Todavía no has agregado productos.
      </p>

      <v-list v-else density="compact">
        <template v-for="line in selection" :key="`${line.menu_item_id}-${line.guest_number ?? 0}`">
          <v-list-item class="px-0">
            <v-list-item-title class="text-body-2">
              <v-chip
                v-if="line.guest_number"
                size="x-small"
                color="primary"
                variant="tonal"
                class="mr-1"
              >
                {{ guestLabel(line.guest_number, guestNames) }}
              </v-chip>
              {{ line.name }}
            </v-list-item-title>
            <v-list-item-subtitle>
              {{ money(lineTotal(line.unit_price, line.quantity)) }}
              <span v-if="line.unit"> · {{ money(line.unit_price) }} / {{ line.unit }}</span>
              <span v-else class="text-caption"> · {{ money(line.unit_price) }} c/u</span>
              <v-chip v-if="line.price_changed" size="x-small" variant="tonal" class="ml-1">Precio cambiado</v-chip>
            </v-list-item-subtitle>

            <template v-if="canEditPrices || !line.unit" #append>
              <div class="d-flex align-center">
                <v-btn
                  v-if="canEditPrices"
                  icon="mdi-pencil-outline"
                  size="x-small"
                  variant="text"
                  class="mr-1"
                  :aria-label="`Cambiar el precio de ${line.name}`"
                  @click="startPrice(line)"
                />
                <template v-if="!line.unit">
                  <v-btn
                    icon="mdi-minus"
                    size="x-small"
                    variant="tonal"
                    color="secondary"
                    :aria-label="`Quitar una unidad de ${line.name}`" @click="$emit('remove', line)"
                  />
                  <span class="mx-2 font-weight-bold">{{ line.quantity }}</span>
                  <v-btn
                    icon="mdi-plus"
                    size="x-small"
                    variant="tonal"
                    color="secondary"
                    :aria-label="`Agregar una unidad de ${line.name}`" @click="$emit('add', { id: line.menu_item_id, name: line.name, final_price: line.unit_price }, line.guest_number)"
                  />
                </template>
              </div>
            </template>
          </v-list-item>
          <!-- Lo pesado se escribe como lo marca la balanza ("1,375", coma o punto), debajo del nombre para que este no se corte. -->
          <div v-if="line.unit" class="d-flex align-center mb-2">
            <v-btn
              icon="mdi-minus"
              size="x-small"
              variant="tonal"
              color="secondary"
              :aria-label="`Quitar ${lineQuantity(quantityStep(line.unit), line.unit)} de ${line.name}`" @click="$emit('remove', line)"
            />
            <MoneyField
              quantity
              :decimals="authStore.quantityDecimals"
              :model-value="line.quantity"
              :suffix="line.unit"
              :aria-label="`Cantidad de ${line.name} en ${line.unit}`"
              density="compact"
              variant="outlined"
              hide-details="auto"
              width="140"
              class="mx-2 flex-grow-0"
              @update:model-value="(value: number | null) => value && value > 0 && $emit('quantity', line, value)"
            />
            <v-btn
              icon="mdi-plus"
              size="x-small"
              variant="tonal"
              color="secondary"
              :aria-label="`Agregar ${lineQuantity(quantityStep(line.unit), line.unit)} de ${line.name}`" @click="$emit('add', { id: line.menu_item_id, name: line.name, final_price: line.unit_price }, line.guest_number)"
            />
          </div>
          <!-- The product lets the seller pick: its base price or one of its lists' (no grant needed). -->
          <v-select
            v-if="(line.price_options?.length ?? 0) > 1"
            :model-value="line.price_list_id ?? BASE"
            :items="optionItems(line)"
            :label="`Precio de ${line.name}`"
            density="compact"
            variant="outlined"
            hide-details
            class="mb-2"
            @update:model-value="(value: number) => pick(line, value)"
          />
          <!-- "Cambiar precio en pedidos": another price for this line only (per unit of a weighed one), under it at full width. -->
          <div v-if="editingPrice === line" class="d-flex align-center flex-wrap ga-2 mb-2">
            <MoneyField
              v-model="editingPriceValue"
              :label="`Precio de ${line.name}`"
              density="compact"
              hide-details
              autofocus
              class="flex-grow-1"
              @keyup.enter="confirmPrice"
            />
            <v-btn size="small" color="primary" variant="tonal" @click="confirmPrice">Aplicar</v-btn>
            <v-btn size="small" variant="text" @click="editingPrice = null">Cancelar</v-btn>
          </div>
        </template>
      </v-list>
    </v-col>
  </v-row>
</template>

<script setup lang="ts">
import { lineQuantity, money, quantityStep } from '@/utils/money'
import MoneyField from './MoneyField.vue'
import { useAuthStore } from '@/stores/auth'
import { computed, ref, watch } from 'vue';
import type { MenuCategoryNode, OrderPriceList } from '@/services/menuService';
import type { PriceListOverride } from '@/services/ordersService';
import { BASE_PRICE_OPTION, BASE_PRICES_BANNER, customerPriceListOption } from '@/utils/labels';
import { fractionUnitOf, guestLabel, guestsIn, lineTotal, priceOf, priceOptionTitle, type PickedLine, type PriceOption } from '@/utils/orderLines';

// The kilos of a line take the company's decimals (Configuración).
const authStore = useAuthStore()

const props = defineProps<{
  /** El menú de los meseros (`/menu/categories`): categorías principales con sus subcategorías. */
  menu: MenuCategoryNode[];
  loading?: boolean;
  selection: PickedLine[];
  /** Personas que ya tiene el pedido abierto (para seguir numerando desde ahí) */
  existingGuests?: number;
  /** Nombres de las personas (número→nombre); sin nombre se muestra "Persona N". */
  guestNames?: Record<number, string>;
  /** The price list the menu is priced at (the order's, else its customer's), or null: the base prices. */
  priceList?: string | null;
  /**
   * The active lists the seller may choose for the whole order; only with
   * "Cambiar precio en pedidos" (undefined: the banner only informs).
   */
  priceLists?: OrderPriceList[];
  /** The order's choice: null follows the customer's list. */
  priceListChoice?: PriceListOverride;
  /** The customer's own list, for "Lista del cliente (X)". */
  customerPriceList?: string | null;
  /** "Cambiar precio en pedidos": each line's price can be typed (the API checks it again). */
  canEditPrices?: boolean;
}>();

const emit = defineEmits<{
  add: [item: any, guest: number | null];
  remove: [line: PickedLine];
  /** A weighed line typed by hand: its new quantity (> 0, up to three decimals). */
  quantity: [line: PickedLine, value: number];
  rename: [guest: number, name: string];
  price: [line: PickedLine, price: number];
  /** One of the product's list prices, picked for this line. */
  pick: [line: PickedLine, option: PriceOption];
  /** Another list for the whole order: its automatic lines take it. */
  'choose-list': [choice: PriceListOverride];
}>();

const listChoices = computed(() => [
  { value: null as PriceListOverride, title: customerPriceListOption(props.customerPriceList ?? null), subtitle: 'Automático por cliente o segmento' },
  { value: 'base' as PriceListOverride, title: BASE_PRICE_OPTION, subtitle: undefined as string | undefined },
  ...(props.priceLists ?? []).map(list => ({ value: list.id as PriceListOverride, title: list.name, subtitle: list.description ?? undefined })),
]);

// A select cannot hold null as a value: the base price is 0, never a list id.
const BASE = 0;
const optionItems = (line: PickedLine) =>
  (line.price_options ?? []).map(option => ({ title: priceOptionTitle(option, money), value: option.price_list_id ?? BASE }));
const pick = (line: PickedLine, value: number) => {
  const option = line.price_options?.find(candidate => (candidate.price_list_id ?? BASE) === value);
  if (option) emit('pick', line, option);
};

// The line whose price is being typed, inline as a person's name is.
const editingPrice = ref<PickedLine | null>(null);
const editingPriceValue = ref<number | null>(null);
const startPrice = (line: PickedLine) => {
  editingPrice.value = line;
  editingPriceValue.value = line.unit_price;
};
const confirmPrice = () => {
  if (editingPrice.value && editingPriceValue.value !== null) {
    emit('price', editingPrice.value, editingPriceValue.value);
  }
  editingPrice.value = null;
};

const search = ref('');

// Edición del nombre de una persona (lapicito).
const editingGuest = ref<number | null>(null);
const editingName = ref('');
const startEdit = (n: number) => {
  editingGuest.value = n;
  editingName.value = props.guestNames?.[n] ?? '';
};
const confirmEdit = () => {
  if (editingGuest.value === null) return;
  emit('rename', editingGuest.value, editingName.value.trim());
  editingGuest.value = null;
};

// Persona activa: a ella van los productos que se agreguen.
const guest = ref<number | null>(null);
const extraGuests = ref(0);

const guestCount = computed(() =>
  Math.max(props.existingGuests ?? 0, guestsIn(props.selection), extraGuests.value),
);

const setGuest = (value: number | null) => {
  guest.value = value;
};

const addGuest = () => {
  extraGuests.value = guestCount.value + 1;
  guest.value = extraGuests.value;
};

// Al vaciar la selección (diálogo nuevo) se vuelve a "compartido".
watch(() => props.selection.length, (length) => {
  if (length === 0) {
    guest.value = null;
    extraGuests.value = 0;
  }
});

// A main category brings what its subcategories hold: the waiter app opens them inside it.
const itemsOf = (node: MenuCategoryNode): MenuCategoryNode['items'] => [...node.items, ...node.children.flatMap(itemsOf)];

const items = computed(() =>
  props.menu.flatMap(root => itemsOf(root).map(item => ({ ...item, categoryId: root.id }))),
);

// Filtro por categoría (null = todas); cada vez que se recarga el menú vuelve a "Todas".
const category = ref<number | null>(null);
const categoryOptions = computed(() => [
  { id: null, label: 'Todas' },
  ...props.menu.map(root => ({ id: root.id, label: root.icon ? `${root.icon} ${root.name}` : root.name })),
]);
watch(() => props.menu, () => {
  category.value = null;
});

const filteredItems = computed(() => {
  const term = (search.value || '').toLowerCase().trim();

  return items.value.filter(item =>
    (category.value === null || item.categoryId === category.value)
    && (!term || item.name.toLowerCase().includes(term)),
  );
});
</script>

<style scoped>
/* La lista scrollea sola para que el diálogo no crezca sin control. */
.picker-list {
  max-height: 320px;
  overflow-y: auto;
}
</style>
