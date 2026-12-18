<template>
  <v-container fluid>
    <v-row>
      <v-col cols="12">
        <div class="d-flex justify-space-between align-center flex-wrap ga-2 mb-4">
          <div>
            <h1 class="text-h4">Productos</h1>
            <p class="text-body-1 text-medium-emphasis">
              {{ hasRecipes
                ? 'Materias primas, productos intermedios y finales'
                : 'Lo que vendes y su inventario' }}
            </p>
          </div>
          <div class="d-flex ga-2">
            <LockableButton
              v-if="isAdmin"
              icon="mdi-file-excel"
              color="primary"
              variant="tonal"
              size="large"
              @click="importDialog = true"
            >
              Importar Excel
            </LockableButton>
            <LockableButton icon="mdi-plus" color="primary" size="large" @click="openDialog()">
              Nuevo producto
            </LockableButton>
          </div>
        </div>
      </v-col>
    </v-row>

    <!-- Same products at other prices for some customers: a view of this page, not another page. -->
    <v-tabs v-model="view" color="primary" density="compact" class="mb-4">
      <v-tab value="products">Productos</v-tab>
      <v-tab value="price-lists">Listas de precios</v-tab>
    </v-tabs>

    <PriceListsPanel v-if="view === 'price-lists'" @message="showMessage" />

    <template v-else>
    <!-- Filtros -->
    <v-row>
      <v-col cols="12">
        <v-card class="mb-4">
          <v-card-text>
            <v-row align="center">
              <v-col cols="12" md="3">
                <v-tabs v-if="hasRecipes" v-model="tipoFilter" color="primary" density="compact">
                  <v-tab value="">Todos</v-tab>
                  <v-tab value="raw_material">Materias primas</v-tab>
                  <v-tab value="intermediate">Intermedios</v-tab>
                  <v-tab value="final">Finales</v-tab>
                </v-tabs>
              </v-col>
              <v-col cols="12" md="4">
                <v-text-field
                  v-model="search"
                  prepend-inner-icon="mdi-magnify"
                  label="Buscar"
                  placeholder="Nombre, SKU o código de barras"
                  clearable
                  hide-details
                  density="compact"
                />
              </v-col>
              <v-col cols="12" md="3">
                <v-select
                  v-model="filterCategoria"
                  :items="categoryOptions"
                  :item-title="(c: any) => c.path || c.name"
                  item-value="id"
                  label="Categoría"
                  clearable
                  hide-details
                  density="compact"
                />
              </v-col>
              <v-col cols="12" md="2">
                <v-select
                  v-model="menuFilter"
                  :items="menuFilterOptions"
                  label="Menú"
                  clearable
                  hide-details
                  density="compact"
                />
              </v-col>
            </v-row>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <!-- Tabla de productos -->
    <v-row>
      <v-col cols="12">
        <v-card>
          <v-data-table-server
            v-model:page="page"
            v-model:items-per-page="perPage"
            v-model:sort-by="sortBy"
            :headers="headers"
            :items="products"
            :items-length="total"
            :items-per-page-options="PAGE_SIZE_OPTIONS"
            :loading="loading"
            class="elevation-0"
          >
            <template #item.image_url="{ item }">
              <v-avatar v-if="item.image_url" size="36" rounded="lg">
                <v-img :src="resolveImageUrl(item.image_url)" cover />
              </v-avatar>
              <v-icon v-else class="text-medium-emphasis" size="small">mdi-image-outline</v-icon>
            </template>
            <template #item.unit="{ item }">
              <span class="text-no-wrap">{{ item.unit }}</span>
              <v-chip v-if="item.sold_by_fraction" size="x-small" color="secondary" variant="tonal" class="ml-1">
                Por fracción
              </v-chip>
            </template>
            <template #item.type="{ item }">
              <v-chip color="secondary" :prepend-icon="getTipoIcon(item.type)" size="small">
                {{ getTipoLabel(item.type) }}
              </v-chip>
            </template>
            <template #item.current_stock="{ item }">
              <span v-if="item.tracks_stock === false" class="text-medium-emphasis">No aplica</span>
              <div v-else-if="item.current_stock !== null && item.current_stock !== undefined" class="d-flex align-center ga-1">
                <v-chip 
                  :color="getStockColor(item)" 
                  size="small"
                  @click="openStockDialog(item)"
                  class="cursor-pointer"
                >
                  {{ quantity(item.current_stock) }} {{ item.unit }}
                </v-chip>
                <v-tooltip v-if="item.allows_negative_stock === false" text="Sin ventas en rojo">
                  <template #activator="{ props }">
                    <v-icon
                      v-bind="props"
                      size="small"
                      class="text-medium-emphasis"
                      role="img"
                      aria-hidden="false"
                      aria-label="Sin ventas en rojo"
                    >
                      mdi-lock-outline
                    </v-icon>
                  </template>
                </v-tooltip>
              </div>
              <v-btn 
                v-else
                size="small" 
                variant="text" 
                color="primary"
                @click="openStockDialog(item)"
              >
                Definir
              </v-btn>
            </template>
            <template #item.minimum_stock="{ item }">
              <span v-if="item.tracks_stock === false" class="text-medium-emphasis">No aplica</span>
              <span v-else-if="item.minimum_stock">
                {{ quantity(item.minimum_stock) }} {{ item.unit }}
              </span>
              <span v-else class="text-medium-emphasis">-</span>
            </template>
            <template #item.unit_cost="{ item }">
              <span v-if="item.unit_cost" class="font-weight-bold">
                {{ preciseMoney(item.unit_cost) }}/{{ item.unit }}
              </span>
              <span v-else class="text-medium-emphasis">-</span>
            </template>
            <template #item.sale_price="{ item }">
              <span v-if="item.sale_price" class="font-weight-bold">
                {{ money(item.sale_price) }}
              </span>
              <span v-else class="text-medium-emphasis">-</span>
            </template>
            <template #item.estimated_cost="{ item }">
              <span v-if="item.estimated_cost">
                {{ preciseMoney(item.estimated_cost) }}
              </span>
              <span v-else class="text-medium-emphasis">-</span>
            </template>
            <template #item.name="{ item }">
              {{ item.name }}
              <v-chip v-if="item.is_combo" size="x-small" variant="tonal" prepend-icon="mdi-package-variant-closed" class="ml-1">Combo</v-chip>
              <!-- Its units are a supplier's: they come in and are settled in Consignación. -->
              <v-chip v-if="item.consignor" size="x-small" variant="tonal" color="secondary" prepend-icon="mdi-handshake-outline" class="ml-1">
                Consignación: {{ item.consignor.name }}
              </v-chip>
              <v-chip v-if="item.active === false" size="x-small" variant="tonal" class="ml-1">Inactivo</v-chip>
            </template>
            <template #item.category="{ item }">
              <v-chip v-if="item.category" size="small" variant="tonal">
                {{ item.category.name }}
              </v-chip>
              <v-tooltip v-else :text="NO_CATEGORY_WARNING">
                <template #activator="{ props }">
                  <v-chip v-bind="props" size="small" color="warning" variant="tonal" prepend-icon="mdi-alert-outline">
                    Sin categoría
                  </v-chip>
                </template>
              </v-tooltip>
            </template>
            <template #item.in_menu="{ item }">
              <v-tooltip v-if="item.in_menu && item.menu_item && !item.category" :text="NO_CATEGORY_WARNING">
                <template #activator="{ props }">
                  <v-chip v-bind="props" color="secondary" size="small">Fuera del menú</v-chip>
                </template>
              </v-tooltip>
              <v-tooltip
                v-else-if="item.in_menu && item.menu_item"
                :text="item.menu_item.available ? 'Clic para ocultarlo del menú' : 'Clic para mostrarlo en el menú'"
              >
                <template #activator="{ props }">
                  <v-chip
                    v-bind="props"
                    :color="item.menu_item.available ? 'success' : 'secondary'"
                    size="small"
                    class="cursor-pointer"
                    @click="toggleMenuAvailability(item)"
                  >
                    {{ item.menu_item.available ? 'En el menú' : 'Oculto' }}
                  </v-chip>
                </template>
              </v-tooltip>
              <v-btn
                v-else-if="item.type === 'final'"
                size="small"
                variant="text"
                color="primary"
                @click="openDialog(item, true)"
              >
                Añadir al menú
              </v-btn>
              <span v-else class="text-medium-emphasis">-</span>
            </template>
            <template #item.actions="{ item }">
              <v-tooltip v-if="hasRecipes && item.type !== 'raw_material' && !item.is_combo" text="Gestionar receta">
                <template #activator="{ props }">
                  <v-btn
                    v-bind="props"
                    icon
                    size="small"
                    variant="text"
                    color="info"
                    :aria-label="`Receta de ${item.name}`" @click="goToRecipe(item)"
                  >
                    <v-icon size="small">mdi-food-variant</v-icon>
                  </v-btn>
                </template>
              </v-tooltip>

              <v-tooltip text="Editar producto">
                <template #activator="{ props }">
                  <v-btn v-bind="props" icon size="small" variant="text" :disabled="isReadOnly" :aria-label="`Editar ${item.name}`" @click="openDialog(item)">
                    <v-icon size="small">mdi-pencil</v-icon>
                  </v-btn>
                </template>
              </v-tooltip>

              <v-tooltip text="Eliminar producto">
                <template #activator="{ props }">
                  <v-btn v-bind="props" icon size="small" variant="text" color="error" :disabled="isReadOnly" :aria-label="`Eliminar ${item.name}`" @click="deleteProduct(item)">
                    <v-icon size="small">mdi-delete</v-icon>
                  </v-btn>
                </template>
              </v-tooltip>
            </template>
          </v-data-table-server>
        </v-card>
      </v-col>
    </v-row>
    </template>

    <!-- Dialog Producto: ancho y en columnas a propósito, para que a 1440×900
         quepa sin desplazarse (e2e productos lo comprueba) -->
    <v-dialog v-model="dialog" max-width="1280" persistent>
      <v-card>
        <v-card-title>{{ editing ? 'Editar producto' : 'Nuevo producto' }}</v-card-title>
        <v-card-text>
          <v-alert type="info" density="compact" class="mb-4" closable>
            <strong>💡 Consejo:</strong> El <strong>código SKU</strong> se genera automáticamente. Solo necesitas completar el nombre y la unidad de medida.
          </v-alert>

          <v-form ref="form" @submit.prevent="save">
            <p class="text-caption text-medium-emphasis mb-3">
              Los campos con
              <span class="text-error font-weight-bold">*</span>
              son obligatorios.
            </p>

            <v-row dense>
              <v-col cols="12" md="9">
                <v-row dense>
                  <v-col cols="12" md="6">
                    <v-text-field
                      v-model="formData.name"
                      :rules="[v => !!v || 'Nombre requerido']"
                      required
                    >
                      <template #label>
                        Nombre del producto <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                      </template>
                    </v-text-field>
                  </v-col>
                  <v-col cols="12" sm="6" md="3">
                    <v-text-field
                      v-model="formData.sku"
                      label="SKU (opcional)"
                      :hint="!formData.sku?.trim() ? `Se generará: ${skuPreview}` : 'Código interno'"
                      persistent-hint
                      placeholder="Automático"
                    />
                  </v-col>
                  <v-col cols="12" sm="6" md="3">
                    <v-text-field
                      v-model="formData.barcode"
                      label="Código de barras"
                      hint="Escanéalo o escríbelo"
                      persistent-hint
                      placeholder="Opcional"
                    />
                  </v-col>
                  <v-col cols="12" :md="hasRecipes ? 4 : 6">
                    <v-select
                      v-model="formData.category_id"
                      :items="categoryOptions"
                      :item-title="(c: any) => c.path || c.name"
                      item-value="id"
                      :rules="[v => v !== null || 'Elige una categoría o «Sin categoría»']"
                      :messages="formData.category_id === NO_CATEGORY ? NO_CATEGORY_WARNING : undefined"
                      required
                    >
                      <template #label>
                        Categoría <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                      </template>
                      <template #message="{ message }">
                        <span :class="{ 'text-warning': formData.category_id === NO_CATEGORY }">{{ message }}</span>
                      </template>
                    </v-select>
                  </v-col>
                  <v-col v-if="hasRecipes" cols="12" sm="6" md="4">
                    <v-select
                      v-model="formData.type"
                      :items="productTypeOptions"
                      :rules="[v => !!v || 'Tipo requerido']"
                      required
                    >
                      <template #label>
                        Tipo de producto <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                      </template>
                    </v-select>
                  </v-col>
                  <v-col cols="12" sm="6" :md="hasRecipes ? 4 : 6">
                    <v-combobox
                      v-model="formData.unit"
                      :items="UNIT_OPTIONS"
                      hint="Elige una o escribe la tuya"
                      persistent-hint
                      :rules="[v => !!v || 'Unidad requerida']"
                      required
                      @update:model-value="onUnitChosen"
                    >
                      <template #label>
                        Unidad de medida <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                      </template>
                    </v-combobox>
                  </v-col>
                  <!-- Kilos, litros, libras: el pedido acepta 1,25 en vez de unidades enteras. -->
                  <v-col v-if="!isCombo" cols="12" sm="6" :md="hasRecipes ? 4 : 6">
                    <v-switch
                      v-model="formData.sold_by_fraction"
                      color="primary"
                      inset
                      label="Se vende por fracción"
                      :hint="formData.sold_by_fraction
                        ? `En los pedidos escribes la cantidad con decimales, por ejemplo 1,25 ${formData.unit || 'kg'}`
                        : 'En los pedidos se vende por unidades enteras'"
                      persistent-hint
                    />
                  </v-col>
                  <v-col v-if="formData.type !== 'intermediate' && !isCombo" cols="12" sm="6" md="4">
                    <MoneyField
                      v-model="formData.unit_cost"
                      label="Precio de costo"
                      hint="¿Cuánto te cuesta a ti?"
                      persistent-hint
                      :rules="[v => (v ?? 0) >= 0 || 'Costo inválido']"
                      empty-as-zero
                    />
                  </v-col>
                  <v-col v-if="formData.type === 'final'" cols="12" sm="6" md="4">
                    <MoneyField
                      v-model="formData.sale_price"
                      :hint="marginHint"
                      persistent-hint
                      :rules="[v => (v ?? 0) > 0 || 'Precio de venta requerido']"
                      required
                    >
                      <template #label>
                        Precio de venta <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                      </template>
                    </MoneyField>
                  </v-col>
                  <v-col cols="12" sm="6" md="4">
                    <v-select
                      v-model="formData.tax_ids"
                      :items="taxOptions"
                      multiple
                      chips
                      closable-chips
                      :menu-props="{ closeOnContentClick: true }"
                      :hint="taxHint"
                      persistent-hint
                      :rules="[(v: number[]) => v.length > 0 || 'Selecciona al menos un impuesto (hay opción Exento)']"
                    >
                      <template #label>
                        Impuestos <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                      </template>
                    </v-select>
                  </v-col>
                </v-row>
              </v-col>
              <v-col cols="12" md="3">
                <ImageUploader
                  v-model="formData.image_url"
                  folder="products"
                  label="Foto del producto"
                  class="mb-2"
                />
                <v-textarea
                  v-model="formData.description"
                  label="Descripción"
                  rows="3"
                />
              </v-col>
            </v-row>

            <v-divider class="my-3" />

            <v-row dense>
              <v-col cols="12" :md="formData.type === 'final' ? 8 : 12">
                <!-- The switch sits on the heading's line: off, the form keeps
                     its height and fits 1440×900 (e2e productos). -->
                <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-2">
                  <h4>{{ isCombo ? 'Componentes del combo' : 'Control de inventario' }}</h4>
                  <v-switch
                    v-if="formData.type === 'final'"
                    v-model="formData.is_combo"
                    color="primary"
                    inset
                    density="compact"
                    hide-details
                    label="Es un combo"
                    class="flex-grow-0"
                  />
                </div>

                <template v-if="isCombo">
                  <p class="text-body-2 text-medium-emphasis mb-3">
                    Al venderlo salen del kardex estos productos, cada uno a su costo, como si se vendieran solos. El pedido y la factura lo cobran al precio y con el impuesto del combo.
                  </p>
                  <div
                    v-for="(component, index) in components"
                    :key="component.key"
                    role="group"
                    :aria-label="`Producto ${index + 1} del combo`"
                    class="mb-2"
                  >
                    <v-row dense align="center">
                      <v-col cols="12" sm="6">
                        <v-autocomplete
                          v-model="component.product_id"
                          :items="componentOptions(component)"
                          item-title="name"
                          item-value="id"
                          :loading="loadingCatalog"
                          density="compact"
                          hide-details="auto"
                          :rules="[v => !!v || 'Elige el producto']"
                        >
                          <template #label>
                            Producto <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
                          </template>
                          <template #item="{ props, item }">
                            <v-list-item v-bind="props" :subtitle="`${item.raw.unit} · ${preciseMoney(costOf(item.raw))}`" />
                          </template>
                        </v-autocomplete>
                      </v-col>
                      <v-col cols="5" sm="2">
                        <v-text-field
                          v-model="component.quantity"
                          label="Cantidad"
                          type="text"
                          inputmode="decimal"
                          :suffix="componentProduct(component)?.unit ?? ''"
                          density="compact"
                          hide-details="auto"
                          :rules="[v => parseStock(v) > 0 || 'Mayor que cero']"
                          @keypress="allowDecimalInput"
                        />
                      </v-col>
                      <v-col cols="5" sm="3" class="text-right">
                        <div class="font-weight-bold tabular-nums">{{ preciseMoney(componentCost(component)) }}</div>
                        <div v-if="componentProduct(component)" class="text-caption text-medium-emphasis tabular-nums">
                          {{ preciseMoney(costOf(componentProduct(component)!)) }} c/u
                        </div>
                      </v-col>
                      <v-col cols="2" sm="1" class="text-right">
                        <v-btn
                          icon
                          size="small"
                          variant="text"
                          color="error"
                          :aria-label="`Quitar ${componentProduct(component)?.name ?? 'el producto'} del combo`"
                          @click="components.splice(index, 1)"
                        >
                          <v-icon>mdi-delete</v-icon>
                        </v-btn>
                      </v-col>
                    </v-row>
                  </div>
                  <div class="d-flex align-center justify-space-between flex-wrap ga-2">
                    <v-btn color="primary" variant="tonal" size="small" prepend-icon="mdi-plus" @click="addComponent">
                      Agregar producto
                    </v-btn>
                    <div class="text-right">
                      <div class="text-caption text-medium-emphasis">Costo estimado del combo</div>
                      <div class="text-h6 tabular-nums">{{ money(comboCost) }}</div>
                    </div>
                  </div>
                </template>

                <v-row v-else dense>
                  <v-col cols="12" :md="formData.tracks_stock ? 6 : 12">
                    <v-switch
                      v-model="formData.tracks_stock"
                      color="primary"
                      inset
                      label="Este producto maneja stock e inventario"
                      hint="Desactívalo para productos de receta bajo demanda (ej: pizza) que no quieres en reportes de stock"
                      persistent-hint
                      class="mb-2"
                    />
                  </v-col>
                  <v-col v-if="formData.tracks_stock" cols="12" md="6">
                    <v-switch
                      v-model="formData.allows_negative_stock"
                      color="primary"
                      inset
                      label="Permite ventas en rojo"
                      :hint="formData.allows_negative_stock
                        ? 'Puedes venderlo aunque el kardex no tenga existencias; el saldo queda en negativo hasta que registres la compra'
                        : 'No podrás vender ni sacar más de lo que hay en el kardex'"
                      persistent-hint
                      class="mb-2"
                    />
                  </v-col>
                </v-row>

                <v-row v-if="!isCombo && formData.tracks_stock" dense>
                  <!-- Creación: el saldo inicial entra al kardex (SI) con su
                       fecha real, que puede ser anterior a hoy. -->
                  <template v-if="!editing">
                    <v-col cols="12" md="4">
                      <v-text-field
                        v-model="formData.current_stock"
                        type="text"
                        inputmode="decimal"
                        label="Saldo inicial"
                        :suffix="formData.unit || ''"
                        @blur="formatStockField('current_stock')"
                        @keypress="allowDecimalInput"
                        hint="Opcional. Déjalo en 0 si aún no tienes existencias: el stock luego entra por compras o ajustes."
                        persistent-hint
                        :rules="[v => parseStock(v) >= 0 || 'No puede ser negativo']"
                      />
                    </v-col>
                    <v-col cols="12" md="4">
                      <DateField
                        v-model="formData.initial_stock_date"
                        label="Fecha del saldo inicial"
                        :max="today"
                        hint="Si el inventario existe desde antes, pon la fecha real: así queda en el kardex"
                        persistent-hint
                      />
                    </v-col>
                  </template>
                  <!-- Edición: el stock es consecuencia del kardex; se cambia
                       solo con el botón Ajustar stock, que pide motivo. -->
                  <v-col v-else cols="12" md="4">
                    <v-text-field
                      :model-value="`${quantity(editing.current_stock)} ${editing.unit}`"
                      label="Stock actual"
                      readonly
                      disabled
                      hint="Se mueve con pedidos o con Ajustar stock (queda en el kardex)"
                      persistent-hint
                    />
                  </v-col>
                  <v-col cols="12" md="4">
                    <v-text-field
                      v-model="formData.minimum_stock"
                      label="Stock mínimo (alerta)"
                      type="text"
                      inputmode="decimal"
                      :suffix="formData.unit || ''"
                      @blur="formatStockField('minimum_stock')"
                      @keypress="allowDecimalInput"
                      hint="Se alertará cuando baje de este nivel. Ej: 5,5 o 5.5"
                      persistent-hint
                    />
                  </v-col>
                </v-row>
                <v-alert
                  v-else-if="!isCombo"
                  type="info"
                  density="compact"
                  variant="tonal"
                  class="mb-2"
                >
                  Este producto no se incluirá en alertas ni reportes de stock.
                </v-alert>
              </v-col>

              <v-col v-if="formData.type === 'final'" cols="12" md="4">
                <h4 class="mb-2">Menú</h4>

                <v-switch
                  v-model="publishToMenu"
                  color="primary"
                  inset
                  label="Publicar en el menú de venta"
                  :hint="editing?.in_menu
                    ? 'Este producto está en el menú; apágalo para retirarlo de la venta'
                    : 'Crea el ítem del menú de una vez, visible en la app y en Pedidos'"
                  persistent-hint
                  class="mb-2"
                />

                <MoneyField
                  v-if="publishToMenu"
                  v-model="menuForm.base_price"
                  label="Precio en el menú"
                  hint="Viene del precio de venta; cámbialo si en el menú cuesta distinto"
                  persistent-hint
                  class="mt-2"
                />

                <v-btn
                  variant="text"
                  color="primary"
                  size="small"
                  class="mt-3 px-1"
                  :append-icon="showListPrices ? 'mdi-chevron-up' : 'mdi-chevron-down'"
                  :aria-expanded="showListPrices"
                  @click="showListPrices = !showListPrices"
                >
                  Precios en listas
                </v-btn>
                <div class="text-caption text-medium-emphasis px-1">{{ listPricesSummary }}</div>
              </v-col>
            </v-row>

            <!-- Precios: its price in each list, new lists for it, who they apply to and how
                 orders take them. Opened from the Menú column, so folded it adds no height
                 and the form still fits 1440×900 (e2e productos). -->
            <template v-if="formData.type === 'final' && showListPrices">
              <v-divider class="my-3" />
              <h4 class="mb-1">Precios</h4>
              <v-radio-group
                v-model="formData.price_list_mode"
                label="En los pedidos"
                density="compact"
                :hint="label(priceListModeHints, formData.price_list_mode)"
                persistent-hint
                class="mt-2 mb-3"
              >
                <v-radio
                  v-for="option in options(priceListModeLabels)"
                  :key="option.value"
                  :label="option.title"
                  :value="option.value"
                />
              </v-radio-group>
              <p class="text-body-2 text-medium-emphasis mb-2">
                Precio base {{ money(basePrice) }}. Deja vacío el precio de una lista para venderlo ahí a su precio base.
              </p>
              <v-row v-for="list in priceLists" :key="list.id" dense align="center" class="mb-1">
                <v-col cols="12" sm="4">
                  <MoneyField
                    v-model="listPrices[list.id]"
                    :label="list.active ? list.name : `${list.name} (inactiva)`"
                    :placeholder="money(basePrice)"
                    density="compact"
                    hide-details
                  />
                </v-col>
                <v-col cols="10" sm="7" class="text-body-2 text-medium-emphasis">
                  {{ appliesTo(list) }}
                </v-col>
                <v-col cols="2" sm="1" class="text-right">
                  <v-btn
                    icon="mdi-account-multiple-outline"
                    size="small"
                    variant="text"
                    :aria-label="`Editar la lista ${list.name} y a quién aplica`"
                    @click="openListDialog(list)"
                  />
                </v-col>
              </v-row>
              <v-btn variant="tonal" color="primary" size="small" prepend-icon="mdi-plus" class="mt-1" @click="openListDialog()">
                Nueva lista para este producto
              </v-btn>
            </template>

            <v-alert v-if="formData.type === 'intermediate'" type="info" density="compact" class="mt-2">
              <strong>Producto intermedio:</strong> El costo de este producto se calculará automáticamente desde su receta
            </v-alert>
          </v-form>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="dialog = false">Cancelar</v-btn>
          <v-btn color="primary" :loading="saving" @click="save">Guardar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog Ajuste Rápido de Stock -->
    <v-dialog v-model="stockDialog" max-width="500">
      <v-card v-if="stockProduct">
        <v-card-title>Ajustar stock: {{ stockProduct.name }}</v-card-title>
        <v-card-text>
          <v-alert
            :type="getStockAlertType(stockProduct)"
            density="compact"
            class="mb-4"
          >
            <div class="d-flex justify-space-between align-center">
              <span>Stock actual:</span>
              <span class="text-h6">
                {{ quantity(stockProduct.current_stock) }} {{ stockProduct.unit }}
              </span>
            </div>
            <div v-if="stockProduct.minimum_stock" class="d-flex justify-space-between align-center mt-2">
              <span>Stock mínimo:</span>
              <span>{{ quantity(stockProduct.minimum_stock) }} {{ stockProduct.unit }}</span>
            </div>
          </v-alert>

          <v-row>
            <v-col cols="12" md="6">
              <v-text-field
                v-model="stockAjuste"
                label="Ajuste"
                type="text"
                inputmode="decimal"
                :suffix="stockProduct.unit"
                hint="Usa negativos para restar. Ej: -2,5 o 3,75"
                persistent-hint
                autofocus
                @keypress="allowDecimalInput"
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-card flat color="surface-light" class="pa-3">
                <div class="text-caption">Nuevo stock:</div>
                <div class="text-h5" :class="calcularNuevoStock >= 0 ? 'text-success' : 'text-error'">
                  {{ quantity(calcularNuevoStock) }} {{ stockProduct.unit }}
                </div>
              </v-card>
            </v-col>
          </v-row>

          <v-textarea
            v-model="stockMotivo"
            hint="Queda registrado en el kardex. Ej: Merma, conteo físico, daño"
            persistent-hint
            rows="2"
            class="mt-2"
          >
            <template #label>
              Motivo del ajuste <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
            </template>
          </v-textarea>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="stockDialog = false">Cancelar</v-btn>
          <v-btn 
            color="primary" 
            :loading="saving" 
            :disabled="stockAjuste === 0"
            @click="updateStock"
          >
            Actualizar stock
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Eliminar: con historial el backend se niega y ofrece desactivar. -->
    <v-dialog v-model="deleteDialog" max-width="520">
      <v-card v-if="deleteTarget">
        <v-card-title class="text-wrap">Eliminar {{ deleteTarget.name }}</v-card-title>
        <v-card-text>
          <v-alert v-if="deleteRefusal" type="warning" variant="tonal" density="compact">
            {{ deleteRefusal }}
          </v-alert>
          <p v-else>¿Seguro que quieres eliminar «{{ deleteTarget.name }}»?</p>
          <p v-if="canDeactivate" class="mt-3">
            Desactivado sale del menú y deja de ofrecerse; su kardex y sus ventas se conservan.
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="deleteDialog = false">Cancelar</v-btn>
          <v-btn v-if="canDeactivate" color="primary" variant="flat" :loading="removing" @click="deactivateProduct">
            Desactivar
          </v-btn>
          <v-btn v-else-if="!deleteRefusal" color="error" :loading="removing" @click="confirmDeleteProduct">Eliminar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <ProductImportDialog v-model="importDialog" @imported="onImported" />

    <!-- A list made from the product form ("solo los tomates"), and who it applies to. -->
    <PriceListDialog
      v-model="listDialog"
      :list="editingList"
      :name-hint="formData.name ? `Ej: ${formData.name} mayorista` : 'Ej: Mayoristas, Zona norte'"
      @saved="onListSaved"
      @error="text => showMessage(text, 'error')"
    />

    <v-snackbar v-model="snackbar" :color="snackbarColor" :timeout="snackbarColor === 'error' ? 9000 : 3000" closable>
      {{ snackbarText }}
    </v-snackbar>
  </v-container>
