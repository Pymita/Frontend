<template>
  <v-container fluid :class="{ 'pa-0': embedded }">
    <!-- Dentro del plano del salón (la mesa elegida) o de una orden de trabajo (su cuenta), sin encabezado ni filtros. -->
    <div v-if="embedded" class="d-flex align-center justify-space-between flex-wrap ga-2 mb-3">
      <span class="text-body-2 text-medium-emphasis">
        <template v-if="workOrderId">{{ orders.length ? 'Cuenta abierta de la orden' : 'La orden no tiene una cuenta por cobrar.' }}</template>
        <template v-else>{{ orders.length ? 'Pedido abierto de la mesa' : 'La mesa no tiene pedidos por cobrar.' }}</template>
      </span>
      <LockableButton
        v-if="canManageOrders && !orders.length && !workOrderClosed"
        icon="mdi-plus"
        color="primary"
        @click="openNuevoPedidoDialog"
      >
        {{ workOrderId ? 'Agregar repuestos y mano de obra' : 'Nuevo pedido en esta mesa' }}
      </LockableButton>
    </div>

    <v-row v-if="!embedded" align="center" class="mb-2">
      <v-col cols="12" lg="5">
        <h1 class="text-h4">Pedidos</h1>
        <p class="text-body-1 text-medium-emphasis">
          Primero lo pendiente de cobro; los de otros días quedan marcados.
        </p>
      </v-col>
      <v-col cols="12" lg="7" class="d-flex flex-wrap align-center justify-lg-end ga-2">
        <CashRegisterPanel v-if="canManageOrders" />
        <LockableButton
          v-if="canManageOrders"
          icon="mdi-plus"
          color="primary"
          size="large"
          @click="openNuevoPedidoDialog"
        >
          Nuevo pedido
        </LockableButton>
        <v-btn-toggle v-model="filterPago" color="primary" mandatory>
          <v-btn value="pending">Pendientes</v-btn>
          <v-btn value="paid">Pagados</v-btn>
          <v-btn value="all">Todos</v-btn>
        </v-btn-toggle>
      </v-col>
    </v-row>

    <!-- Pendientes de otros días: lo más urgente de la página. -->
    <v-alert
      v-if="!embedded && overdueCount > 0"
      type="warning"
      variant="tonal"
      density="compact"
      icon="mdi-alert-circle"
      class="mb-4"
    >
      <div class="d-flex align-center flex-wrap ga-2">
        <span>
          <strong>{{ overdueCount }}</strong>
          {{ overdueCount === 1
            ? 'pedido pendiente de cobro de un día anterior'
            : 'pedidos pendientes de cobro de días anteriores' }}:
          revísalos antes de seguir. En la lista quedan resaltados.
        </span>
        <v-btn
          v-if="!showsAllPending"
          size="small"
          variant="tonal"
          color="warning"
          @click="verTodosLosPendientes"
        >
          Ver pendientes
        </v-btn>
      </div>
    </v-alert>

    <v-row>
      <v-col cols="12">
        <v-card>
          <v-card-title v-if="!embedded">
            <v-row align="center">
              <v-col cols="12" md="3">
                <v-text-field
                  v-model="search"
                  prepend-inner-icon="mdi-magnify"
                  :label="searchCopy.label"
                  :placeholder="searchCopy.placeholder"
                  single-line
                  hide-details
                  clearable
                  density="compact"
                />
              </v-col>
              <v-col cols="6" md="3">
                <DateField
                  v-model="dateFrom"
                  label="Desde"
                  :max="dateTo || undefined"
                  hide-details
                  density="compact"
                />
              </v-col>
              <v-col cols="6" md="3">
                <DateField
                  v-model="dateTo"
                  label="Hasta"
                  :min="dateFrom || undefined"
                  hide-details
                  density="compact"
                />
              </v-col>
              <v-col cols="12" md="3" class="d-flex align-center justify-end flex-wrap ga-1">
                <v-btn
                  :variant="showsToday ? 'flat' : 'tonal'"
                  :aria-pressed="showsToday"
                  color="primary"
                  size="small"
                  @click="setToday"
                >
                  Pedidos del día
                </v-btn>
                <v-btn v-if="hasDateRange" variant="text" size="small" @click="clearDates">Quitar fechas</v-btn>
                <v-btn variant="text" @click="loadOrders()">
                  <v-icon start>mdi-refresh</v-icon>
                  Actualizar
                </v-btn>
              </v-col>
              <v-col v-if="filterPago === 'pending' && hasDateRange" cols="12" class="pt-0">
                <div class="text-caption text-warning">
                  Con un rango de fechas no ves los pendientes de otros días.
                </div>
              </v-col>
            </v-row>
          </v-card-title>
          
          <v-data-table-server
            v-model:expanded="expanded"
            v-model:page="page"
            v-model:items-per-page="perPage"
            v-model:sort-by="sortBy"
            :headers="headers"
            :items="orders"
            :items-length="ordersTotal"
            :items-per-page-options="PAGE_SIZE_OPTIONS"
            :loading="loading"
            :row-props="rowProps"
            :hide-default-footer="embedded"
            class="elevation-0"
            item-value="id"
            show-expand
          >
            <template #item.dining_table="{ item }">
              <div class="d-flex align-center text-no-wrap">
                <v-avatar color="primary" size="32" class="mr-2">
                  <span v-if="item.dining_table" class="text-caption">{{ item.dining_table.number }}</span>
                  <v-icon v-else size="small" icon="mdi-account" />
                </v-avatar>
                <div>
                  <!-- Without a table the order goes to its customer, or to the consumidor final. -->
                  <span>{{ item.dining_table?.display_name ?? customerLabel(item.customer_name) }}</span>
                  <span v-if="item.number" class="text-caption text-medium-emphasis ml-2">#{{ item.number }}</span>
                  <!-- Only a registered customer: the waiter app writes the table's name in customer_name. -->
                  <div v-if="item.dining_table && item.customer_id" class="text-caption text-medium-emphasis">{{ item.customer_name }}</div>
                  <!-- The account of a work order (Taller): its code and plate. -->
                  <div v-if="item.work_order" class="text-caption text-medium-emphasis">
                    {{ item.work_order.code }}{{ item.work_order.plate ? ` · ${item.work_order.plate}` : '' }}
                  </div>
                </div>
              </div>
            </template>
            
            <template #item.status="{ item }">
              <!-- With "Cambiar estado de pedidos" the chip opens the four statuses;
                   a charged or cancelled order keeps the one it has. -->
              <v-menu v-if="canChangeStatus && isOpen(item)">
                <template #activator="{ props }">
                  <v-chip
                    v-bind="props"
                    :color="getStatusColor(item.status)"
                    size="small"
                    tag="button"
                    append-icon="mdi-menu-down"
                    :aria-label="`Cambiar el estado de ${orderLabel(item)}: ${getStatusText(item.status)}`"
                  >
                    {{ getStatusText(item.status) }}
                  </v-chip>
                </template>
                <v-list density="compact">
                  <v-list-subheader>Cambiar estado</v-list-subheader>
                  <v-list-item
                    v-for="status in orderStatusFlow"
                    :key="status"
                    :active="item.status === status"
                    @click="changeStatus(item, status)"
                  >
                    <template #prepend>
                      <v-icon :color="getStatusColor(status)" size="small">mdi-circle</v-icon>
                    </template>
                    <v-list-item-title>{{ getStatusText(status) }}</v-list-item-title>
                  </v-list-item>
                </v-list>
              </v-menu>
              <v-chip v-else :color="getStatusColor(item.status)" size="small">
                {{ getStatusText(item.status) }}
              </v-chip>
            </template>
            
            <template #item.payment_status="{ item }">
              <v-chip :color="getPagoColor(paymentState(item))" size="small">
                {{ getPagoText(paymentState(item)) }}
              </v-chip>
            </template>
            
            <template #item.total="{ item }">
              <span class="font-weight-bold tabular-nums text-no-wrap">
                {{ money(item.total) }}
              </span>
              <div
                v-if="Number(item.pending_balance) > 0 && item.payment_status === 'partial'"
                class="text-error text-caption text-no-wrap"
              >
                Debe: {{ money(item.pending_balance) }}
              </div>
            </template>
            
            <template #item.waiter="{ item }">
              {{ item.waiter || '—' }}
            </template>

            <template #item.created_at="{ item }">
              <div class="text-no-wrap text-caption">
                {{ formatRecent(item.created_at) }}
                <v-chip
                  v-if="isOverdue(item)"
                  color="warning"
                  size="x-small"
                  variant="flat"
                  class="ml-1"
                >
                  Otro día
                </v-chip>
              </div>
            </template>
            
            <template #item.actions="{ item }">
              <div class="d-flex align-center justify-end ga-1 text-no-wrap">
                <!-- Cobrar es la acción principal de la página: a la vista, no en el menú. -->
                <LockableButton
                  v-if="isOpen(item) && canCharge"
                  icon="mdi-cash-check"
                  color="primary"
                  size="small"
                  variant="flat"
                  @click="openPayDialog(item)"
                >
                  Cobrar
                </LockableButton>
                <v-btn
                  v-else-if="item.payment_status === 'paid'"
                  size="small"
                  variant="tonal"
                  color="primary"
                  @click="printReceipt(item)"
                >
                  <v-icon start>mdi-printer</v-icon>
                  Tirilla
                </v-btn>
                <v-menu v-if="isOpen(item) || item.payment_status === 'paid'">
                  <template #activator="{ props }">
                    <v-btn icon size="small" variant="text" aria-label="Más acciones del pedido" v-bind="props">
                      <v-icon>mdi-dots-vertical</v-icon>
                    </v-btn>
                  </template>
                  <!-- Neutral icons; only the destructive entries are colored. -->
                  <v-list density="compact">
                    <v-list-item v-if="invoicedSales(item).length" @click="printSaleInvoices(item, invoicedSales(item))">
                      <template #prepend>
                        <v-icon>mdi-file-document-outline</v-icon>
                      </template>
                      <v-list-item-title>{{ documentAction(invoicedSales(item)) }}</v-list-item-title>
                    </v-list-item>
                    <v-list-item v-if="item.payment_status === 'paid' && canCharge" @click="openTipDialog(item)">
                      <template #prepend>
                        <v-icon>mdi-hand-coin</v-icon>
                      </template>
                      <v-list-item-title>Agregar propina</v-list-item-title>
                    </v-list-item>
                    <v-list-item v-if="item.payment_status === 'paid' && isAdmin" @click="openRevertDialog(item)">
                      <template #prepend>
                        <v-icon color="error">mdi-undo-variant</v-icon>
                      </template>
                      <v-list-item-title>Revertir cobro</v-list-item-title>
                    </v-list-item>
                    <v-list-item v-if="isOpen(item)" @click="printPreBill(item)">
                      <template #prepend>
                        <v-icon>mdi-receipt-text</v-icon>
                      </template>
                      <v-list-item-title>Imprimir cuenta</v-list-item-title>
                    </v-list-item>
                    <v-list-item
                      v-if="isOpen(item) && canChangeStatus && item.status !== 'delivered'"
                      @click="changeStatus(item, 'delivered')"
                    >
                      <template #prepend>
                        <v-icon>mdi-check</v-icon>
                      </template>
                      <v-list-item-title>Marcar entregado</v-list-item-title>
                    </v-list-item>
                    <v-list-item v-if="isOpen(item) && isAdmin" @click="openDiscountDialog(item)">
                      <template #prepend>
                        <v-icon>mdi-percent</v-icon>
                      </template>
                      <v-list-item-title>Aplicar descuento</v-list-item-title>
                    </v-list-item>
                    <v-list-item v-if="isOpen(item) && canCharge" @click="openPagoDialog(item)">
                      <template #prepend>
                        <v-icon>mdi-cash-plus</v-icon>
                      </template>
                      <v-list-item-title>Registrar pago parcial</v-list-item-title>
                    </v-list-item>
                    <!-- Un pedido con productos lo cancela el admin; uno vacío, cualquiera. -->
                    <template v-if="isOpen(item) && (isAdmin || !item.items?.length)">
                      <v-divider />
                      <v-list-item @click="cancelarPedido(item)">
                        <template #prepend>
                          <v-icon color="error">mdi-cancel</v-icon>
                        </template>
                        <v-list-item-title>Cancelar pedido</v-list-item-title>
                      </v-list-item>
                    </template>
                  </v-list>
                </v-menu>
              </div>
            </template>
            
            <template #expanded-row="{ columns, item }">
              <tr>
                <td :colspan="columns.length" class="pa-4 bg-surface-light">
                  <v-row>
                    <v-col cols="12" md="8">
                      <div class="d-flex justify-space-between align-center mb-2">
                        <h4>Productos del pedido</h4>
                        <LockableButton
                          v-if="canManageOrders && item.payment_status !== 'paid'"
                          icon="mdi-plus"
                          color="primary"
                          size="small"
                          variant="tonal"
                          @click="openAgregarItemsDialog(item)"
                        >
                          Agregar productos
                        </LockableButton>
                      </div>
                      <v-table density="compact">
                        <thead>
                          <tr>
                            <th>Cantidad</th>
                            <th>Producto</th>
                            <th v-if="hasGuests(item)">Persona</th>
                            <th>Precio unit.</th>
                            <th>Total</th>
                            <th>Acciones</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr v-for="orderItem in item.items" :key="orderItem.id">
                            <td class="text-no-wrap">{{ lineQuantity(orderItem.quantity, orderItem.unit) }}</td>
                            <td>
                              {{ orderItem.product_name }}
                              <span v-if="orderItem.variant" class="text-medium-emphasis"> ({{ orderItem.variant }})</span>
                              <div v-if="orderItem.issuer" class="text-caption text-medium-emphasis">Vende {{ orderItem.issuer }}</div>
                            </td>
                            <td v-if="hasGuests(item)">
                              <v-chip size="x-small" :color="orderItem.guest_number ? 'primary' : undefined" variant="tonal">
                                {{ guestLabel(orderItem.guest_number, item.guest_names) }}
                              </v-chip>
                            </td>
                            <td>
                              {{ money(orderItem.unit_price) }}
                              <div v-if="orderItem.price_list_name" class="text-caption text-medium-emphasis">
                                Lista {{ orderItem.price_list_name }}
                              </div>
                              <div v-if="orderItem.original_price != null && orderItem.original_price !== orderItem.unit_price" class="text-caption text-medium-emphasis">
                                antes {{ money(orderItem.original_price) }}
                              </div>
                            </td>
                            <td class="font-weight-bold">{{ money(orderItem.total_price) }}</td>
                            <td>
                              <v-btn
                                v-if="item.payment_status !== 'paid'"
                                icon
                                size="x-small"
                                variant="text"
                                :aria-label="`Editar ${orderItem.product_name ?? 'el producto'}`" @click="openEditItemDialog(item, orderItem)"
                              >
                                <v-icon size="small">mdi-pencil</v-icon>
                              </v-btn>
                            </td>
                          </tr>
                        </tbody>
                      </v-table>
                    </v-col>
                    <v-col cols="12" md="4">
                      <v-card variant="tonal">
                        <v-card-text>
                          <template v-if="item.time">
                            <div class="d-flex justify-space-between mb-1 align-center">
                              <span>
                                ⏱ Tiempo
                                <v-chip
                                  v-if="item.time.running"
                                  size="x-small"
                                  :color="isOvertime(item.time) ? 'error' : 'success'"
                                  class="ml-1"
                                >
                                  {{ elapsedLabel(item.time) }}
                                </v-chip>
                                <span v-else class="text-caption text-medium-emphasis">({{ item.time.minutes_billed }} min)</span>
                              </span>
                              <span class="font-weight-medium tabular-nums">
                                {{ money(item.time.running ? liveTimeAmount(item.time) : item.time.amount) }}
                              </span>
                            </div>
                            <div class="d-flex justify-space-between align-center text-caption text-medium-emphasis mb-2">
                              <span>{{ timeBillingText(item.time) }}</span>
                              <v-btn
                                v-if="canManageOrders && isOpen(item)"
                                size="x-small"
                                variant="text"
                                color="primary"
                                :aria-label="`Cambiar el cobro del tiempo de ${orderLabel(item)}`"
                                @click="openTimeBillingDialog(item)"
                              >
                                Cambiar
                              </v-btn>
                            </div>
                            <v-btn
                              v-if="item.time.running && item.payment_status !== 'paid'"
                              size="x-small"
                              color="warning"
                              variant="tonal"
                              block
                              class="mb-2"
                              @click="stopTime(item)"
                            >
                              <v-icon start size="small">mdi-timer-stop</v-icon>
                              Detener tiempo
                            </v-btn>
                          </template>
                          <div class="d-flex justify-space-between mb-2">
                            <span>Subtotal:</span>
                            <span>{{ money(item.subtotal) }}</span>
                          </div>
                          <div v-if="item.discount_percentage > 0 || item.discount_amount > 0" class="d-flex justify-space-between mb-2 text-warning">
                            <span>Descuento:</span>
                            <span>-{{ money(Number(item.subtotal || 0) * Number(item.discount_percentage || 0) / 100 + Number(item.discount_amount || 0)) }}</span>
                          </div>
                          <div v-if="Number(item.delivery_fee) > 0" class="d-flex justify-space-between mb-2">
                            <span>Domicilio:</span>
                            <span>{{ money(item.delivery_fee) }}</span>
                          </div>
                          <div v-if="Number(item.tip) > 0" class="d-flex justify-space-between mb-2">
                            <span>Propina:</span>
                            <span>{{ money(item.tip) }}</span>
                          </div>
                          <v-divider class="my-2" />
                          <div class="d-flex justify-space-between font-weight-bold">
                            <span>Total:</span>
                            <span class="tabular-nums">{{ money(item.total) }}</span>
                          </div>
                          <!-- Prices include their taxes: what the total carries of each one. -->
                          <div
                            v-for="tax in item.taxes ?? []"
                            :key="`${tax.tax_id}-${tax.rate_label}`"
                            class="d-flex justify-space-between text-caption text-medium-emphasis"
                          >
                            <span>Incluye {{ taxLineLabel(tax) }}</span>
                            <span class="tabular-nums">{{ money(tax.printed_amount ?? tax.amount) }}</span>
                          </div>
                          <div v-if="item.invoice_number" class="d-flex justify-space-between text-caption text-medium-emphasis mt-1">
                            <span>Factura:</span>
                            <span>{{ item.invoice_number }}</span>
                          </div>
                          <div v-if="issuerDocuments(item)" class="d-flex justify-space-between text-caption text-medium-emphasis mt-1">
                            <span>Cuenta de cobro:</span>
                            <span>{{ issuerDocuments(item) }}</span>
                          </div>
                          <!-- Cuentas separadas: lo que debe cada persona (y su parte del tiempo). -->
                          <template v-if="hasBills(item)">
                            <v-divider class="my-2" />
                            <div class="text-caption text-medium-emphasis mb-1">Por persona</div>
                            <div
                              v-for="guest in billsOf(item)"
                              :key="guest.number ?? 0"
                              class="d-flex justify-space-between text-body-2"
                            >
                              <span>
                                {{ guest.label }}
                                <v-icon v-if="guest.paid" size="small" color="success">mdi-check-circle</v-icon>
                              </span>
                              <span :class="guest.paid ? 'text-medium-emphasis' : ''">{{ money(guest.amount) }}</span>
                            </div>
                          </template>
                          <div v-if="Number(item.amount_paid) > 0 && item.payment_status !== 'paid'" class="d-flex justify-space-between mt-2">
                            <span>Pagado:</span>
                            <span>{{ money(item.amount_paid) }}</span>
                          </div>
                          <div v-if="Number(item.pending_balance) > 0" class="d-flex justify-space-between text-error font-weight-bold">
                            <span>Pendiente:</span>
                            <span>{{ money(item.pending_balance) }}</span>
                          </div>
                        </v-card-text>
                      </v-card>
                      <div v-if="item.notes" class="mt-3">
                        <strong>Notas:</strong>
                        <p class="text-medium-emphasis">{{ item.notes }}</p>
                      </div>
                    </v-col>
                  </v-row>
                </td>
              </tr>
            </template>
          </v-data-table-server>
        </v-card>
      </v-col>
    </v-row>

    <!-- Dialog: agregar propina a un pedido ya pagado -->
    <v-dialog v-model="tipDialog" max-width="440" persistent>
      <v-card>
        <v-card-title>Agregar propina</v-card-title>
        <v-card-text>
          <p class="text-body-2 text-medium-emphasis mb-3">
            El pedido {{ tippingOrder && orderReference(tippingOrder) }} ya está pagado. La propina es
            voluntaria (Ley 1935 de 2018) y se registra aparte de la venta.
          </p>
          <MoneyField v-model="tipAmount" label="Propina" autofocus empty-as-zero />
          <v-select
            v-model="tipMethod"
            :items="saleMethods"
            label="Medio de pago de la propina"
            :hint="saleMethods.length ? undefined : noSaleMethods"
            persistent-hint
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="tipDialog = false">Cancelar</v-btn>
          <v-btn color="primary" :loading="saving" :disabled="!(tipAmount > 0) || !tipMethod" @click="saveTip">
            Agregar propina
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog: revertir cobro -->
    <v-dialog v-model="revertDialog" max-width="480" persistent>
      <v-card>
        <v-card-title>Revertir cobro</v-card-title>
        <v-card-text>
          <v-alert type="warning" variant="tonal" density="compact" class="mb-3">
            El pedido volverá a quedar pendiente de pago y se borrarán los pagos
            registrados. Queda anotado quién lo hizo y por qué.
          </v-alert>
          <v-text-field
            v-model="revertReason"
            placeholder="Ej: se cobró en la mesa equivocada"
            autofocus
          >
            <template #label>
              ¿Por qué se revierte? <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
            </template>
          </v-text-field>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="revertDialog = false">Cancelar</v-btn>
          <v-btn color="error" :loading="saving" :disabled="!revertReason.trim()" @click="revertPayment">
            Revertir cobro
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!--
      Dialog Cobrar. El orden importa: primero se imprime la CUENTA (sin
      número de factura) con el total con y sin propina, el cliente elige, y
      solo al confirmar el cobro el backend toma el consecutivo de la
      resolución DIAN. Imprimir la factura antes de cobrar gastaría un
      consecutivo en una venta que quizá no ocurre. Cobrar no imprime nada:
      la tirilla y la factura se piden desde el mensaje del cobro o en la fila.
    -->
    <v-dialog v-model="payDialog" max-width="760" persistent scrollable>
      <v-card v-if="selectedOrder">
        <v-card-title class="d-flex align-center">
          Cobrar pedido {{ orderReference(selectedOrder) }}
          <span v-if="selectedOrder.number && selectedOrder.dining_table" class="text-body-2 text-medium-emphasis ml-2">
            {{ selectedOrder.dining_table.display_name }}
          </span>
          <v-spacer />
          <v-btn icon="mdi-close" variant="text" size="small" aria-label="Cerrar" @click="payDialog = false" />
        </v-card-title>
        <v-card-text>
          <!-- Segundo emisor: one charge, two documents; anything finer needs the account separated. -->
          <v-alert v-if="selectedOrder.mixed_sellers" type="info" variant="tonal" density="compact" class="mb-4">
            <p class="mb-2">
              Esta cuenta tiene productos que vende {{ otherSellers(selectedOrder) }}. Al cobrarla toda junta salen dos
              documentos: el de tu empresa y una cuenta de cobro a nombre de {{ otherSellers(selectedOrder) }}. Para cobrar
              por persona, con varias formas de pago o a crédito, sepárala primero.
            </p>
            <v-btn size="small" variant="tonal" :loading="saving" @click="separarCuenta">Separar la cuenta</v-btn>
          </v-alert>
          <!-- La mesa separó la cuenta: se pregunta si pagan juntos o cada uno lo suyo. -->
          <v-btn-toggle
            v-if="hasBills(selectedOrder) && !selectedOrder.mixed_sellers"
            v-model="payMode"
            mandatory
            density="compact"
            color="primary"
            class="mb-4"
          >
            <v-btn value="together">Todos juntos</v-btn>
            <v-btn value="split">Por persona</v-btn>
          </v-btn-toggle>

          <v-select
            v-model="payMethod"
            :items="chargeMethodOptions"
            label="Método de pago"
            class="mb-1"
          />
          <v-alert v-if="!saleMethods.length" type="warning" variant="tonal" density="compact" class="mb-3">
            {{ noSaleMethods }}
          </v-alert>

          <template v-if="payMode === 'split'">
            <p class="text-body-2 text-medium-emphasis mb-2">
              <template v-if="selectedOrder.time?.billing === 'person'">
                Cada persona paga lo suyo y su parte del tiempo
                ({{ money(liveShareAmount(selectedOrder.time)) }}{{ selectedOrder.time.running ? ' hasta ahora' : '' }}).
                El tiempo de quien no pague aquí se cobra con «Todos juntos».
              </template>
              <template v-else>
                Cada persona paga lo suyo. Los descuentos y cargos de la mesa se reparten
                proporcionalmente.
              </template>
              Al pagar la última, el pedido queda cerrado.
            </p>
            <v-row dense class="align-center mb-1">
              <v-col cols="12" sm="7">
                <v-switch
                  v-model="tipEnabled"
                  label="Sugerir propina voluntaria"
                  color="primary"
                  hide-details
                  density="compact"
                />
              </v-col>
              <v-col v-if="tipEnabled" cols="12" sm="5">
                <v-text-field
                  v-model.number="tipPercent"
                  label="Propina sugerida (%)"
                  type="number"
                  min="0"
                  max="100"
                  suffix="%"
                  density="compact"
                  hide-details
                />
              </v-col>
            </v-row>
            <p v-if="tipEnabled" class="text-caption text-medium-emphasis mb-2">
              La propina es voluntaria (Ley 1935 de 2018). El monto sugerido es solo una
              referencia: a cada persona se le cobra la propina que escribas, o ninguna.
            </p>
            <v-list density="compact" class="border rounded mb-2">
              <v-list-item v-for="guest in billsOf(selectedOrder)" :key="guest.number ?? 0">
                <v-list-item-title>
                  {{ guest.label }}
                  <span v-if="guest.items_count" class="text-caption text-medium-emphasis"> · {{ guest.items_count }} prod.</span>
                  <span v-if="Number(guest.time_amount) > 0" class="text-caption text-medium-emphasis">
                    · tiempo {{ money(guest.time_amount) }}
                  </span>
                  <span v-else-if="guest.time_paid" class="text-caption text-medium-emphasis"> · tiempo pagado</span>
                </v-list-item-title>
                <v-list-item-subtitle>
                  <span v-if="guest.paid" class="text-success">Pagado</span>
                  <template v-else>
                    <strong>{{ money(guest.pending_amount) }}</strong>
                    <span v-if="tipEnabled && guestTip(guest) > 0" class="text-medium-emphasis">
                      · con propina {{ money(guest.pending_amount + guestTip(guest)) }}
                    </span>
                    <span v-else-if="tipEnabled && guestSuggestedTip(guest) > 0" class="text-medium-emphasis">
                      · sugerida {{ tipPercent }}%: {{ money(guestSuggestedTip(guest)) }}
                      <a href="#" class="text-primary text-decoration-none" @click.prevent="useGuestSuggested(guest)">usar</a>
                    </span>
                  </template>
                </v-list-item-subtitle>
                <template #append>
                  <div class="d-flex align-center flex-wrap justify-end ga-1">
                    <MoneyField
                      v-if="tipEnabled && !guest.paid"
                      :model-value="guestTip(guest)"
                      label="Propina"
                      density="compact"
                      hide-details
                      width="120"
                      empty-as-zero
                      @update:model-value="value => setGuestTip(guest, value)"
                    />
                    <v-btn
                      size="small"
                      variant="text"
                      color="primary"
                      :loading="printing"
                      @click="printGuestBill(selectedOrder, guest.number)"
                    >
                      <v-icon start>mdi-printer</v-icon>
                      Cuenta
                    </v-btn>
                    <template v-if="!guest.paid">
                      <v-btn
                        v-if="tipEnabled && guestTip(guest) > 0"
                        size="small"
                        color="primary"
                        variant="tonal"
                        :loading="saving"
                        @click="cobrarPersona(guest, true)"
                      >
                        Cobrar con propina
                      </v-btn>
                      <v-btn
                        size="small"
                        :color="tipEnabled && guestTip(guest) > 0 ? undefined : 'primary'"
                        :variant="tipEnabled && guestTip(guest) > 0 ? 'text' : 'tonal'"
                        :loading="saving"
                        @click="cobrarPersona(guest, false)"
                      >
                        {{ tipEnabled && guestTip(guest) > 0 ? 'Cobrar sin propina' : 'Cobrar' }}
                      </v-btn>
                    </template>
                  </div>
                </template>
              </v-list-item>
            </v-list>
            <div class="d-flex justify-space-between text-body-2">
              <span>Pendiente de la mesa:</span>
              <strong class="text-error">{{ money(selectedOrder.pending_balance) }}</strong>
            </div>
          </template>
          <template v-else>
          <!-- Varias formas de pago en un solo cobro: la del selector de arriba cobra lo que falta. -->
          <template v-if="!onCredit">
            <v-row v-for="(line, index) in extraLines" :key="index" dense class="align-center mb-1">
              <v-col cols="12" sm="6">
                <v-select
                  v-model="line.method"
                  :items="extraMethodOptions(index)"
                  label="Otra forma de pago"
                  density="compact"
                  hide-details
                />
              </v-col>
              <v-col cols="10" sm="5">
                <MoneyField v-model="line.amount" label="Valor" density="compact" hide-details empty-as-zero />
              </v-col>
              <v-col cols="2" sm="1" class="text-center">
                <v-btn
                  icon="mdi-close"
                  variant="text"
                  size="small"
                  :aria-label="`Quitar la forma de pago ${paymentMethodLabel(line.method)}`"
                  @click="extraLines.splice(index, 1)"
                />
              </v-col>
            </v-row>
            <v-btn
              v-if="unusedSaleMethods.length && !selectedOrder.mixed_sellers"
              variant="text"
              color="primary"
              size="small"
              prepend-icon="mdi-plus"
              class="mb-2"
              @click="addPayLine"
            >
              Agregar otra forma de pago
            </v-btn>
            <p v-if="splitting" class="text-body-2 tabular-nums mb-2" :class="{ 'text-error': firstLineAmount < 1 }">
              <template v-if="firstLineAmount >= 1">
                Resta por cobrar con {{ paymentMethodLabel(payMethod) }}: <strong>{{ money(firstLineAmount) }}</strong>
              </template>
              <template v-else>
                Las otras formas de pago ya suman el total: bájales el valor para que {{ paymentMethodLabel(payMethod) }} cobre lo que falta.
              </template>
            </p>
          </template>

          <CustomerPicker
            v-model="payCustomerId"
            :known="payKnownCustomers"
            :label="onCredit ? undefined : 'Cliente (opcional)'"
            :hint="onCredit ? 'Queda debiendo la venta en Cartera' : 'Se registra en la venta y sale en la factura'"
            persistent-hint
            clearable
          >
            <template v-if="onCredit" #label>
              Cliente que queda debiendo <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
            </template>
          </CustomerPicker>

          <!-- A crédito: what the customer owes goes to Cartera, nothing to the drawer. -->
          <template v-if="onCredit">
            <v-btn
              v-if="!newCustomerOpen"
              variant="text"
              color="primary"
              size="small"
              prepend-icon="mdi-account-plus"
              class="mt-1"
              @click="openNewCustomer"
            >
              Nuevo cliente
            </v-btn>
            <v-card v-else variant="outlined" class="pa-3 mt-3">
              <v-form ref="newCustomerFormRef" @submit.prevent="createCreditCustomer">
                <div class="text-subtitle-2 mb-2">Nuevo cliente</div>
                <v-row dense>
                  <v-col cols="12" sm="5">
                    <v-select
                      v-model="newCustomer.document_type"
                      :items="options(customerDocumentTypeLabels)"
                      label="Tipo de documento"
                      density="compact"
                    />
                  </v-col>
                  <v-col cols="12" sm="7">
                    <v-text-field
                      v-model="newCustomer.document_number"
                      label="Número de documento"
                      density="compact"
                      :rules="[filled('Escribe el número de documento'), documentRule(newCustomer.document_type)]"
                    />
                  </v-col>
                  <v-col cols="12" sm="7">
                    <v-text-field
                      v-model="newCustomer.name"
                      label="Nombre"
                      density="compact"
                      :rules="[filled('Escribe el nombre del cliente')]"
                    />
                  </v-col>
                  <v-col cols="12" sm="5">
                    <v-text-field v-model="newCustomer.phone" label="Teléfono (opcional)" density="compact" />
                  </v-col>
                </v-row>
                <v-alert v-if="newCustomerError" type="error" variant="tonal" density="compact" class="mb-2">
                  {{ newCustomerError }}
                </v-alert>
                <div class="d-flex justify-end ga-2">
                  <v-btn variant="text" @click="newCustomerOpen = false">Cancelar</v-btn>
                  <v-btn type="submit" color="primary" variant="tonal" :loading="creatingCustomer">Crear cliente</v-btn>
                </div>
              </v-form>
            </v-card>

            <DateField
              v-model="payDueDate"
              label="Vence"
              :min="todayIso()"
              :hint="dueDateHint"
              persistent-hint
              class="mt-3"
            />
            <v-alert type="info" variant="tonal" density="compact" class="mt-3">
              No entra dinero a la caja: la venta queda en la cartera
              {{ creditCustomer ? `de ${creditCustomer.name}` : 'del cliente' }} y sus abonos se registran en Cartera.
            </v-alert>
          </template>

          <!-- Propina: apagada, el negocio no la ofrece y no aparece en la cuenta. -->
          <v-switch
            v-if="!onCredit"
            v-model="tipEnabled"
            label="Sugerir propina voluntaria"
            color="primary"
            hide-details
            density="compact"
            class="mt-3"
          />
          <template v-if="tipEnabled && !onCredit">
            <v-row dense class="mt-1">
              <v-col cols="5">
                <v-text-field
                  v-model.number="tipPercent"
                  label="Sugerida (%)"
                  type="number"
                  min="0"
                  max="100"
                  suffix="%"
                  density="compact"
                  hide-details
                />
              </v-col>
              <v-col cols="7">
                <MoneyField
                  v-model="payTip"
                  label="Propina (opcional)"
                  density="compact"
                  hint="Se calcula con el porcentaje; puedes ajustar el valor"
                  persistent-hint
                  empty-as-zero
                />
              </v-col>
            </v-row>
            <p class="text-caption text-medium-emphasis mt-2 mb-0">
              La propina es voluntaria (Ley 1935 de 2018). Primero
              <strong>imprime la cuenta</strong>: el cliente ve el total con y sin
              propina y decide; después cobras con la opción que eligió.
            </p>
            <p v-if="splitting" class="text-caption text-medium-emphasis mt-1 mb-0">
              Con varias formas de pago se cobra la propina escrita, con {{ paymentMethodLabel(payMethod) }}: bórrala si el cliente no la deja.
            </p>
          </template>

          <v-card flat color="surface-light" class="pa-3 mt-3">
            <div v-if="Number(selectedOrder.amount_paid) > 0" class="d-flex justify-space-between text-medium-emphasis mb-1">
              <span>Ya pagado (personas que pagaron aparte):</span>
              <span>{{ money(selectedOrder.amount_paid) }}</span>
            </div>
            <div v-if="onCredit" class="d-flex justify-space-between tabular-nums">
              <span>Queda debiendo:</span>
              <strong>{{ money(selectedOrder.pending_balance) }}</strong>
            </div>
            <div v-else class="d-flex justify-space-between tabular-nums">
              <span>Total sin propina:</span>
              <strong>{{ money(payBase) }}</strong>
            </div>
            <div v-if="tipOffered" class="d-flex justify-space-between mt-1 tabular-nums">
              <span>Total con propina:</span>
              <strong>{{ money(payBase + payTip) }}</strong>
            </div>
          </v-card>

          <!-- Las vueltas son solo para el cajero: no se guardan ni se imprimen. -->
          <v-row v-if="cashDue.length" dense class="mt-3 align-center">
            <v-col cols="12" sm="6">
              <MoneyField v-model="cashReceived" label="Efectivo recibido" density="compact" hide-details />
            </v-col>
            <v-col cols="12" sm="6" class="text-body-2 tabular-nums" aria-live="polite">
              <div v-for="change in changeLines" :key="change.text" :class="{ 'text-error': change.short }">
                {{ change.text }}
              </div>
            </v-col>
          </v-row>

          </template>
        </v-card-text>
        <v-card-actions class="flex-wrap">
          <v-btn
            v-if="payMode === 'together'"
            :variant="tipOffered ? 'tonal' : 'text'"
            color="primary"
            :loading="printing"
            @click="printPreBill(selectedOrder)"
          >
            <v-icon start>mdi-printer</v-icon>
            Imprimir cuenta
          </v-btn>
          <v-spacer />
          <v-btn @click="payDialog = false">{{ payMode === 'split' ? 'Cerrar' : 'Cancelar' }}</v-btn>
          <template v-if="payMode === 'together'">
            <v-btn
              v-if="tipOffered && !splitting"
              color="primary"
              variant="tonal"
              :loading="saving"
              :disabled="!payMethod"
              @click="confirmarCobro(true)"
            >
              Cobrar con propina
            </v-btn>
            <v-btn
              color="primary"
              variant="flat"
              :loading="saving"
              :disabled="!payMethod || (onCredit && (!payCustomerId || !payDueDate)) || (splitting && !splitReady)"
              @click="confirmarCobro(false)"
            >
              {{ onCredit ? 'Vender a crédito' : tipOffered && !splitting ? 'Cobrar sin propina' : 'Confirmar cobro' }}
            </v-btn>
          </template>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog Descuento -->
    <v-dialog v-model="discountDialog" max-width="400">
      <v-card>
        <v-card-title>Aplicar descuento</v-card-title>
        <v-card-text>
          <v-radio-group v-model="discountType" inline>
            <v-radio label="Porcentaje" value="percentage" />
            <v-radio label="Monto fijo" value="amount" />
          </v-radio-group>
          <MoneyField v-if="discountType === 'amount'" v-model="discountValue" label="Monto" empty-as-zero />
          <v-text-field
            v-else
            v-model.number="discountValue"
            label="Porcentaje (%)"
            type="number"
            min="0"
            max="100"
          />
          <v-text-field
            v-model="discountReason"
            label="Motivo (opcional)"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="discountDialog = false">Cancelar</v-btn>
          <v-btn color="primary" :loading="saving" @click="applyDiscount">Aplicar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Who pays the table time and how many play, while the order is open. -->
    <v-dialog v-model="timeBillingDialog" max-width="440">
      <v-card>
        <v-card-title>Cobro del tiempo</v-card-title>
        <v-card-text>
          <v-btn-toggle
            v-model="timeBillingForm.billing"
            mandatory
            density="compact"
            color="primary"
            class="mb-4"
            aria-label="Cobro del tiempo"
          >
            <v-btn value="table">{{ timeBillingLabels.table }}</v-btn>
            <v-btn value="person">{{ timeBillingLabels.person }}</v-btn>
          </v-btn-toggle>
          <v-text-field
            v-if="timeBillingForm.billing === 'person'"
            v-model.number="timeBillingForm.players"
            label="Jugadores"
            type="number"
            min="1"
            max="50"
            autofocus
          />
          <p class="text-body-2 text-medium-emphasis mb-0">
            {{ timeBillingForm.billing === 'person'
              ? 'El número de jugadores cuenta para todo el tiempo de la mesa: cada jugador paga el tiempo completo, también quien llegó después.'
              : 'La mesa paga su tiempo, sin importar cuántos jueguen.' }}
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="timeBillingDialog = false">Cancelar</v-btn>
          <v-btn
            color="primary"
            :loading="saving"
            :disabled="timeBillingForm.billing === 'person' && !validPlayers(timeBillingForm.players)"
            @click="saveTimeBilling"
          >
            Guardar
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Pago parcial / división de cuenta -->
    <PartialPaymentDialog
      v-model="pagoDialog"
      :order="selectedOrder"
      @paid="onPartialPaid"
      @failed="message => showMessage(message, 'error')"
    />

    <!-- Dialog Editar item -->
    <v-dialog v-model="editItemDialog" max-width="400">
      <v-card>
        <v-card-title>Editar item</v-card-title>
        <v-card-text>
          <p class="mb-4 font-weight-bold">{{ selectedItem?.product_name }}</p>
          <!-- Lo pesado lleva los decimales de la empresa ("1,25"); lo demás, unidades enteras. -->
          <MoneyField
            v-if="selectedItem?.unit"
            v-model="editItemData.quantity"
            quantity
            :decimals="authStore.quantityDecimals"
            label="Cantidad"
            :suffix="selectedItem.unit"
            :rules="[value => (value ?? 0) > 0 || 'Escribe una cantidad mayor que 0']"
          />
          <v-text-field
            v-else
            v-model.number="editItemData.quantity"
            label="Cantidad"
            type="number"
            min="1"
          />
          <v-select
            v-model="editItemData.guest_number"
            :items="guestOptions"
            label="Persona (cuentas separadas)"
            hint="Compartido = lo paga la mesa junta"
            persistent-hint
            class="mb-2"
          />
          <!-- The product lets the seller pick: its base price or a list's, without the grant. -->
          <v-select
            v-if="editItemOptions.length > 1"
            v-model="editItemData.price_list"
            :items="editItemOptions"
            label="Precio de la lista"
            class="mb-2"
            @update:model-value="onEditItemPick"
          />
          <!-- Another price takes "Cambiar precio en pedidos"; discounting is the admin's. -->
          <MoneyField
            v-if="canChangePrices"
            v-model="editItemData.unit_price"
            label="Precio unitario"
            :hint="selectedItem?.original_price != null ? `Antes ${money(selectedItem.original_price)}` : undefined"
            :persistent-hint="selectedItem?.original_price != null"
            :rules="[value => value !== null || 'Escribe el precio unitario']"
          />
          <MoneyField v-if="isAdmin" v-model="editItemData.discount" label="Descuento" empty-as-zero />
        </v-card-text>
        <v-card-actions>
          <v-btn color="error" variant="text" @click="eliminarItem">Eliminar</v-btn>
          <v-spacer />
          <v-btn @click="editItemDialog = false">Cancelar</v-btn>
          <v-btn
            color="primary"
            :loading="saving"
            :disabled="canChangePrices && editItemData.unit_price === null"
            @click="guardarItem"
          >
            Guardar
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog Nuevo pedido -->
    <v-dialog v-model="nuevoPedidoDialog" max-width="1200" persistent scrollable>
      <v-card>
        <v-card-title class="bg-primary">
          <v-icon start>mdi-receipt-text-plus</v-icon>
          {{ workOrderId ? 'Repuestos y mano de obra' : 'Nuevo pedido' }}
        </v-card-title>
        <v-card-text class="pt-4">
          <!-- Segment, customer and table side by side, in that order: the segment
               narrows the customers the next field offers (a seller's zone). -->
          <v-row dense>
            <v-col v-if="segments.length" cols="12" :md="newOrderFieldCols">
              <v-select
                v-model="orderSegmentId"
                :items="segmentOptions"
                label="Segmento"
                hint="El campo Cliente muestra solo sus clientes"
                persistent-hint
                @update:model-value="nuevoPedido.customer_id = null"
              />
            </v-col>
            <v-col cols="12" :md="newOrderFieldCols">
              <CustomerPicker
                v-model="nuevoPedido.customer_id"
                final-consumer
                :segment-id="orderSegmentId"
                label="Cliente"
                :hint="orderSegmentId ? 'Clientes del segmento elegido' : 'Búscalo por nombre o documento'"
                persistent-hint
              />
            </v-col>
            <!-- By customer there is no table to pick. -->
            <v-col v-if="newOrderTakesTables" cols="12" :md="newOrderFieldCols">
              <v-select
                v-model="nuevoPedido.dining_table_id"
                :items="mesasDisponibles"
                :item-title="(t: any) => t.display_name || `Mesa ${t.number}`"
                :item-props="(t: any) => (t.status === 'reserved' ? { disabled: true, subtitle: reservedTableLabel(t) } : {})"
                item-value="id"
                label="Mesa (opcional)"
                hint="Sin mesa el pedido queda como venta de mostrador"
                persistent-hint
                clearable
              />
            </v-col>
          </v-row>

          <!-- A table that bills by time opens with its clock: who pays it is decided here. -->
          <v-card v-if="newOrderTable?.table_type === 'billiard'" elevation="0" color="surface-light" class="pa-3 mt-2">
            <div class="d-flex align-center flex-wrap ga-3">
              <span class="text-subtitle-2">Cobro del tiempo · {{ money(newOrderTable.hourly_rate) }}/h</span>
              <v-btn-toggle
                v-model="nuevoPedido.time_billing"
                mandatory
                density="compact"
                color="primary"
                aria-label="Cobro del tiempo"
              >
                <v-btn value="table">{{ timeBillingLabels.table }}</v-btn>
                <v-btn value="person">{{ timeBillingLabels.person }}</v-btn>
              </v-btn-toggle>
              <v-text-field
                v-if="nuevoPedido.time_billing === 'person'"
                v-model.number="nuevoPedido.time_players"
                label="Jugadores"
                type="number"
                min="1"
                max="50"
                density="compact"
                hide-details
                max-width="140"
                autofocus
              />
            </div>
            <p class="text-body-2 text-medium-emphasis mt-2 mb-0">{{ newOrderTimeHint }}</p>
          </v-card>

          <v-divider class="my-4" />

          <ProductPicker
            :menu="menu"
            :loading="loadingMenu"
            :selection="nuevoPedido.items"
            :guest-names="nuevoPedido.guest_names"
            :price-list="menuPriceList"
            :price-lists="canChangePrices ? menuPriceLists : undefined"
            :price-list-choice="nuevoPedido.price_list_override"
            :customer-price-list="menuCustomerPriceList"
            :can-edit-prices="canChangePrices"
            @choose-list="elegirListaNuevo"
            @add="agregarAlPedido"
            @remove="quitarDelPedido"
            @quantity="fijarCantidad"
            @rename="renombrarPersonaNueva"
            @price="setLinePrice"
            @pick="pickLinePrice"
          />

          <v-textarea
            v-model="nuevoPedido.notes"
            label="Notas (opcional)"
            rows="2"
            class="mt-4"
          />
        </v-card-text>
        <v-card-actions>
          <div v-if="nuevoPedido.items.length || !opensByTime" class="text-h6 ml-4">
            Total: {{ money(totalNuevoPedido) }}
          </div>
          <v-spacer />
          <v-btn @click="nuevoPedidoDialog = false">Cancelar</v-btn>
          <v-btn
            color="primary"
            :loading="saving"
            :disabled="!canCreateOrder"
            @click="crearPedido"
          >
            <v-icon start>mdi-check</v-icon>
            {{ nuevoPedido.items.length === 0 && opensByTime ? 'Abrir mesa' : 'Crear pedido' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog Agregar productos a un pedido abierto -->
    <v-dialog v-model="agregarItemsDialog" max-width="900" persistent scrollable>
      <v-card>
        <v-card-title class="bg-primary">
          <v-icon start>mdi-plus-box</v-icon>
          Agregar productos al pedido {{ selectedOrder && orderReference(selectedOrder) }}
        </v-card-title>
        <v-card-text class="pt-4">
          <ProductPicker
            :menu="menu"
            :loading="loadingMenu"
            :selection="itemsParaAgregar"
            :existing-guests="guestsOf(selectedOrder)"
            :guest-names="agregarGuestNames"
            :price-list="menuPriceList"
            :price-lists="canChangePrices ? menuPriceLists : undefined"
            :price-list-choice="selectedOrder?.price_list_override ?? null"
            :customer-price-list="menuCustomerPriceList"
            :can-edit-prices="canChangePrices"
            @choose-list="elegirListaPedido"
            @price="setLinePrice"
            @pick="pickLinePrice"
            @add="(item: any, guest: number | null) => agregarASeleccion(itemsParaAgregar, item, guest)"
            @remove="(line: PickedLine) => quitarDeSeleccion(itemsParaAgregar, line)"
            @quantity="fijarCantidad"
            @rename="renombrarPersonaExistente"
          />
        </v-card-text>
        <v-card-actions>
          <div class="text-h6 ml-4">
            Total: {{ money(totalParaAgregar) }}
          </div>
          <v-spacer />
          <v-btn @click="agregarItemsDialog = false">Cancelar</v-btn>
          <v-btn
            color="primary"
            :loading="saving"
            :disabled="itemsParaAgregar.length === 0"
            @click="guardarItemsAgregados"
          >
            <v-icon start>mdi-check</v-icon>
            Agregar
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-snackbar
      v-model="snackbar"
      :color="snackbarColor"
      :timeout="snackbarColor === 'error' ? 9000 : snackbarActions.length ? 10000 : 3000"
      closable
    >
      {{ snackbarText }}
      <template v-if="snackbarActions.length" #actions>
        <v-btn v-for="action in snackbarActions" :key="action.text" @click="runSnackbarAction(action)">
          {{ action.text }}
        </v-btn>
      </template>
    </v-snackbar>

    <!-- A new order must be noticed from across the counter, not read in
         passing: its own larger alert at the top, apart from routine messages. -->
    <v-snackbar
      v-model="newOrderAlert"
      color="info"
      location="top"
      :timeout="10000"
      min-width="360"
      max-width="560"
      multi-line
    >
      <div class="d-flex align-center ga-4 py-2">
        <v-icon icon="mdi-bell-ring" size="44" />
        <div>
          <div class="text-h6">
            {{ newOrderCount === 1 ? 'Llegó un pedido nuevo' : `Llegaron ${newOrderCount} pedidos nuevos` }}
          </div>
          <div class="text-body-1">Ya está en la lista de pendientes</div>
        </div>
      </div>
      <template #actions>
        <v-btn variant="text" size="large" @click="newOrderAlert = false">Entendido</v-btn>
      </template>
    </v-snackbar>
  </v-container>
</template>

<script setup lang="ts">
import { errorMessage } from '@/utils/errors';
import { useAuthStore } from '@/stores/auth';
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import {
  ordersService,
  type Order,
  type OrderFlowStatus,
  type OrderItem,
  type OrderPayment,
  type OrderPaymentMethod,
  type OrderReceipt,
  type OrderTime,
  type TimeBilling,
} from '@/services/ordersService';
import { billingService, type Customer, type CustomerSegment } from '@/services/billingService';
import {
  orderStatusLabels,
  orderStatusColors,
  orderStatusFlow,
  paymentStatusLabels,
  paymentStatusColors,
  customerDocumentTypeLabels,
  customerLabel,
  orderLabel,
  orderReference,
  paymentState,
  playersLabel,
  timeBillingLabels,
  label,
  options,
} from '@/utils/labels';
import { documentRule } from '@/utils/validation';
import type { SaleMethod } from '@/services/salesService';
import LockableButton from '../components/LockableButton.vue'
import CashRegisterPanel from '../components/CashRegisterPanel.vue'
import PartialPaymentDialog from '../components/PartialPaymentDialog.vue'
import DateField from '../components/DateField.vue'
import MoneyField from '../components/MoneyField.vue'
import ProductPicker from '../components/ProductPicker.vue'
import CustomerPicker from '../components/CustomerPicker.vue'
import { categoriesService, type MenuCategoryNode, type OrderPriceList } from '@/services/menuService';
import { tablesService } from '@/services/tablesService';
import { reservedTableLabel, taxLineLabel } from '@/utils/labels';
import { effectiveFeatures } from '@/types/auth';
import { addLine, removeLine, linesTotal, guestLabel, linePayload, repriceLines, setLinePrice, pickLinePrice, priceOptionTitle, type PickedLine, type PriceOption } from '@/utils/orderLines';
import { useLiveRefresh } from '@/composables/useLiveRefresh';
import { isCashMethod, methodOptions, methodsFor, paymentMethodLabel, usePaymentMethods } from '@/composables/usePaymentMethods';
import { lineQuantity, money } from '@/utils/money';
import { creditDueDate, formatDay, formatFullDateTime, formatIsoDate, formatRecent, todayIso } from '@/utils/dates';
import {
  bankAccountNotes,
  fillDocumentWindow,
  openDocumentWindow,
  paymentMethodsText,
  printedAtText,
  printedDocument,
  saleDocumentNumber,
  ISSUER_NOTE,
  saleInvoiceHtml,
  taxRegimeText,
  timeLineDetail,
} from '@/utils/printDocuments';
import { startTicketPrint, ticketColumns, type TicketPrint } from '@/utils/ticketPrinter';
import { PAGE_SIZE_OPTIONS, useServerPage } from '@/composables/useServerPage';
import type { PageQuery, PaginatedResponse } from '@/types/api';
import type { OrderGuest, PriceListOverride } from '@/services/ordersService';

// El plano del salón monta esta misma página para una mesa: se gestiona el
// pedido ahí sin duplicar la lógica de cobro, productos y descuentos.
const props = defineProps<{
  tableId?: number | null;
  embedded?: boolean;
  /** Embedded in a work order (Taller): its open account, created for its customer. */
  workOrderId?: number | null;
  workOrderCustomerId?: number | null;
  /** A delivered or cancelled work order takes no new account; an open one is still charged. */
  workOrderClosed?: boolean;
}>();
const emit = defineEmits<{ changed: [] }>();

// Vuetify lo tipa como string[], pero compara contra item-value (el id numérico).
const expanded = ref<any[]>([]);
const saving = ref(false);
// Por defecto: TODO lo pendiente de cobro, de cualquier día. Un pedido de
// ayer sin cobrar es plata que se pierde si solo se ve lo de hoy.
const filterPago = ref<'pending' | 'paid' | 'all'>('pending');
// Rango por fecha de creación (AAAA-MM-DD, hora local del negocio).
const dateFrom = ref('');
const dateTo = ref('');
const hasDateRange = computed(() => !!dateFrom.value || !!dateTo.value);
const showsToday = computed(() => dateFrom.value === todayIso() && dateTo.value === todayIso());
// Los pedidos del día son todos los de hoy, también los cobrados: sobre
// "Pendientes" la lista se vacía en cuanto se cobran las mesas.
const setToday = () => {
  filterPago.value = 'all';
  dateFrom.value = todayIso();
  dateTo.value = todayIso();
};
const clearDates = () => {
  dateFrom.value = '';
  dateTo.value = '';
};


/** Pedido abierto: se puede cobrar, descontar o cancelar. */
const isOpen = (order: Order) =>
  order.payment_status !== 'paid' && order.status !== 'cancelled';

/** La mesa separó la cuenta por personas. */
const hasGuests = (order: Order | null | undefined) => (order?.guests?.length ?? 0) > 0;

/** Por persona as it is charged: with the time billed by person, every player and their share. */
const billsOf = (order: Order | null | undefined) => order?.guest_bills ?? order?.guests ?? [];

/** Something to charge person by person: a split bill, or players who each pay the time. */
const hasBills = (order: Order | null | undefined) => billsOf(order).length > 0;

/** Segundo emisor: who else sells on this order ("" when it is all the company's). */
const otherSellers = (order: Order | null | undefined): string =>
  [...new Set((order?.items ?? []).map(item => item.issuer).filter(Boolean))].join(' y ');

const issuerDocuments = (order: Order): string =>
  (order.payments ?? []).map(payment => payment.issuer_document).filter(Boolean).join(', ');

/** Cuántas personas numeradas tiene el pedido (los jugadores cuentan). */
const guestsOf = (order: Order | null | undefined) =>
  billsOf(order).reduce((max, g) => Math.max(max, g.number ?? 0), 0);

const startOfToday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
};

/** Pendiente de cobro y creado antes de hoy: lo que no puede pasar desapercibido. */
const isOverdue = (order: Order) =>
  isOpen(order) && new Date(order.created_at).getTime() < startOfToday();

// Pendientes de otros días: solo el conteo, con una consulta aparte para que
// la alerta no dependa de la página ni del filtro que se esté viendo.
const overdueCount = ref(0);
const showsAllPending = computed(() => filterPago.value === 'pending' && !hasDateRange.value);

const verTodosLosPendientes = () => {
  filterPago.value = 'pending';
  clearDates();
};

const rowProps = ({ item }: { item: Order }) => ({
  class: isOverdue(item) ? 'bg-warning-container' : '',
});

const selectedOrder = ref<Order | null>(null);
const selectedItem = ref<OrderItem | null>(null);

const discountDialog = ref(false);
const discountType = ref<'percentage' | 'amount'>('percentage');
const discountValue = ref(0);
const discountReason = ref('');

const pagoDialog = ref(false);
const editItemDialog = ref(false);
const editItemData = ref({ quantity: 1 as number | null, unit_price: 0 as number | null, discount: 0, guest_number: null as number | null, price_list: 0 });
// The line's list prices come from the waiters' menu (the same for every customer); 0 is the base price.
const editItemPriceOptions = computed<PriceOption[]>(() => {
  const menuItemId = selectedItem.value?.menu_item_id;
  return menuItemId ? allMenuItems(menu.value).find(item => item.id === menuItemId)?.price_options ?? [] : [];
});
const editItemOptions = computed(() => editItemPriceOptions.value.map(option => ({ title: priceOptionTitle(option, money), value: option.price_list_id ?? 0 })));
const onEditItemPick = (value: number) => {
  const option = editItemPriceOptions.value.find(candidate => (candidate.price_list_id ?? 0) === value);
  if (option) editItemData.value.unit_price = option.price;
};

// Compartido + las personas que ya hay + una más, por si llega alguien.
const guestOptions = computed(() => {
  const count = guestsOf(selectedOrder.value) + 1;
  return [
    { title: 'Compartido', value: null },
    ...Array.from({ length: count }, (_, i) => ({ title: guestLabel(i + 1, selectedOrder.value?.guest_names), value: i + 1 })),
  ];
});

// Nuevo pedido y "seguir pidiendo" sobre un pedido abierto.
const nuevoPedidoDialog = ref(false);
const agregarItemsDialog = ref(false);
const menu = ref<MenuCategoryNode[]>([]);
/** The price list the menu above is priced at (the order's, else its customer's), or null. */
const menuPriceList = ref<string | null>(null);
/** The customer's own list and the lists the seller may choose for the order (7.13). */
const menuCustomerPriceList = ref<string | null>(null);
const menuPriceLists = ref<OrderPriceList[]>([]);
const loadingMenu = ref(false);
const mesasDisponibles = ref<any[]>([]);
const itemsParaAgregar = ref<PickedLine[]>([]);
const nuevoPedido = ref({
  dining_table_id: null as number | null,
  /** null: Consumidor final. */
  customer_id: null as number | null,
  notes: '',
  items: [] as PickedLine[],
  guest_names: {} as Record<number, string>,
  time_billing: 'table' as TimeBilling,
  time_players: null as number | null,
  /** The list chosen for the whole order; null: the customer's. */
  price_list_override: null as PriceListOverride,
});

/** A count of players the API takes: a whole number from 1 to 50. */
const validPlayers = (players: number | null | undefined): players is number =>
  Number.isInteger(players) && (players as number) >= 1 && (players as number) <= 50;

// A table that bills by time opens with its clock alone; its products come later.
const newOrderTable = computed(() => mesasDisponibles.value.find(t => t.id === nuevoPedido.value.dining_table_id) ?? null);
const opensByTime = computed(() => newOrderTable.value?.table_type === 'billiard');
const newOrderTimeHint = computed(() => {
  const rate = money(newOrderTable.value?.hourly_rate);
  if (nuevoPedido.value.time_billing === 'table') return `La mesa paga ${rate} por hora, sin importar cuántos jueguen.`;
  const players = nuevoPedido.value.time_players;
  return validPlayers(players)
    ? `Cada jugador paga ${rate} por hora: con ${playersLabel(players)} la mesa suma ${money(Number(newOrderTable.value?.hourly_rate ?? 0) * players)} por hora.`
    : `Cada jugador paga ${rate} por hora. Escribe cuántos juegan.`;
});
const canCreateOrder = computed(() => {
  if (opensByTime.value && nuevoPedido.value.time_billing === 'person' && !validPlayers(nuevoPedido.value.time_players)) return false;
  return nuevoPedido.value.items.length > 0 || opensByTime.value;
});
// Nombres de las personas al agregar productos a un pedido ya abierto.
const agregarGuestNames = ref<Record<number, string>>({});

const snackbar = ref(false);
const snackbarText = ref('');
const snackbarColor = ref('success');
interface MessageAction { text: string; run: () => void }
const snackbarActions = ref<MessageAction[]>([]);
const newOrderAlert = ref(false);
const newOrderCount = ref(0);

// Tables, customers or both (Configuración): what this page offers to take an order on.
const orderMode = computed(() => authStore.orderMode);
// The floor plan opens it on a table, whatever the mode.
const newOrderTakesTables = computed(() => !props.workOrderId && (!!props.tableId || orderMode.value !== 'customers'));
// Nuevo pedido's first row shares the width among the fields it shows.
const newOrderFieldCols = computed(() => 12 / ((segments.value.length ? 1 : 0) + 1 + (newOrderTakesTables.value ? 1 : 0)));
const searchCopy = computed(() => ({
  tables: { label: 'Buscar mesa o pedido', placeholder: 'Mesa 3, Terraza o #120' },
  customers: { label: 'Buscar cliente o pedido', placeholder: 'Ana o #120' },
  both: { label: 'Buscar mesa, cliente o pedido', placeholder: 'Terraza, Ana o #120' },
})[orderMode.value]);

const headers = computed(() => [
  { title: { tables: 'Mesa', customers: 'Cliente', both: 'Mesa o cliente' }[orderMode.value], key: 'dining_table', sortable: false },
  // Quién atiende la mesa es lo operativo; el cliente casi nunca se llena.
  { title: 'Mesero', key: 'waiter', sortable: false },
  { title: 'Estado', key: 'status' },
  { title: 'Pago', key: 'payment_status' },
  { title: 'Total', key: 'total' },
  // La fecha va compacta para dejarle sitio al botón de cobrar.
  { title: 'Fecha', key: 'created_at', width: 130 },
  { title: '', key: 'actions', sortable: false, align: 'end' as const, width: 200 },
]);

const showMessage = (text: string, color = 'success', actions: MessageAction[] = []) => {
  snackbarText.value = text;
  snackbarColor.value = color;
  snackbarActions.value = actions;
  snackbar.value = true;
};

const runSnackbarAction = (action: MessageAction) => {
  snackbar.value = false;
  action.run();
};

// --- Billar: reloj en vivo para los tiempos en curso ---
const authStore = useAuthStore();
// Revertir un cobro es una acción sensible: solo el admin.
const isAdmin = computed(() => authStore.isAdmin);

// Crear pedidos y agregar productos depende del permiso de pedidos; el
// backend vuelve a comprobarlo (esconder un botón no bloquea nada).
const canManageOrders = computed(() =>
  effectiveFeatures(authStore.user).includes('orders'),
);

// Charging (the whole bill, by person, a partial payment, a tip) takes
// "Cobrar pedidos". A session stored before the field leaves it to the API.
const canCharge = computed(() => authStore.user?.can_charge_orders ?? true);

// Typing another price on a line takes "Cambiar precio en pedidos" (an admin
// always has it); the API refuses it without the permission anyway.
const canChangePrices = computed(() => authStore.user?.can_change_order_prices ?? isAdmin.value);

// Customer segments for the order's customer picker (a seller's zone). The
// last one chosen is kept in this browser for this user: a seller who works
// one zone picks it once.
const segments = ref<CustomerSegment[]>([]);
const segmentOptions = computed(() => [
  { title: 'Todos los clientes', value: null },
  ...segments.value.map(segment => ({ title: `${segment.name} (${segment.customers_count})`, value: segment.id })),
]);
const segmentKey = () => `servify:order-segment:${authStore.user?.id ?? 0}`;
const readSegment = (): number | null => {
  try {
    const saved = Number(localStorage.getItem(segmentKey()));
    return Number.isInteger(saved) && saved > 0 ? saved : null;
  } catch {
    return null; // Storage blocked: every order starts on all customers.
  }
};
const orderSegmentId = ref<number | null>(null);
watch(orderSegmentId, id => {
  try {
    if (id) localStorage.setItem(segmentKey(), String(id));
    else localStorage.removeItem(segmentKey());
  } catch {
    // Only a convenience: this dialog still filters.
  }
});
let segmentsLoaded: Promise<void> = Promise.resolve();
const loadSegments = async () => {
  try {
    segments.value = await billingService.getSegments();
    const saved = readSegment();
    orderSegmentId.value = segments.value.some(segment => segment.id === saved) ? saved : null;
  } catch {
    // Optional: without the list the picker shows every customer.
    segments.value = [];
  }
};

// Pendiente → En preparación → Listo → Entregado takes "Cambiar estado de
// pedidos", which the API checks too; same fallback as charging.
const canChangeStatus = computed(() => authStore.user?.can_change_order_status ?? true);

const changeStatus = async (order: Order, status: OrderFlowStatus) => {
  if (order.status === status) return;
  try {
    await ordersService.changeStatus(order.id, status);
    showMessage(`${orderLabel(order)} pasó a ${getStatusText(status)}`);
    loadOrders();
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible cambiar el estado del pedido. Inténtalo de nuevo.'), 'error');
  }
};

const nowTick = ref(Date.now());
const tickInterval = setInterval(() => { nowTick.value = Date.now(); }, 15_000);
onUnmounted(() => clearInterval(tickInterval));

const formatMinutes = (minutes: number): string => {
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
};

/**
 * Con tiempo acordado muestra lo que falta (o de cuánto se pasaron);
 * sin acuerdo, el tiempo transcurrido.
 */
const elapsedLabel = (time: { started_at: string; planned_minutes?: number | null }): string => {
  const elapsed = Math.max(0, Math.floor((nowTick.value - new Date(time.started_at).getTime()) / 60000));

  if (!time.planned_minutes) return formatMinutes(elapsed);

  const remaining = time.planned_minutes - elapsed;
  return remaining >= 0
    ? `faltan ${formatMinutes(remaining)}`
    : `+${formatMinutes(Math.abs(remaining))} de más`;
};

/** Se pasaron del tiempo que acordaron. */
const isOvertime = (time: { started_at: string; planned_minutes?: number | null }): boolean => {
  if (!time.planned_minutes) return false;
  const elapsed = (nowTick.value - new Date(time.started_at).getTime()) / 60000;
  return elapsed > time.planned_minutes;
};

// Estimación en vivo con la misma regla del backend: fracción hacia arriba, mínimo una.
const liveShareAmount = (time: OrderTime): number => {
  if (!time.running) return Number(time.share_amount ?? time.amount);
  const elapsed = (nowTick.value - new Date(time.started_at).getTime()) / 60000;
  const increment = Math.max(1, time.increment_minutes || 15);
  const billed = Math.max(increment, Math.ceil(elapsed / increment) * increment);
  return Math.round((time.rate * billed) / 60 * 100) / 100;
};

/** By person: what was already charged plus one share for each player who has not paid. */
const liveTimeAmount = (time: OrderTime): number =>
  time.billing === 'person' && time.players
    ? Number(time.charged_amount) + Math.max(0, time.players - Number(time.shares_paid)) * liveShareAmount(time)
    : liveShareAmount(time);

/** The time a running clock has not billed yet: "Cobrar" stops it and charges it too. */
const unbilledTime = (order: Order): number =>
  order.time?.running ? Math.max(0, liveTimeAmount(order.time) - Number(order.time.amount)) : 0;

/** "Por persona · 5 personas · $1.000/h" or "Por mesa · $12.000/h". */
const timeBillingText = (time: OrderTime): string =>
  [label(timeBillingLabels, time.billing), time.players ? playersLabel(time.players) : null, `${money(time.rate)}/h`]
    .filter(Boolean)
    .join(' · ');

// --- Cobro del tiempo: por mesa o por persona, y cuántos juegan ---
const timeBillingDialog = ref(false);
const timeBillingOrder = ref<Order | null>(null);
const timeBillingForm = ref({ billing: 'table' as TimeBilling, players: null as number | null });

const openTimeBillingDialog = (order: Order) => {
  timeBillingOrder.value = order;
  timeBillingForm.value = { billing: order.time?.billing ?? 'table', players: order.time?.players ?? null };
  timeBillingDialog.value = true;
};

const saveTimeBilling = async () => {
  if (!timeBillingOrder.value) return;
  const { billing, players } = timeBillingForm.value;
  saving.value = true;
  try {
    await ordersService.update(timeBillingOrder.value.id, {
      time_billing: billing,
      ...(billing === 'person' ? { time_players: players } : {}),
    });
    showMessage(billing === 'person' ? `El tiempo se cobra a ${playersLabel(players ?? 0)}` : 'El tiempo se cobra por mesa');
    timeBillingDialog.value = false;
    await loadOrders();
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible cambiar el cobro del tiempo. Inténtalo de nuevo.'), 'error');
  } finally {
    saving.value = false;
  }
};

// Every charge of an order (the bill, by person, a tip) is a sale: the
// methods the company allows for sales, asked once for the page and its dialogs.
const { loadError: methodsError, ready: methodsReady } = usePaymentMethods({ fresh: true });
const saleMethods = computed(() => methodOptions('sale'));
const firstSaleMethod = (): OrderPaymentMethod => methodsFor('sale')[0]?.key ?? '';
const noSaleMethods = computed(() =>
  methodsError.value || 'No tienes formas de pago activas para cobrar ventas. Actívalas en Configuración › Formas de pago.',
);

// --- Revertir un cobro (solo admin) ---
// --- Propina posterior al cobro (endpoint /orders/{id}/tip) ---
const tipDialog = ref(false);
const tippingOrder = ref<Order | null>(null);
const tipAmount = ref<number>(0);
const tipMethod = ref<OrderPaymentMethod>('');

const openTipDialog = async (order: Order) => {
  tippingOrder.value = order;
  tipAmount.value = 0;
  await methodsReady();
  tipMethod.value = firstSaleMethod();
  tipDialog.value = true;
};

const saveTip = async () => {
  if (!tippingOrder.value || !(tipAmount.value > 0)) return;

  saving.value = true;
  try {
    await ordersService.addTip(tippingOrder.value.id, {
      tip: tipAmount.value,
      payment_method: tipMethod.value,
    });
    showMessage('Propina registrada');
    tipDialog.value = false;
    await loadOrders();
  } catch (error: any) {
    showMessage(errorMessage(error, 'No se pudo registrar la propina'), 'error');
  } finally {
    saving.value = false;
  }
};

const revertDialog = ref(false);
const revertReason = ref('');
const revertingOrder = ref<Order | null>(null);

const openRevertDialog = (order: Order) => {
  revertingOrder.value = order;
  revertReason.value = '';
  revertDialog.value = true;
};

const revertPayment = async () => {
  if (!revertingOrder.value || !revertReason.value.trim()) return;

  saving.value = true;
  try {
    await ordersService.revertPayment(revertingOrder.value.id, revertReason.value.trim());
    showMessage('Cobro revertido: el pedido quedó pendiente de pago');
    revertDialog.value = false;
    await loadOrders();
  } catch (error: any) {
    showMessage(errorMessage(error, 'No se pudo revertir el cobro'), 'error');
  } finally {
    saving.value = false;
  }
};

const stopTime = async (order: Order) => {
  try {
    await ordersService.stopTime(order.id);
    showMessage('Tiempo detenido y agregado a la cuenta');
    await loadOrders();
  } catch (error: any) {
    showMessage(errorMessage(error, 'No fue posible detener el tiempo. Inténtalo de nuevo.'), 'error');
  }
};

// La lista pagina en el servidor: el refresco en vivo trae solo la página
// visible. Desde el plano del salón van completos los pedidos abiertos de la mesa.
const fetchOrders = async (query: PageQuery): Promise<PaginatedResponse<Order>> => {
  if (props.embedded) {
    const data = await ordersService.getAll({
      ...(props.tableId ? { dining_table_id: props.tableId } : {}),
      ...(props.workOrderId ? { work_order_id: props.workOrderId } : {}),
      open: true,
    });
    return { data, meta: { current_page: 1, per_page: data.length, total: data.length, last_page: 1 } };
  }

  return ordersService.getPage({
    ...query,
    ...(dateFrom.value ? { from: dateFrom.value } : {}),
    ...(dateTo.value ? { to: dateTo.value } : {}),
    // Un pedido cancelado no está "por cobrar" aunque su pago siga en pendiente.
    ...(filterPago.value === 'pending' ? { open: true } : {}),
    ...(filterPago.value === 'paid' ? { payment_status: 'paid' } : {}),
  });
};

const {
  items: orders,
  total: ordersTotal,
  page,
  perPage,
  sortBy,
  search,
  loading,
  load,
} = useServerPage<Order>(fetchOrders, {
  filters: [dateFrom, dateTo, filterPago],
  onError: error =>
    showMessage(errorMessage(error, 'No fue posible cargar los pedidos. Inténtalo de nuevo.'), 'error'),
});

const localYesterday = () => {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return date.toLocaleDateString('en-CA');
};

const loadOverdueCount = async () => {
  try {
    const result = await ordersService.getPage({ page: 1, per_page: 1, open: true, to: localYesterday() });
    overdueCount.value = result.meta.total;
  } catch {
    // Sin conexión la lista ya muestra el error; el aviso se actualiza en el siguiente refresco.
  }
};

const loadOrders = async (silent = false) => {
  await Promise.all([load({ silent }), props.embedded ? null : loadOverdueCount()]);

  if (props.embedded) {
    // Con una sola mesa, el detalle del pedido va abierto de entrada.
    expanded.value = orders.value.filter(isOpen).map(order => order.id);
    if (!silent) emit('changed');
  }
};

const getStatusColor = (status: string) => orderStatusColors[status] || 'secondary';

const getStatusText = (status: string) => label(orderStatusLabels, status) || status;

const getPagoColor = (estado: string) => paymentStatusColors[estado] || 'secondary';

const getPagoText = (estado: string) => label(paymentStatusLabels, estado) || estado;

// Hoy solo la hora; otro día, día y mes también.

// --- Cobro: método, cliente y propina (voluntaria) ---
const payDialog = ref(false);
const printing = ref(false);
const payMethod = ref<SaleMethod>('');
// Other methods of the same charge (7.3); the one of `payMethod` takes what they leave.
const extraLines = ref<{ method: SaleMethod; amount: number }[]>([]);
// Only to tell the change: never sent.
const cashReceived = ref<number | null>(null);
const payTip = ref(0);
const payCustomerId = ref<number | null>(null);
const customers = ref<Customer[]>([]);

// "A crédito" closes the whole order and leaves it owed in Cartera, so it
// takes the Cartera permission too (the API refuses it without one). It is
// not one of the company's methods: no money comes in.
const canSellOnCredit = computed(() =>
  canCharge.value && effectiveFeatures(authStore.user).some(f => f === 'customers' || f === 'recurring_billing'),
);
// With other methods added, "A crédito" leaves the list (it never mixes) and so does each method already used.
const chargeMethodOptions = computed(() =>
  payMode.value === 'together' && canSellOnCredit.value && !extraLines.value.length && !otherSellers(selectedOrder.value)
    ? [...saleMethods.value, { value: 'credit', title: paymentMethodLabel('credit') }]
    : saleMethods.value.filter(method => payMode.value !== 'together' || !extraLines.value.some(line => line.method === method.value)),
);
const onCredit = computed(() => payMode.value === 'together' && payMethod.value === 'credit');
const payDueDate = ref('');
const creditCustomer = computed(() => customers.value.find(c => c.id === payCustomerId.value) ?? null);
// The order's own customer reads by its name even when the full list is not readable (no customers permission).
const payKnownCustomers = computed(() => [
  ...customers.value,
  ...(selectedOrder.value?.customer_id ? [{ id: selectedOrder.value.customer_id, name: selectedOrder.value.customer_name }] : []),
]);
const dueDateHint = computed(() =>
  creditCustomer.value?.billing_day
    ? `Su día de corte es el ${creditCustomer.value.billing_day}: vence el ${formatDay(payDueDate.value)}`
    : 'Sin día de corte: vence en 30 días',
);

// A customer created right there, while charging on credit.
const emptyNewCustomer = () => ({ document_type: 'CC', document_number: '', name: '', phone: '' });
const newCustomer = ref(emptyNewCustomer());
const newCustomerOpen = ref(false);
const newCustomerFormRef = ref<any>(null);
const newCustomerError = ref('');
const creatingCustomer = ref(false);
const filled = (message: string) => (value: string | null) => !!value?.trim() || message;

const openNewCustomer = () => {
  newCustomer.value = emptyNewCustomer();
  newCustomerError.value = '';
  newCustomerOpen.value = true;
};

const createCreditCustomer = async () => {
  const { valid } = await newCustomerFormRef.value.validate();
  if (!valid) return;
  creatingCustomer.value = true;
  newCustomerError.value = '';
  try {
    const created = await billingService.createCustomer({
      ...newCustomer.value,
      name: newCustomer.value.name.trim(),
      phone: newCustomer.value.phone.trim() || undefined,
    });
    customers.value = [...customers.value, created];
    payCustomerId.value = created.id;
    newCustomerOpen.value = false;
  } catch (error) {
    newCustomerError.value = errorMessage(error, 'No fue posible crear el cliente. Inténtalo de nuevo.');
  } finally {
    creatingCustomer.value = false;
  }
};

/**
 * Preferencias de caja, guardadas en este navegador: si el negocio sugiere
 * propina y cuánto. Un local chico que no maneja propina la apaga una vez y
 * no vuelve a verla. Imprimir no es una preferencia: cobrar nunca imprime.
 */
const CASHIER_PREFS_KEY = 'pos.cashier_prefs';
const loadCashierPrefs = (): { tipEnabled: boolean; tipPercent: number } => {
  const defaults = { tipEnabled: false, tipPercent: 10 };
  try {
    const raw = localStorage.getItem(CASHIER_PREFS_KEY);
    return raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
  } catch {
    return defaults;
  }
};
const cashierPrefs = loadCashierPrefs();
const tipEnabled = ref(cashierPrefs.tipEnabled);
const tipPercent = ref(cashierPrefs.tipPercent);

watch([tipEnabled, tipPercent], ([enabled, percent]) => {
  try {
    localStorage.setItem(
      CASHIER_PREFS_KEY,
      JSON.stringify({ tipEnabled: enabled, tipPercent: percent }),
    );
  } catch {
    // Sin almacenamiento (modo privado): las preferencias duran la sesión.
  }
});

/** Propina del pedido que todavía nadie ha pagado (venía en el pedido). */
const unpaidTip = (order: Order) => Math.max(0, Number(order.tip || 0) - Number(order.tip_paid || 0));

/**
 * Lo que aún se debe sin propina. Descuenta los abonos (personas que ya
 * pagaron lo suyo, con su propina) para que "todos juntos" cobre solo a
 * los que faltan.
 */
const consumptionOf = (order: Order) =>
  Math.max(0, Number(order.pending_balance ?? order.total) - unpaidTip(order)) + unbilledTime(order);

const payBase = computed(() => (selectedOrder.value ? consumptionOf(selectedOrder.value) : 0));

// Cuentas separadas: la propina de cada persona es SOLO lo que el cajero
// escribe (0 por defecto). La sugerencia del % es una referencia; nunca se
// cobra sola para no meterle propina a nadie sin que lo pida.
const guestTips = ref<Record<number, number>>({});
const guestTip = (guest: OrderGuest) => guestTips.value[guest.number ?? 0] ?? 0;
/** Referencia: el % sugerido sobre lo que le falta a esa persona (no se cobra). */
const guestSuggestedTip = (guest: OrderGuest) =>
  tipEnabled.value
    ? Math.round((guest.pending_amount * Math.max(0, Number(tipPercent.value) || 0)) / 100)
    : 0;
const setGuestTip = (guest: OrderGuest, value: number | null) => {
  guestTips.value[guest.number ?? 0] = Math.max(0, value ?? 0);
};
/** Atajo: copia la sugerencia al campo editable; el cajero puede ajustarla o borrarla. */
const useGuestSuggested = (guest: OrderGuest) => {
  guestTips.value[guest.number ?? 0] = guestSuggestedTip(guest);
};

/** Se le ofrece propina al cliente: hay sugerencia y vale más de cero. A crédito no lleva propina. */
const tipOffered = computed(() => !onCredit.value && tipEnabled.value && payTip.value > 0);

const splitting = computed(() => payMode.value === 'together' && !onCredit.value && extraLines.value.length > 0);
const unusedSaleMethods = computed(() =>
  saleMethods.value.filter(method => method.value !== payMethod.value && !extraLines.value.some(line => line.method === method.value)),
);
const extraMethodOptions = (index: number) =>
  saleMethods.value.filter(method => method.value !== payMethod.value && !extraLines.value.some((line, i) => i !== index && line.method === method.value));
const addPayLine = () => {
  const next = unusedSaleMethods.value[0];
  if (next) extraLines.value.push({ method: next.value, amount: 0 });
};
/**
 * The first method's part: the balance as the API reads it (a running clock
 * included) plus the tip, which rides on it, minus what the others bring.
 */
const firstLineAmount = computed(() => {
  const order = selectedOrder.value;
  if (!order) return 0;
  const others = extraLines.value.reduce((sum, line) => sum + (line.amount || 0), 0);
  const total = Number(order.pending_balance) + unbilledTime(order) + (tipOffered.value ? payTip.value : 0);
  return Math.round((total - others) * 100) / 100;
});
const splitReady = computed(() => firstLineAmount.value >= 1 && extraLines.value.every(line => !!line.method && line.amount >= 1));

/** What has to come in as cash, to tell the change; without a tip decided yet, with and without it. */
const cashDue = computed((): { label: string; amount: number }[] => {
  if (payMode.value !== 'together' || onCredit.value) return [];
  if (splitting.value) {
    const cash = [{ method: payMethod.value, amount: firstLineAmount.value }, ...extraLines.value]
      .filter(line => isCashMethod(line.method))
      .reduce((sum, line) => sum + (line.amount || 0), 0);
    return cash > 0 ? [{ label: '', amount: cash }] : [];
  }
  if (!isCashMethod(payMethod.value)) return [];
  return tipOffered.value
    ? [{ label: 'sin propina', amount: payBase.value }, { label: 'con propina', amount: payBase.value + payTip.value }]
    : [{ label: '', amount: payBase.value }];
});
const changeLines = computed(() => {
  const received = cashReceived.value ?? 0;
  if (!(received > 0)) return [];
  return cashDue.value.map(due => {
    const left = Math.round(received - due.amount);
    const suffix = due.label ? ` ${due.label}` : '';
    return left >= 0
      ? { text: `Vueltas${suffix}: ${money(left)}`, short: false }
      : { text: `Faltan ${money(-left)} en efectivo${suffix}`, short: true };
  });
});

const suggestedTip = (order: Order) =>
  Math.round((consumptionOf(order) * Math.max(0, Number(tipPercent.value) || 0)) / 100);

// Cambiar el porcentaje o encender la propina recalcula la sugerencia.
watch([tipEnabled, tipPercent], () => {
  if (!selectedOrder.value) return;
  payTip.value = tipEnabled.value ? suggestedTip(selectedOrder.value) : 0;
});

// Cuentas separadas: juntos (un solo cobro) o cada persona lo suyo.
const payMode = ref<'together' | 'split'>('together');

watch(payMode, mode => {
  if (mode === 'split' && payMethod.value === 'credit') payMethod.value = firstSaleMethod();
});
watch(onCredit, credit => {
  if (credit && !payCustomerId.value && selectedOrder.value?.customer_id) payCustomerId.value = selectedOrder.value.customer_id;
});
// The default due date follows the customer chosen; it can be changed after.
watch([onCredit, creditCustomer], ([credit, customer]) => {
  if (credit) payDueDate.value = creditDueDate(customer?.billing_day);
});

const openPayDialog = async (order: Order) => {
  selectedOrder.value = order;
  payMethod.value = firstSaleMethod();
  extraLines.value = [];
  cashReceived.value = null;
  payTip.value = tipEnabled.value ? suggestedTip(order) : 0;
  payCustomerId.value = order.customer_id ?? null;
  payDueDate.value = '';
  newCustomerOpen.value = false;
  payMode.value = hasBills(order) && !order.mixed_sellers ? 'split' : 'together';
  guestTips.value = {};
  payDialog.value = true;
  if (!payMethod.value) {
    await methodsReady();
    payMethod.value = firstSaleMethod();
  }
  // El catálogo de clientes se carga una sola vez, al primer cobro.
  if (customers.value.length === 0) {
    try {
      customers.value = await billingService.getCustomers();
    } catch {
      // Sin permiso de clientes: el selector queda vacío y el cobro sigue.
    }
  }
};

/** Printing is the cashier's choice: the message of a charge offers the ticket, nothing prints by itself. */
const ticketAction = (print: () => void): MessageAction => ({ text: 'Imprimir tirilla', run: print });

/** The sales of an order that have a factura: an abono or a tip added later sold no products. */
const invoicedSales = (order: Order): OrderPayment[] =>
  (order.payments ?? []).filter(p => p.kind === 'sale' && (Number(p.sale_amount) > 0 || (p.items?.length ?? 0) > 0));

/** A segundo emisor's sale has a cuenta de cobro, never a factura. */
const documentAction = (sales: OrderPayment[]): string =>
  sales.length && sales.every(sale => sale.issuer_document) ? 'Generar cuenta de cobro' : 'Generar factura';

/** "Generar factura" of what a charge just sold: the sales that were not on the order before it. */
const invoiceActions = (before: Order, after: Order): MessageAction[] => {
  const known = new Set((before.payments ?? []).map(p => p.id));
  const sales = invoicedSales(after).filter(p => !known.has(p.id));
  return sales.length ? [{ text: documentAction(sales), run: () => printSaleInvoices(after, sales) }] : [];
};

/** The tickets of the other sellers charged with an account: each one is a sale with its own document. */
const separatedActions = (separated: Order[]): MessageAction[] =>
  separated.map(order => ({ text: `Tirilla de ${otherSellers(order)}`, run: () => printReceipt(order) }));

/** Segundo emisor: their products go to an order of their own and this dialog keeps charging the company's. */
const separarCuenta = async () => {
  if (!selectedOrder.value) return;
  saving.value = true;
  try {
    const { order, message } = await ordersService.separateSellers(selectedOrder.value.id);
    await openPayDialog(order);
    showMessage(message, 'success');
    loadOrders();
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible separar la cuenta. Inténtalo de nuevo.'), 'error');
  } finally {
    saving.value = false;
  }
};

/**
 * Registra el pago con o sin propina. El backend asigna aquí el consecutivo
 * de la resolución DIAN (si está configurada); por eso la factura se
 * imprime DESPUÉS y no antes.
 */
const confirmarCobro = async (withTip: boolean) => {
  if (!selectedOrder.value) return;
  const order = selectedOrder.value;
  const credit = onCredit.value;
  const split = splitting.value;
  saving.value = true;
  try {
    const { order: paid, separated, message } = await ordersService.markPaid(order.id, {
      payment_method: payMethod.value,
      ...(split
        ? {
            payments: [
              { payment_method: payMethod.value, amount: firstLineAmount.value },
              ...extraLines.value.map(line => ({ payment_method: line.method, amount: line.amount })),
            ],
          }
        : {}),
      // Sin propina se manda 0: si el pedido traía una, queda en cero.
      tip: split ? (tipOffered.value ? payTip.value : 0) : withTip && !credit ? payTip.value : 0,
      customer_id: payCustomerId.value ?? undefined,
      due_date: credit ? payDueDate.value : undefined,
    });
    showMessage(credit || split ? message : withTip ? 'Pedido cobrado con propina' : 'Pedido cobrado', 'success', [
      ticketAction(() => printReceipt(paid)),
      ...separatedActions(separated),
      ...invoiceActions(order, paid),
    ]);
    payDialog.value = false;
    loadOrders();
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible cobrar el pedido. Inténtalo de nuevo.'), 'error');
  } finally {
    saving.value = false;
  }
};

/**
 * Cobra lo que debe una persona: sus unidades sin pagar, con el cobro por
 * ítems del backend (que prorratea descuentos y cargos), y su parte del
 * tiempo cuando cada jugador lo paga. Cuando paga la última, el pedido queda
 * pagado y sale la factura de toda la mesa.
 */
const cobrarPersona = async (guest: OrderGuest, withTip = false) => {
  const order = selectedOrder.value;
  const method = payMethod.value;
  if (!order || !method || method === 'credit') return;

  const items = order.items
    .filter(i => (i.guest_number ?? null) === (guest.number ?? null) && i.unpaid_quantity > 0)
    .map(i => ({ order_item_id: i.id, quantity: i.unpaid_quantity }));
  if (items.length === 0 && !(Number(guest.time_amount) > 0)) return;

  // Solo se cobra propina si el cajero la escribió y confirmó "con propina".
  const tip = withTip && tipEnabled.value ? guestTip(guest) : 0;
  saving.value = true;
  try {
    const { order: updated } = await ordersService.recordPartialPayment(order.id, {
      ...(items.length ? { items } : {}),
      // 0 is "Compartido": its products never close the time other players still owe.
      guest_number: guest.number ?? 0,
      payment_method: method,
      tip: tip > 0 ? tip : undefined,
    });
    selectedOrder.value = updated;
    loadOrders();

    if (updated.payment_status === 'paid') {
      showMessage('Cuenta saldada: todas las personas pagaron', 'success', [
        ticketAction(() => printReceipt(updated)),
        ...invoiceActions(order, updated),
      ]);
      payDialog.value = false;
    } else {
      showMessage(`${guest.label} pagó ${money(guest.pending_amount + tip)}`, 'success', [
        ticketAction(() => printGuestReceipt(updated, guest)),
        ...invoiceActions(order, updated),
      ]);
    }
  } catch (error) {
    showMessage(errorMessage(error, 'No se pudo cobrar a esta persona'), 'error');
  } finally {
    saving.value = false;
  }
};

// --- Impresión: cuenta (antes de cobrar) y factura (después) ---

// Columns of this device's printer, read at the start of every ticket.
let TICKET_WIDTH = ticketColumns();

const center = (text: string): string => {
  if (!text || text.length >= TICKET_WIDTH) return text;
  return ' '.repeat(Math.floor((TICKET_WIDTH - text.length) / 2)) + text;
};

/** A text longer than the ticket breaks at its spaces (a bank account), so nothing runs off the paper. */
const wrapped = (text: string): string[] =>
  text.split(' ').reduce<string[]>((lines, word) => {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= TICKET_WIDTH) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
    return lines;
  }, []);

/** `ETIQUETA                 $1.000` en el ancho de la tirilla. */
const amountLine = (labelText: string, value: number, sign = ''): string => {
  const left = labelText.padEnd(20);
  return left + (sign + money(value)).padStart(TICKET_WIDTH - left.length);
};

interface TicketOptions {
  /** Cuenta previa al cobro: sin número de factura ni resolución. */
  preBill?: boolean;
  /** Cuenta de una persona que acaba de pagar (comprobante, no factura). */
  paidNow?: boolean;
  /** Propina sugerida al cliente (solo en la cuenta; 0 = no se ofrece). */
  suggestedTip?: number;
  tipPercent?: number;
  /** Abonos previos del pedido (la cuenta muestra lo que falta). */
  amountPaid?: number;
}

/**
 * Tirilla POS (no la e-factura DIAN). Con resolución configurada, el
 * backend le asigna al pedido el consecutivo al cobrarlo y la tirilla sale
 * como FACTURA DE VENTA con los datos de la resolución. Sin número (sin
 * resolución, o cuenta previa) sale como comprobante o cuenta, sin
 * mencionar la resolución: un documento sin consecutivo no es factura.
 */
const buildTicket = (r: OrderReceipt, opts: TicketOptions = {}): string => {
  TICKET_WIDTH = ticketColumns();
  const nameWidth = TICKET_WIDTH - 14;
  const line = '-'.repeat(TICKET_WIDTH);
  const isInvoice = !opts.preBill && !!r.invoice_number;

  // Lo pesado no cabe en la columna de cantidad: va debajo, con su precio por unidad.
  const rows = r.items.flatMap(i => i.unit
    ? [
        `${''.padEnd(4)}${i.name.slice(0, nameWidth - 2).padEnd(nameWidth)}${money(i.total).padStart(10)}`,
        `${''.padEnd(4)}${lineQuantity(i.quantity, i.unit)} x ${money(i.unit_price)}`,
      ]
    : [`${String(i.quantity).padEnd(4)}${i.name.slice(0, nameWidth - 2).padEnd(nameWidth)}${money(i.total).padStart(10)}`]);
  if (r.time_amount && r.time_amount > 0) {
    rows.push(`${'1'.padEnd(4)}${'Tiempo de mesa'.padEnd(nameWidth)}${money(r.time_amount).padStart(10)}`);
    const detail = timeLineDetail(r.time_detail);
    if (detail) rows.push(`${''.padEnd(4)}${detail}`);
  }

  const totalWithoutTip = Number(r.total) - Number(r.tip || 0);
  const amountPaid = Number(opts.amountPaid || 0);
  const suggestedTip = Math.max(0, Number(opts.suggestedTip || 0));
  const methods = r.payment_methods.length ? paymentMethodsText(r.payment_methods, r.payment_methods_detail, r.payment_lines) : '';
  // Where the method was printed, the bank account it shows is an observation, as on the letter documents.
  const notes = methods && (!opts.preBill || opts.paidNow) ? bankAccountNotes(r.payment_methods_detail).flatMap(wrapped) : [];

  const header = opts.preBill
    ? [
        center(opts.paidNow ? 'COMPROBANTE DE PAGO' : 'CUENTA DE COBRO'),
        r.guest ? center(r.guest.label.toUpperCase()) : '',
        center('(No es factura de venta)'),
      ]
    : isInvoice
      ? [
          r.resolution
            ? `Resol. DIAN ${r.resolution.number}${r.resolution.date ? ' de ' + formatIsoDate(r.resolution.date) : ''}`
            : '',
          r.resolution?.range_from
            ? `Autoriza de ${r.resolution.prefix ?? ''}${r.resolution.range_from} a ${r.resolution.prefix ?? ''}${r.resolution.range_to}`
            : '',
          r.resolution?.valid_until
            ? `Vigencia${r.resolution.valid_from ? ' ' + formatIsoDate(r.resolution.valid_from) : ''} hasta ${formatIsoDate(r.resolution.valid_until)}`
            : '',
          `FACTURA DE VENTA No. ${r.invoice_number}`,
        ]
      : r.issuer_document
        ? [center(`CUENTA DE COBRO No. ${r.issuer_document}`), ...wrapped(ISSUER_NOTE).map(center)]
        : [
          center('COMPROBANTE DE VENTA'),
        ];

  const totals = opts.preBill
    ? [
        amountLine(suggestedTip > 0 ? 'TOTAL SIN PROPINA' : 'TOTAL', totalWithoutTip),
        amountPaid > 0 ? amountLine('ABONADO', amountPaid, '-') : '',
        amountPaid > 0 ? amountLine('POR PAGAR', totalWithoutTip - amountPaid) : '',
        ...(suggestedTip > 0 && !opts.paidNow
          ? [
              line,
              amountLine(`PROPINA SUGERIDA${opts.tipPercent ? ' ' + opts.tipPercent + '%' : ''}`, suggestedTip),
              amountLine('TOTAL CON PROPINA', totalWithoutTip - amountPaid + suggestedTip),
              line,
              center('La propina es voluntaria.'),
              center('Puede pagar con o sin ella.'),
            ]
          : []),
        ...(opts.paidNow ? [line, center('PAGADO'), ...wrapped(methods).map(center)] : []),
      ]
    : [
        // Con propina, la factura desglosa los dos totales: lo consumido y
        // lo pagado con la propina voluntaria encima.
        r.tip > 0 ? amountLine('TOTAL SIN PROPINA', totalWithoutTip) : '',
        r.tip > 0 ? amountLine('PROPINA VOLUNTARIA', r.tip) : '',
        amountLine(r.tip > 0 ? 'TOTAL PAGADO' : 'TOTAL', r.total),
        ...(methods ? wrapped(`FORMA DE PAGO: ${methods}`) : []),
      ];

  return [
    center(r.business.name || ''),
    center(r.business.legal_name || ''),
    r.business.nit ? center(`NIT ${printedDocument('NIT', r.business.nit)}`) : '',
    center(taxRegimeText(r.business)),
    center([r.business.address, r.business.city].filter(Boolean).join(' - ')),
    r.business.phone ? center(`Tel. ${r.business.phone}`) : '',
    line,
    ...header,
    line,
    `CLIENTE : ${customerLabel(r.customer.name)}`,
    r.customer.document ? `${(r.customer.document_type || 'CC/NIT').padEnd(8)}: ${printedDocument(r.customer.document_type, r.customer.document)}` : '',
    // Before its first charge an order has no number: the table, customer and date name it.
    r.number ? `PEDIDO  : #${r.number}` : '',
    `FECHA   : ${formatFullDateTime((!opts.preBill && r.paid_at) || r.created_at)}`,
    r.dining_table ? `MESA    : ${r.dining_table}` : '',
    r.waiter ? `ATENDIÓ: ${r.waiter}` : '',
    line,
    'CANT ARTICULO'.padEnd(TICKET_WIDTH - 5) + 'VALOR',
    line,
    ...rows,
    line,
    amountLine('SUBTOTAL', r.subtotal_before_tax),
    r.discount_before_tax > 0 ? amountLine('DESCUENTO', r.discount_before_tax, '-') : '',
    // Each tax the total includes, with its rate ("IVA 19%", "IBUA $68 c/u").
    ...(r.taxes?.length
      ? r.taxes.map(tax => amountLine(taxLineLabel(tax).toUpperCase().slice(0, 22), tax.printed_amount ?? tax.amount))
      : [r.included_vat > 0 ? amountLine('IMPUESTO', r.included_vat) : '']),
    r.delivery_fee > 0 ? amountLine('DOMICILIO', r.delivery_fee) : '',
    ...totals,
    // A bill still to be separated says who sells the rest of it.
    ...(r.other_sellers?.length
      ? [line, ...r.other_sellers.flatMap(seller => wrapped(`De esta cuenta, ${money(seller.total)} los vende ${seller.name} con su propio documento.`))]
      : []),
    ...(notes.length ? [line, 'OBSERVACIONES:', ...notes] : []),
    line,
    center(opts.preBill ? '** GRACIAS POR SU VISITA **' : '** GRACIAS POR SU COMPRA **'),
    center(printedAtText()),
  ].filter(Boolean).join('\n');
};

/**
 * Empieza a imprimir en el mismo clic (los navegadores bloquean la ventana que
 * se abre después de esperar al servidor); se llena cuando llega la tirilla.
 * Cómo se imprime lo elige cada equipo en "Impresora de este equipo".
 */
const openPrintWindow = (): TicketPrint | null =>
  startTicketPrint({
    onBlocked: () => showMessage('El navegador bloqueó la ventana de impresión: permite las ventanas emergentes para este sitio', 'error'),
    onNeedsTap: send => showMessage('La tirilla está lista', 'success', [{ text: 'Enviar a la impresora', run: send }]),
  });

const fillPrintWindow = (job: TicketPrint, title: string, text: string, logoUrl?: string | null) =>
  job.fill({ title, text, logoUrl });

/** Factura (o comprobante) de un pedido ya cobrado. */
const printReceipt = async (order: Order) => {
  const win = openPrintWindow();
  if (!win) return;
  try {
    const r = await ordersService.receipt(order.id);
    fillPrintWindow(win, r.invoice_number || r.issuer_document || orderLabel({ ...order, number: r.number }), buildTicket(r), r.business.logo_url);
  } catch (error) {
    win.cancel();
    showMessage(errorMessage(error, 'No fue posible generar la factura. Inténtalo de nuevo.'), 'error');
  }
};

/** Comprobante de lo que acaba de pagar una persona (cuentas separadas): no es la factura. */
const printGuestReceipt = async (order: Order, guest: OrderGuest) => {
  const win = openPrintWindow();
  if (!win) return;
  try {
    const r = await ordersService.receipt(order.id, guest.number);
    fillPrintWindow(win, `${guest.label} - ${orderLabel(order)}`, buildTicket(r, { preBill: true, paidNow: true }), r.business.logo_url);
  } catch (error) {
    win.cancel();
    showMessage(errorMessage(error, 'No fue posible generar el comprobante. Inténtalo de nuevo.'), 'error');
  }
};

/**
 * Pago parcial: cuando cierra la cuenta, el mensaje ofrece la tirilla como el
 * cobro completo; una venta por productos ofrece su factura, un abono nada.
 */
const onPartialPaid = (message: string, order: Order, separated: Order[]) => {
  const before = selectedOrder.value ?? order;
  showMessage(message, 'success', [
    ...(order.payment_status === 'paid' ? [ticketAction(() => printReceipt(order))] : []),
    ...separatedActions(separated),
    ...invoiceActions(before, order),
  ]);
  loadOrders();
};

/**
 * Factura de venta en hoja de una o varias ventas del pedido (comprobante de
 * venta si se cobraron sin resolución), con el encabezado de Datos del negocio.
 */
const printSaleInvoices = async (order: Order, sales: OrderPayment[]) => {
  const win = openDocumentWindow();
  if (!win) {
    showMessage('El navegador bloqueó la ventana de impresión: permite las ventanas emergentes para este sitio', 'error');
    return;
  }
  try {
    const [business, receipts] = await Promise.all([
      billingService.getBusiness(),
      Promise.all(sales.map(sale => ordersService.saleReceipt(order.id, sale.id))),
    ]);
    const title = receipts.length === 1 ? saleDocumentNumber(receipts[0]!) : `${receipts.length} facturas`;
    fillDocumentWindow(win, title, receipts.map(receipt => saleInvoiceHtml(business, receipt)).join(''));
  } catch (error) {
    win.close();
    showMessage(errorMessage(error, 'No fue posible generar la factura. Inténtalo de nuevo.'), 'error');
  }
};

/** Cuenta de una sola persona (cuentas separadas), con su parte prorrateada. */
const printGuestBill = async (order: Order, guest: number | null) => {
  const win = openPrintWindow();
  if (!win) return;
  printing.value = true;
  try {
    const r = await ordersService.receipt(order.id, guest);
    // La sugerencia va sobre lo que le falta a ESA persona, no sobre otro total.
    const g = billsOf(order).find(x => (x.number ?? null) === (guest ?? null));
    const tipBase = g ? g.pending_amount : Math.max(0, Number(r.total) - Number(r.tip || 0));
    const tip = tipEnabled.value
      ? Math.round((tipBase * Math.max(0, Number(tipPercent.value) || 0)) / 100)
      : 0;
    fillPrintWindow(win, `${r.guest?.label ?? 'Compartido'} - ${orderLabel(order)}`, buildTicket(r, {
      preBill: true,
      suggestedTip: tip,
      tipPercent: tipEnabled.value ? tipPercent.value : undefined,
    }), r.business.logo_url);
  } catch (error) {
    win.cancel();
    showMessage(errorMessage(error, 'No fue posible generar la cuenta. Inténtalo de nuevo.'), 'error');
  } finally {
    printing.value = false;
  }
};

/**
 * Cuenta previa al cobro: el cliente ve cuánto debe, con y sin la propina
 * sugerida, y elige. No lleva número de factura porque todavía no hay venta.
 */
const printPreBill = async (order: Order) => {
  const win = openPrintWindow();
  if (!win) return;
  printing.value = true;
  try {
    const r = await ordersService.receipt(order.id);
    // Desde el diálogo se usa la propina que se esté editando; desde el
    // menú de la fila, la sugerencia configurada.
    const fromDialog = payDialog.value && selectedOrder.value?.id === order.id;
    const tip = tipEnabled.value ? (fromDialog ? payTip.value : suggestedTip(order)) : 0;
    // "Abonado/Por pagar" van SIN propina, igual que el diálogo: se resta solo
    // el consumo ya pagado (amount_paid menos la propina que ya entró), no el
    // dinero con propina, para que "POR PAGAR" cuadre con "Total sin propina".
    const consumptionPaid = Math.max(0, Number(order.amount_paid || 0) - Number(order.tip_paid || 0));
    fillPrintWindow(win, `Cuenta - ${orderLabel(order)}`, buildTicket(r, {
      preBill: true,
      suggestedTip: tip,
      tipPercent: tipEnabled.value ? tipPercent.value : undefined,
      amountPaid: consumptionPaid,
    }), r.business.logo_url);
  } catch (error) {
    win.cancel();
    showMessage(errorMessage(error, 'No fue posible generar la cuenta. Inténtalo de nuevo.'), 'error');
  } finally {
    printing.value = false;
  }
};

const openDiscountDialog = (order: Order) => {
  selectedOrder.value = order;
  discountType.value = 'percentage';
  discountValue.value = 0;
  discountReason.value = '';
  discountDialog.value = true;
};

const applyDiscount = async () => {
  if (!selectedOrder.value || discountValue.value <= 0) return;
  saving.value = true;
  try {
    await ordersService.applyDiscount(
      selectedOrder.value.id,
      discountType.value,
      discountValue.value,
      discountReason.value || undefined,
    );
    showMessage('Descuento aplicado');
    discountDialog.value = false;
    loadOrders();
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible aplicar el descuento. Inténtalo de nuevo.'), 'error');
  } finally {
    saving.value = false;
  }
};

const openPagoDialog = (order: Order) => {
  selectedOrder.value = order;
  pagoDialog.value = true;
};

const cancelarPedido = async (order: Order) => {
  if (!confirm('¿Cancelar este pedido?')) return;
  try {
    await ordersService.cancel(order.id);
    showMessage('Pedido cancelado');
    loadOrders();
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible cancelar el pedido. Inténtalo de nuevo.'), 'error');
  }
};

const openEditItemDialog = (order: Order, item: OrderItem) => {
  selectedOrder.value = order;
  selectedItem.value = item;
  editItemData.value = {
    quantity: item.quantity,
    unit_price: item.unit_price,
    discount: item.discount,
    guest_number: item.guest_number ?? null,
    price_list: item.price_list_id ?? 0,
  };
  editItemDialog.value = true;
  // Its list prices, when the product lets the seller pick them.
  if (!menu.value.length) cargarCatalogo(order.customer_id ?? null, order.price_list_override ?? null);
};

const guardarItem = async () => {
  if (!selectedOrder.value || !selectedItem.value) return;
  saving.value = true;
  try {
    // Quantity and person for everyone; the price with "Cambiar precio en
    // pedidos", the discount only the admin (the API checks both again).
    const payload = {
      quantity: editItemData.value.quantity ?? undefined,
      guest_number: editItemData.value.guest_number,
      ...(editItemOptions.value.length > 1 && editItemData.value.price_list !== (selectedItem.value.price_list_id ?? 0)
        ? { price_list_id: editItemData.value.price_list || null }
        : {}),
      ...(canChangePrices.value && editItemData.value.unit_price !== null ? { unit_price: editItemData.value.unit_price } : {}),
      ...(isAdmin.value ? { discount: editItemData.value.discount } : {}),
    };
    await ordersService.updateItem(
      selectedOrder.value.id,
      selectedItem.value.id,
      payload,
    );
    showMessage('Item actualizado');
    editItemDialog.value = false;
    loadOrders();
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible actualizar. Inténtalo de nuevo.'), 'error');
  } finally {
    saving.value = false;
  }
};

const eliminarItem = async () => {
  if (!selectedOrder.value || !selectedItem.value) return;
  if (!confirm('¿Eliminar este producto del pedido?')) return;
  saving.value = true;
  try {
    await ordersService.removeItem(selectedOrder.value.id, selectedItem.value.id);
    showMessage('Item eliminado');
    editItemDialog.value = false;
    loadOrders();
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible eliminar. Inténtalo de nuevo.'), 'error');
  } finally {
    saving.value = false;
  }
};

// El menú y las mesas se cargan al abrir un diálogo, no al entrar a la página.
// The waiters' menu: it opens without the Menú permission and its `price` is
// what the order charges; with the categories hidden only from the app.
// Priced for the order: the list chosen for it, else its customer's, else the base prices.
const cargarCatalogo = async (customerId: number | null = null, priceListOverride: PriceListOverride = null) => {
  loadingMenu.value = true;
  try {
    const [priced, mesas] = await Promise.all([
      categoriesService.getOrderMenu({ withHidden: true, customerId, priceListOverride }),
      tablesService.getAvailable().catch(() => []),
    ]);
    menu.value = priced.categories;
    menuPriceList.value = priced.priceList?.name ?? null;
    menuCustomerPriceList.value = priced.customerPriceList?.name ?? null;
    menuPriceLists.value = priced.priceLists;
    mesasDisponibles.value = mesas;
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible cargar el menú. Inténtalo de nuevo.'), 'error');
  } finally {
    loadingMenu.value = false;
  }
};

const openNuevoPedidoDialog = async () => {
  // The segment field comes first: the dialog waits for it, so the customer
  // field never moves under someone already picking.
  await segmentsLoaded;
  nuevoPedido.value = {
    dining_table_id: props.tableId ?? null,
    customer_id: props.workOrderCustomerId ?? null,
    notes: '',
    items: [],
    guest_names: {},
    time_billing: 'table',
    time_players: null,
    price_list_override: null,
  };
  nuevoPedidoDialog.value = true;
  cargarCatalogo();
};

// Another customer may buy at another list: the menu and the lines not typed follow it.
const allMenuItems = (nodes: MenuCategoryNode[]): any[] => nodes.flatMap(node => [...node.items, ...allMenuItems(node.children)]);
watch(() => nuevoPedido.value.customer_id, async customerId => {
  if (!nuevoPedidoDialog.value) return;
  await cargarCatalogo(customerId, nuevoPedido.value.price_list_override);
  repriceLines(nuevoPedido.value.items, allMenuItems(menu.value));
});

// Another list for the whole order: the same repricing, sent with the order.
const elegirListaNuevo = async (choice: PriceListOverride) => {
  nuevoPedido.value.price_list_override = choice;
  await cargarCatalogo(nuevoPedido.value.customer_id, choice);
  repriceLines(nuevoPedido.value.items, allMenuItems(menu.value));
};

// An open order changes list right away: the API reprices its lines not
// charged, typed or picked, and the ones being added follow it.
const elegirListaPedido = async (choice: PriceListOverride) => {
  if (!selectedOrder.value) return;
  try {
    selectedOrder.value = await ordersService.update(selectedOrder.value.id, { price_list_override: choice });
    await cargarCatalogo(selectedOrder.value.customer_id ?? null, choice);
    repriceLines(itemsParaAgregar.value, allMenuItems(menu.value));
    showMessage('Lista de precios del pedido cambiada');
    loadOrders();
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible cambiar la lista de precios. Inténtalo de nuevo.'), 'error');
  }
};

const agregarAlPedido = (item: any, guest: number | null) => addLine(nuevoPedido.value.items, item, guest);
const quitarDelPedido = (line: PickedLine) => removeLine(nuevoPedido.value.items, line.menu_item_id, line.guest_number);
const agregarASeleccion = (lines: PickedLine[], item: any, guest: number | null) => addLine(lines, item, guest);
const quitarDeSeleccion = (lines: PickedLine[], line: PickedLine) => removeLine(lines, line.menu_item_id, line.guest_number);
/** Lo pesado que se escribió a mano (1,375 kg). */
const fijarCantidad = (line: PickedLine, value: number) => { line.quantity = value; };

// Guarda (o borra si queda vacío) el nombre puesto a una persona.
const setGuestName = (target: Record<number, string>, n: number, name: string) => {
  if (name) {
    target[n] = name;
  } else {
    delete target[n];
  }
};
const renombrarPersonaNueva = (n: number, name: string) => setGuestName(nuevoPedido.value.guest_names, n, name);

const totalNuevoPedido = computed(() => linesTotal(nuevoPedido.value.items));
const totalParaAgregar = computed(() => linesTotal(itemsParaAgregar.value));

const crearPedido = async () => {
  if (nuevoPedido.value.items.length === 0 && !opensByTime.value) {
    showMessage('Agrega al menos un producto', 'error');
    return;
  }
  if (!canCreateOrder.value) {
    showMessage('Escribe cuántos jugadores hay en la mesa', 'error');
    return;
  }

  const byPerson = opensByTime.value && nuevoPedido.value.time_billing === 'person';
  saving.value = true;
  try {
    await ordersService.create({
      dining_table_id: nuevoPedido.value.dining_table_id,
      ...(props.workOrderId ? { work_order_id: props.workOrderId } : {}),
      customer_id: nuevoPedido.value.customer_id ?? undefined,
      notes: nuevoPedido.value.notes || undefined,
      items: nuevoPedido.value.items.map(linePayload),
      // Only a choice travels: without it the API applies the customer's list.
      ...(nuevoPedido.value.price_list_override !== null ? { price_list_override: nuevoPedido.value.price_list_override } : {}),
      guest_names: Object.keys(nuevoPedido.value.guest_names).length ? nuevoPedido.value.guest_names : undefined,
      ...(opensByTime.value ? { time_billing: nuevoPedido.value.time_billing } : {}),
      ...(byPerson ? { time_players: nuevoPedido.value.time_players } : {}),
    });

    showMessage(nuevoPedido.value.items.length === 0 ? 'Mesa abierta: el tiempo empezó a contar' : props.workOrderId ? 'Agregaste la cuenta de la orden' : 'Pedido creado');
    nuevoPedidoDialog.value = false;
    loadOrders();
  } catch (error: any) {
    // La mesa ya tiene un pedido abierto: el backend devuelve cuál es.
    const activo = error.response?.data?.active_order;

    if (activo && !props.workOrderId) {
      const which = activo.number ? `abierto el pedido #${activo.number}` : 'un pedido abierto';
      showMessage(`La mesa ya tiene ${which}: agrégale los productos desde ahí.`, 'error');
    } else {
      showMessage(errorMessage(error, 'No fue posible crear el pedido. Inténtalo de nuevo.'), 'error');
    }
  } finally {
    saving.value = false;
  }
};

const openAgregarItemsDialog = (order: Order) => {
  selectedOrder.value = order;
  itemsParaAgregar.value = [];
  agregarGuestNames.value = { ...(order.guest_names ?? {}) };
  agregarItemsDialog.value = true;
  cargarCatalogo(order.customer_id ?? null, order.price_list_override ?? null);
};

// En un pedido abierto el renombrado se guarda al momento (el pedido ya existe).
const renombrarPersonaExistente = async (n: number, name: string) => {
  if (!selectedOrder.value) return;
  setGuestName(agregarGuestNames.value, n, name);
  try {
    await ordersService.update(selectedOrder.value.id, { guest_names: agregarGuestNames.value });
    await loadOrders();
  } catch (error) {
    showMessage(errorMessage(error, 'No se pudo guardar el nombre'), 'error');
  }
};

const guardarItemsAgregados = async () => {
  if (!selectedOrder.value || itemsParaAgregar.value.length === 0) return;

  saving.value = true;
  try {
    for (const line of itemsParaAgregar.value) {
      await ordersService.addItem(selectedOrder.value.id, linePayload(line));
    }

    showMessage('Productos agregados al pedido');
    agregarItemsDialog.value = false;
    loadOrders();
  } catch (error) {
    showMessage(errorMessage(error, 'No fue posible agregar los productos. Inténtalo de nuevo.'), 'error');
  } finally {
    saving.value = false;
  }
};

onMounted(() => {
  loadOrders();
  // Loaded with the page, so Nuevo pedido opens at once (it waits for them).
  if (canManageOrders.value) segmentsLoaded = loadSegments();
});

// --- En vivo: lo que hace el mesero desde el celular aparece aquí solo ---

/** Un "din" corto para que la caja se entere de un pedido nuevo sin mirar. */
const playNewOrderChime = () => {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  } catch {
    // Sin audio (o sin interacción previa del usuario): el aviso visual basta.
  }
};

useLiveRefresh(({ newOrders }) => {
  // Recarga sin spinner: la tabla no parpadea mientras se está cobrando.
  loadOrders(true);
  // Desde el plano solo importa la mesa abierta: sin avisos de otros pedidos.
  if (!props.embedded && newOrders > 0) {
    // Several polls in a row add up until the alert is dismissed.
    newOrderCount.value = newOrderAlert.value ? newOrderCount.value + newOrders : newOrders;
    newOrderAlert.value = true;
    playNewOrderChime();
  }
});
</script>