</template>

<script setup lang="ts">
import { errorMessage } from '@/utils/errors';
import { ref, computed, onMounted, watch } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { effectiveFeatures } from '@/types/auth';

// Un billar vende cervezas: no tiene materias primas ni productos
// intermedios, así que esa clasificación no debe aparecer.
const authStore = useAuthStore();
const hasRecipes = computed(() => effectiveFeatures(authStore.user).includes('recipes'));
// Importar es de administrador: crea catálogo en bloque.
const isAdmin = computed(() => authStore.isAdmin);

const importDialog = ref(false);

const onImported = (created: number) => {
  showMessage(`Se crearon ${created} productos`);
  loadData();
};
import ImageUploader from '@/components/ImageUploader.vue';
import { resolveImageUrl } from '@/utils/images';
import { money, preciseMoney, quantity } from '@/utils/money';
import { useRouter } from 'vue-router';
import { productsService, productCategoriesService, type Product, type Category, type ProductPayload } from '@/services/productsService';
import { menuItemsService } from '@/services/menuService';
import kardexService, { type Tax } from '@/services/kardexService';
import { splitPrice, taxOptionTitle } from '@/utils/taxes';
import { productTypeLabels, priceListModeLabels, priceListModeHints, label, options } from '@/utils/labels';
import LockableButton from '../components/LockableButton.vue'
import DateField from '../components/DateField.vue'
import MoneyField from '../components/MoneyField.vue'
import ProductImportDialog from '../components/ProductImportDialog.vue'
import PriceListsPanel from '../components/PriceListsPanel.vue'
import PriceListDialog from '../components/PriceListDialog.vue'
import { priceListsService, type PriceList, type PriceListMode } from '@/services/productsService'
import { useReadOnly } from '../composables/useReadOnly'
import { PAGE_SIZE_OPTIONS, useServerPage } from '../composables/useServerPage'

// Suscripción vencida: las acciones que escriben quedan en gris.
const isReadOnly = useReadOnly()

const router = useRouter();

// A product may have no category when the owner chooses so; the waiter app
// navigates by category, so it stays off the app's menu until it gets one.
const NO_CATEGORY = 'none' as const;
const NO_CATEGORY_WARNING = 'Sin categoría no sale en el menú de la app hasta que le asignes una.';

const categorias = ref<Category[]>([]);
const view = ref<'products' | 'price-lists'>('products');

// The product form shows and saves its price in each list (list id → price, null: base price).
const priceLists = ref<PriceList[]>([]);
const listPrices = ref<Record<number, number | null>>({});
const showListPrices = ref(false);
const listPricesSummary = computed(() => {
  const priced = Object.values(listPrices.value).filter(price => price !== null && price !== undefined).length;
  const lists = !priceLists.value.length
    ? 'Sin listas'
    : priced === 0 ? 'Precio base en todas' : priced === 1 ? '1 con precio propio' : `${priced} con precio propio`;
  return `${lists} · ${label(priceListModeLabels, formData.value.price_list_mode)}`;
});
const basePrice = computed(() => menuForm.value.base_price ?? formData.value.sale_price ?? 0);
const appliesTo = (list: PriceList): string => {
  const who = [
    ...list.segments.map(segment => segment.name),
    ...(list.customers.length === 1 ? [list.customers[0]!.name] : list.customers.length > 1 ? [`${list.customers.length} clientes`] : []),
  ];
  return who.length ? `Aplica a ${who.join(', ')}` : 'Sin clientes ni segmentos: solo si el vendedor la elige';
};
// A list created here starts empty for this product: its price is typed right after.
const listDialog = ref(false);
const editingList = ref<PriceList | null>(null);
const openListDialog = (list?: PriceList) => {
  editingList.value = list ?? null;
  listDialog.value = true;
};
const onListSaved = async (saved: PriceList, message: string) => {
  showMessage(message);
  const typed = { ...listPrices.value };
  await loadPriceLists();
  listPrices.value = Object.fromEntries(priceLists.value.map(list => [list.id, typed[list.id] ?? null]));
  if (!priceLists.value.some(list => list.id === saved.id)) priceLists.value.push(saved);
};
const loadPriceLists = async () => {
  try {
    priceLists.value = await priceListsService.getAll();
  } catch {
    // Optional in the form: without them the product saves as always.
    priceLists.value = [];
  }
};
const saving = ref(false);
const tipoFilter = ref('');
const filterCategoria = ref<number | typeof NO_CATEGORY | null>(null);
const categoryOptions = computed(() => [
  { id: NO_CATEGORY, name: 'Sin categoría', path: 'Sin categoría' },
  ...categorias.value,
]);
const menuFilter = ref<'in_menu' | 'not_in_menu' | null>(null);

const menuFilterOptions = [
  { title: 'En el menú', value: 'in_menu' },
  { title: 'Sin publicar', value: 'not_in_menu' },
];

const {
  items: products,
  total,
  page,
  perPage,
  sortBy,
  search,
  loading,
  load: loadProducts,
} = useServerPage<Product>(
  query => productsService.getPage({
    ...query,
    ...(tipoFilter.value ? { type: tipoFilter.value } : {}),
    ...(filterCategoria.value ? { category_id: filterCategoria.value } : {}),
    ...(menuFilter.value ? { in_menu: menuFilter.value === 'in_menu' ? 1 : 0 } : {}),
  }),
  {
    filters: [tipoFilter, filterCategoria, menuFilter],
    onError: error =>
      showMessage(errorMessage(error, 'No fue posible cargar los productos. Inténtalo de nuevo.'), 'error'),
  },
);

const dialog = ref(false);
const editing = ref<Product | null>(null);
const publishToMenu = ref(false);

const menuForm = ref({
  base_price: null as number | null,
  variant_group_id: null as number | null,
  preparation_time: null as number | null,
});

// Hoy en local (el input date usa YYYY-MM-DD).
const today = new Date().toLocaleDateString('sv-SE');

// Unidades sugeridas; el combobox también acepta texto libre.
const UNIT_OPTIONS = [
  'unidad', 'kg', 'gramos', 'libra', 'litro', 'ml', 'metro', 'botella', 'lata',
  'paquete', 'caja', 'bolsa', 'porción', 'plato', 'galón', 'arroba',
];

/**
 * Units that are measured, not counted: choosing one turns "Se vende por
 * fracción" on, and choosing a counted one turns it off. The owner can still
 * change it (a "bolsa de 1 kg" is sold by units).
 */
const FRACTION_UNITS = /^(kg|kilo|kilos|kilogramos?|g|gr|grs|gramos?|lb|libras?|l|litros?|ml|mililitros?|m|metros?|gal[oó]n|galones|arrobas?)$/i;

const onUnitChosen = (unit: string | null) => {
  formData.value.sold_by_fraction = FRACTION_UNITS.test((unit ?? '').trim());
};

const formData = ref({
  name: '',
  description: '',
  sku: '',
  barcode: '',
  image_url: null as string | null,
  type: 'final' as 'raw_material' | 'intermediate' | 'final',
  unit: 'unidad',
  sold_by_fraction: false,
  tracks_stock: true,
  allows_negative_stock: true,
  unit_cost: 0,
  sale_price: null as number | null,
  tax_ids: [] as number[],
  /** null until chosen: a category, or NO_CATEGORY on purpose */
  category_id: null as number | typeof NO_CATEGORY | null,
  current_stock: 0 as string | number | null,
  initial_stock_date: today,
  minimum_stock: null as string | number | null,
  is_combo: false,
  /** How orders take its list prices; every product had the first until 2026-11. */
  price_list_mode: 'customer' as PriceListMode,
});

// A combo is something sold: only a final product can be one.
const isCombo = computed(() => formData.value.type === 'final' && formData.value.is_combo);

interface ComponentLine {
  key: number;
  product_id: number | null;
  quantity: string | number;
}
const components = ref<ComponentLine[]>([]);
let componentKey = 0;
const addComponent = () => {
  components.value.push({ key: ++componentKey, product_id: null, quantity: 1 });
};

// Every product of the company, to pick the components and price them.
const catalog = ref<Product[]>([]);
const loadingCatalog = ref(false);
const loadCatalog = async () => {
  loadingCatalog.value = true;
  try {
    catalog.value = await productsService.getAll();
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible cargar los productos del combo. Inténtalo de nuevo.'), 'error');
  } finally {
    loadingCatalog.value = false;
  }
};

/** What one unit costs today: its recipe per unit, or its average. */
const costOf = (product: Product) => Number(product.estimated_cost ?? product.unit_cost ?? 0);
const componentProduct = (line: ComponentLine) => catalog.value.find(p => p.id === line.product_id);
const componentCost = (line: ComponentLine) => {
  const product = componentProduct(line);
  return product ? costOf(product) * parseStock(line.quantity) : 0;
};
const comboCost = computed(() => components.value.reduce((sum, line) => sum + componentCost(line), 0));
// Not the combo itself, nor a product another line already has.
const componentOptions = (line: ComponentLine) => catalog.value.filter(product =>
  product.id === line.product_id
  || (product.id !== editing.value?.id
    && product.active !== false
    && !components.value.some(other => other !== line && other.product_id === product.id)));

watch(isCombo, combo => {
  if (!combo) return;
  if (components.value.length === 0) addComponent();
  if (catalog.value.length === 0) loadCatalog();
});

// El menú se vende al precio de venta salvo que alguien lo cambie a mano:
// se sigue copiando mientras el precio del menú no se haya tocado.
watch(
  () => formData.value.sale_price,
  (salePrice, previous) => {
    const untouched =
      menuForm.value.base_price === null ||
      menuForm.value.base_price === previous;

    if (untouched) {
      menuForm.value.base_price = salePrice;
    }
  },
);

// Catálogo de impuestos de la empresa para el selector del producto.
const taxes = ref<Tax[]>([]);
// The price includes the taxes: what it is before them, and what each one takes.
const taxHint = computed(() => {
  const chosen = taxes.value.filter(tax => formData.value.tax_ids.includes(tax.id) && (tax.calculation === 'per_unit' ? tax.amount > 0 : tax.rate > 0))
  const price = Number(formData.value.sale_price) || 0
  if (chosen.length === 0 || price <= 0) return 'Catálogo en Configuración; elige varios si los lleva'
  const { base, amounts } = splitPrice(chosen, price)
  return `Antes de impuestos ${money(base)} · ` + chosen.map((tax, i) => `${tax.name} ${money(amounts[i] ?? 0)}`).join(' + ')
})
const taxOptions = computed(() =>
  taxes.value.filter(tax => tax.active || formData.value.tax_ids.includes(tax.id)).map(tax => ({ title: taxOptionTitle(tax), value: tax.id })),
);

const snackbar = ref(false);
const snackbarText = ref('');
const snackbarColor = ref('success');

const productTypeOptions = [
  { title: 'Materia prima', value: 'raw_material' },
  { title: 'Producto intermedio', value: 'intermediate' },
  { title: 'Producto final', value: 'final' },
];

const headers = [
  { title: '', key: 'image_url', sortable: false, width: 56 },
  { title: 'SKU', key: 'sku' },
  { title: 'Cód. barras', key: 'barcode' },
  { title: 'Nombre', key: 'name' },
  ...(hasRecipes.value ? [{ title: 'Tipo', key: 'type' }] : []),
  { title: 'Stock actual', key: 'current_stock' },
  { title: 'Stock mínimo', key: 'minimum_stock' },
  { title: 'Unidad', key: 'unit' },
  { title: 'Costo unitario', key: 'unit_cost' },
  { title: 'Precio venta', key: 'sale_price' },
  { title: 'Costo estimado', key: 'estimated_cost', sortable: false },
  { title: 'Categoría', key: 'category', sortable: false },
  { title: 'Menú', key: 'in_menu', sortable: false },
  { title: 'Acciones', key: 'actions', sortable: false },
];

// Product types are not states: one neutral color, told apart by icon.
const getTipoIcon = (tipo: string) => {
  const icons: Record<string, string> = {
    raw_material: 'mdi-grain',
    intermediate: 'mdi-pot-mix-outline',
    final: 'mdi-silverware-fork-knife',
  };
  return icons[tipo] || 'mdi-tag-outline';
};

const getTipoLabel = (tipo: string) => label(productTypeLabels, tipo);

const getStockAlertType = (product: Product): 'success' | 'error' | 'warning' | 'info' => {
  const color = getStockColor(product);
  return color === 'secondary' ? 'info' : color;
};

const getStockColor = (product: Product) => {
  if (product.tracks_stock === false) return 'secondary';
  const stock = Number(product.current_stock ?? 0);
  // Agotado o en negativo: siempre en rojo, aunque no tenga mínimo.
  if (stock <= 0) return 'error';
  if (!product.minimum_stock) return 'secondary';
  if (stock <= product.minimum_stock) return 'error';
  if (stock <= product.minimum_stock * 1.5) return 'warning';
  return 'success';
};

const stockDialog = ref(false);
const stockProduct = ref<Product | null>(null);
const stockAjuste = ref<string | number>(0);
const stockMotivo = ref('');

const calcularNuevoStock = computed(() => {
  if (!stockProduct.value) return 0;
  
  const ajusteStr = String(stockAjuste.value || 0).replace(',', '.');
  const ajuste = parseFloat(ajusteStr);
  const ajusteValido = isNaN(ajuste) ? 0 : ajuste;
  
  return Number(stockProduct.value.current_stock || 0) + ajusteValido;
});

// Función para generar SKU automáticamente
// El backend genera SKUs secuenciales por empresa (MP-0001, FIN-0001...).
/** Muestra la ganancia al poner el precio: evita vender a pérdida. */
const marginHint = computed(() => {
  const cost = isCombo.value ? comboCost.value : Number(formData.value.unit_cost) || 0
  const price = Number(formData.value.sale_price) || 0

  if (!cost || !price) return '¿A qué precio lo vendes?'
  if (price <= cost) return '⚠️ Estás vendiendo por debajo del costo'

  const profit = price - cost
  const margin = Math.round((profit / price) * 100)
  return `Ganas ${money(profit)} por unidad (${margin}%)`
})

const skuPreview = computed(() => {
  const prefijo =
    formData.value.type === 'raw_material' ? 'MP'
    : formData.value.type === 'intermediate' ? 'INT'
    : 'FIN';
  return `${prefijo}-000N`;
});

const openStockDialog = (product: Product) => {
  if (product.tracks_stock === false) {
    showMessage('Este producto no tiene control de stock activo', 'warning');
    return;
  }
  stockProduct.value = product;
  stockAjuste.value = 0;
  stockMotivo.value = '';
  stockDialog.value = true;
};

const updateStock = async () => {
  if (!stockProduct.value) return;

  // Convertir coma a punto y parsear
  const ajusteStr = String(stockAjuste.value).replace(',', '.');
  const ajuste = parseFloat(ajusteStr);

  if (isNaN(ajuste) || ajuste === 0) {
    showMessage('Por favor ingresa un número válido distinto de cero', 'error');
    return;
  }

  const nuevoStock = Number(stockProduct.value.current_stock || 0) + ajuste;

  if (nuevoStock < 0) {
    showMessage('El stock no puede ser negativo', 'error');
    return;
  }

  // El ajuste queda en el kardex: el motivo es parte del registro.
  if (!stockMotivo.value.trim()) {
    showMessage('Indica el motivo del ajuste: queda registrado en el kardex', 'error');
    return;
  }

  saving.value = true;
  try {
    await productsService.adjustStock(stockProduct.value.id, {
      quantity_change: ajuste,
      notes: stockMotivo.value.trim(),
    });
    showMessage(`Ajuste registrado en el kardex: ${nuevoStock.toFixed(2)} ${stockProduct.value.unit}`);
    stockDialog.value = false;
    stockAjuste.value = 0;
    stockMotivo.value = '';
    loadProducts();
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible registrar el ajuste. Inténtalo de nuevo.'), 'error');
  } finally {
    saving.value = false;
  }
};

const showMessage = (text: string, color = 'success') => {
  snackbarText.value = text;
  snackbarColor.value = color;
  snackbar.value = true;
};

// Permitir solo números, punto, coma y signo negativo
// Los campos de stock aceptan coma o punto decimal; esto los vuelve número.
const parseStock = (value: string | number | null): number => {
  if (value === null || value === undefined || value === '') return 0;
  const parsed = parseFloat(String(value).replace(',', '.'));
  return isNaN(parsed) ? 0 : parsed;
};

const allowDecimalInput = (event: KeyboardEvent) => {
  const char = event.key;
  const input = event.target as HTMLInputElement;
  const currentValue = input.value;
  
  // Permitir teclas de control
  if (event.ctrlKey || event.metaKey || char === 'Tab' || char === 'Backspace' || char === 'Delete' || char === 'ArrowLeft' || char === 'ArrowRight') {
    return;
  }
  
  // Permitir números
  if (char >= '0' && char <= '9') {
    return;
  }
  
  // Permitir punto o coma (solo uno)
  if ((char === '.' || char === ',') && !currentValue.includes('.') && !currentValue.includes(',')) {
    return;
  }
  
  // Permitir signo negativo solo al inicio
  if (char === '-' && currentValue.length === 0) {
    return;
  }
  
  // Bloquear cualquier otro carácter
  event.preventDefault();
};

// Formatear campo de stock: convertir coma a punto
const formatStockField = (field: 'current_stock' | 'minimum_stock') => {
  if (formData.value[field] !== null && formData.value[field] !== undefined) {
    const value = String(formData.value[field]).replace(',', '.');
    const parsed = parseFloat(value);
    formData.value[field] = isNaN(parsed) ? null : parsed;
  }
};

const loadData = async () => {
  loadProducts();
  try {
    const [categoriasData, taxesData] = await Promise.all([
      productCategoriesService.getAll(),
      kardexService.taxes(),
    ]);
    taxes.value = taxesData;
    categorias.value = categoriasData;
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible cargar la información. Inténtalo de nuevo.'), 'error');
  }
};

const openDialog = (product?: Product, forceMenu = false) => {
  editing.value = product || null;
  // Un producto nuevo casi siempre se vende: el menú va activado de entrada.
  publishToMenu.value = product ? forceMenu || !!product.in_menu : true;
  menuForm.value = {
    base_price: product?.menu_item?.base_price ?? null,
    variant_group_id: product?.menu_item?.variant_group_id ?? null,
    preparation_time: product?.menu_item?.preparation_time ?? null,
  };
  formData.value = product
    ? {
        name: product.name,
        description: product.description || '',
        sku: product.sku,
        barcode: product.barcode || '',
        image_url: product.image_url || null,
        type: product.type,
        unit: product.unit,
        sold_by_fraction: !!product.sold_by_fraction,
        tracks_stock: product.tracks_stock ?? true,
        allows_negative_stock: product.allows_negative_stock ?? true,
        unit_cost: product.unit_cost || 0,
        sale_price: product.sale_price || null,
        tax_ids: product.tax_ids?.length ? [...product.tax_ids] : (product.tax_id ? [product.tax_id] : []),
        category_id: product.category_id ?? NO_CATEGORY,
        current_stock: product.current_stock || null,
        initial_stock_date: today,
        minimum_stock: product.minimum_stock || null,
        is_combo: !!product.is_combo,
        price_list_mode: product.price_list_mode ?? 'customer',
      }
    : {
        name: '',
        description: '',
        sku: '',
        barcode: '',
        image_url: null,
        // Por defecto un producto final y en unidades: es el caso más común.
        type: 'final',
        unit: 'unidad',
        sold_by_fraction: false,
        tracks_stock: true,
        allows_negative_stock: true,
        unit_cost: 0,
        sale_price: null,
        tax_ids: [],
        category_id: null,
        // Nace agotado (0): se puede crear sin existencias y verlo en el kardex.
        current_stock: 0,
        initial_stock_date: today,
        minimum_stock: null,
        is_combo: false,
        price_list_mode: 'customer',
      };
  // Lists created in the other tab since the page opened show up too.
  const fillListPrices = () => {
    listPrices.value = Object.fromEntries(
      priceLists.value.map(list => [list.id, product?.price_list_prices?.find(entry => entry.price_list_id === list.id)?.price ?? null]),
    );
  };
  fillListPrices();
  showListPrices.value = false;
  loadPriceLists().then(fillListPrices);
  components.value = (product?.components ?? []).map(component => ({
    key: ++componentKey,
    product_id: component.product_id,
    quantity: component.quantity,
  }));
  if (product?.is_combo) {
    // Named and priced at once, before the whole catalog arrives.
    for (const component of product.components ?? []) {
      if (!catalog.value.some(p => p.id === component.product_id)) {
        catalog.value.push({
          id: component.product_id,
          name: component.name ?? '',
          sku: '',
          type: component.type ?? 'final',
          unit: component.unit,
          unit_cost: component.unit_cost,
        });
      }
    }
    loadCatalog();
  }
  dialog.value = true;
};

const save = async () => {
  if (!formData.value.name || !formData.value.unit) {
    showMessage('Completa los campos obligatorios', 'error');
    return;
  }
  
  // Validar precio de venta para productos finales
  if (formData.value.type === 'final' && (!formData.value.sale_price || formData.value.sale_price <= 0)) {
    showMessage('El precio de venta es obligatorio para productos finales', 'error');
    return;
  }

  // Todo producto lleva un impuesto asociado (existe la opción Exento).
  if (formData.value.tax_ids.length === 0) {
    showMessage('Selecciona el impuesto del producto', 'error');
    return;
  }

  if (formData.value.category_id === null) {
    showMessage('Elige la categoría del producto, o «Sin categoría» si no lleva', 'error');
    return;
  }

  const chosenComponents = components.value.filter(line => line.product_id);
  if (isCombo.value && chosenComponents.length === 0) {
    showMessage('Agrega al menos un producto al combo: es lo que sale del kardex cuando lo vendes', 'error');
    return;
  }
  if (isCombo.value && chosenComponents.some(line => parseStock(line.quantity) <= 0)) {
    showMessage('La cantidad de cada producto del combo debe ser mayor que cero', 'error');
    return;
  }

  // A combo's stock is its components': it never keeps one of its own.
  const tracksStock = formData.value.tracks_stock && !isCombo.value;

  saving.value = true;
  try {
    // Preparar datos: convertir comas a puntos y parsear.
    // current_stock sale del spread: como texto no es parte del payload y
    // en edición ni siquiera debe viajar (el stock lo gobierna el kardex).
    const { current_stock: _rawStock, category_id: categoryId, ...formRest } = formData.value;
    const dataToSend: ProductPayload = {
      ...formRest,
      tracks_stock: tracksStock,
      is_combo: isCombo.value,
      ...(isCombo.value
        ? { components: chosenComponents.map(line => ({ product_id: line.product_id!, quantity: parseStock(line.quantity) })) }
        : {}),
      category_id: categoryId === NO_CATEGORY ? null : categoryId,
      // Publicación en el menú (solo productos finales, opcional)
      ...(formData.value.type === 'final' && publishToMenu.value
        ? {
            menu: {
              base_price: menuForm.value.base_price ?? formData.value.sale_price,
              variant_group_id: menuForm.value.variant_group_id,
              preparation_time: menuForm.value.preparation_time,
            },
          }
        : {}),
      // Only the lists it saw: a list created meanwhile keeps what it has.
      price_list_prices: formData.value.type === 'final'
        ? priceLists.value.map(list => ({ price_list_id: list.id, price: listPrices.value[list.id] ?? null }))
        : undefined,
      // SKU vacío: lo genera el backend (secuencial por empresa).
      sku: formData.value.sku?.trim() || undefined,
      barcode: formData.value.barcode?.trim() || null,
      minimum_stock: tracksStock && formData.value.minimum_stock
        ? parseFloat(String(formData.value.minimum_stock).replace(',', '.'))
        : null,
    };

    if (editing.value) {
      // El stock nunca viaja en la edición: solo se mueve por pedidos o
      // por el botón Ajustar stock (que lo deja en el kardex).
      delete dataToSend.initial_stock_date;
    } else {
      // El saldo inicial puede ser 0 (nace agotado); solo entonces se manda
      // la fecha real del saldo cuando hay existencias que fecharle.
      dataToSend.current_stock = tracksStock
        ? parseStock(formData.value.current_stock)
        : null;
      dataToSend.initial_stock_date = tracksStock && parseStock(formData.value.current_stock) > 0
        ? formData.value.initial_stock_date
        : undefined;
    }
    
    // Apagar el switch en un producto publicado lo retira del menú.
    const unpublishing =
      editing.value?.in_menu &&
      editing.value.menu_item &&
      formData.value.type === 'final' &&
      !publishToMenu.value;

    if (unpublishing && !confirm(`"${formData.value.name}" saldrá del menú de venta. ¿Continuar?`)) {
      saving.value = false;
      return;
    }

    if (editing.value) {
      await productsService.update(editing.value.id, dataToSend);
      if (unpublishing && editing.value.menu_item) {
        await menuItemsService.delete(editing.value.menu_item.id);
        showMessage('Producto actualizado y retirado del menú');
      } else {
        showMessage('Producto actualizado');
      }
    } else {
      await productsService.create(dataToSend);
      showMessage('Producto creado');
    }
    dialog.value = false;
    loadProducts();
  } catch (error: any) {
    console.error('[ProductosBase] Error al guardar:', error);
    showMessage(errorMessage(error, 'No fue posible guardar. Inténtalo de nuevo.'), 'error');
  } finally {
    saving.value = false;
  }
};

const deleteDialog = ref(false);
const deleteTarget = ref<Product | null>(null);
// The backend's reason when the product has history (kardex, sales, recipes).
const deleteRefusal = ref<string | null>(null);
const canDeactivate = ref(false);
const removing = ref(false);

const deleteProduct = (product: Product) => {
  deleteTarget.value = product;
  deleteRefusal.value = null;
  canDeactivate.value = false;
  deleteDialog.value = true;
};

const confirmDeleteProduct = async () => {
  if (!deleteTarget.value) return;
  removing.value = true;
  try {
    await productsService.delete(deleteTarget.value.id);
    showMessage('Producto eliminado');
    deleteDialog.value = false;
    loadProducts();
  } catch (error: any) {
    if (error?.response?.status === 422) {
      deleteRefusal.value = errorMessage(error, 'Este producto no se puede eliminar.');
      canDeactivate.value = !!error.response.data?.can_deactivate && deleteTarget.value.active !== false;
    } else {
      showMessage(errorMessage(error, 'No fue posible eliminar. Inténtalo de nuevo.'), 'error');
    }
  } finally {
    removing.value = false;
  }
};

const deactivateProduct = async () => {
  if (!deleteTarget.value) return;
  removing.value = true;
  try {
    await productsService.update(deleteTarget.value.id, { active: false });
    showMessage(`«${deleteTarget.value.name}» quedó desactivado y fuera del menú`);
    deleteDialog.value = false;
    loadProducts();
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible desactivar el producto. Inténtalo de nuevo.'), 'error');
  } finally {
    removing.value = false;
  }
};

const goToRecipe = (product: Product) => {
  router.push({ name: 'Recetas', query: { product: product.id } });
};

const toggleMenuAvailability = async (product: Product) => {
  if (!product.menu_item) return;
  try {
    const updated = await menuItemsService.toggleAvailability(product.menu_item.id);
    product.menu_item.available = updated.available;
    showMessage(updated.available ? 'Visible en el menú' : 'Oculto del menú');
  } catch (error) {
    showMessage(errorMessage(error, 'No se pudo cambiar la disponibilidad'), 'error');
  }
};

onMounted(() => {
  loadData();
});
</script>

<style scoped>
.v-tabs {
  width: 100%;
}
</style>
