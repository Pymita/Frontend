<template>
  <v-container fluid>
    <v-row>
      <v-col cols="12">
        <div class="d-flex justify-space-between align-center mb-4">
          <div>
            <h1 class="text-h4">{{ sectionTitle }}</h1>
            <p class="text-body-1 text-medium-emphasis">{{ sectionSubtitle }}</p>
          </div>
          <v-btn v-if="tab === 'companies'" color="primary" size="large" @click="openCreateDialog">
            <v-icon start>mdi-domain-plus</v-icon>
            Nueva empresa
          </v-btn>
          <v-btn v-else-if="tab === 'sellers'" color="primary" size="large" @click="openSellerDialog()">
            <v-icon start>mdi-account-plus</v-icon>
            Nuevo vendedor
          </v-btn>
          <v-btn v-else-if="tab === 'stats'" color="primary" size="large" @click="openUpgradeDialog">
            <v-icon start>mdi-arrow-up-bold-circle-outline</v-icon>
            Registrar ampliación
          </v-btn>
        </div>
      </v-col>
    </v-row>

    <v-row v-if="tab === 'companies'">
      <!-- Novedades: the same report platform:report prints and mails every morning -->
      <v-col cols="12">
        <v-card role="region" aria-label="Novedades">
          <v-card-title class="d-flex align-center flex-wrap ga-2">
            <v-icon class="mr-2">mdi-bell-ring-outline</v-icon>
            Novedades
            <v-spacer />
            <v-btn-toggle
              v-model="activityDays"
              mandatory
              color="primary"
              density="compact"
              variant="outlined"
              divided
              @update:model-value="loadActivity"
            >
              <v-btn :value="1" :aria-pressed="activityDays === 1">Hoy</v-btn>
              <v-btn :value="7" :aria-pressed="activityDays === 7">7 días</v-btn>
              <v-btn :value="30" :aria-pressed="activityDays === 30">30 días</v-btn>
            </v-btn-toggle>
          </v-card-title>
          <v-card-subtitle v-if="activity" class="text-wrap">{{ activityCaption }}</v-card-subtitle>
          <v-card-text>
            <v-progress-linear v-if="loadingActivity && !activity" indeterminate color="primary" />
            <template v-if="activity">
              <v-row dense>
                <v-col v-for="tile in activityTiles" :key="tile.title" cols="6" sm="4" lg="2">
                  <div class="text-caption text-medium-emphasis">{{ tile.title }}</div>
                  <div class="text-h5 tabular-nums">{{ tile.value }}</div>
                  <div class="text-caption text-medium-emphasis">{{ tile.caption }}</div>
                </v-col>
              </v-row>

              <v-expansion-panels v-if="activityPanels.length" variant="accordion" class="mt-4">
                <v-expansion-panel v-for="panel in activityPanels" :key="panel.key">
                  <v-expansion-panel-title>
                    {{ panel.title }}
                    <v-chip size="x-small" variant="tonal" class="ml-2">{{ panel.count }}</v-chip>
                  </v-expansion-panel-title>
                  <v-expansion-panel-text>
                    <!-- Stacked lines instead of columns: they read the same on a phone. -->
                    <div role="list" :aria-label="panel.title">
                      <template v-for="(row, index) in panel.rows" :key="row.id">
                        <v-divider v-if="index > 0" />
                        <div role="listitem" class="d-flex align-start ga-3 py-2">
                          <div class="flex-grow-1 text-break">
                            <div class="font-weight-medium">{{ row.title }}</div>
                            <div v-for="line in row.lines" :key="line" class="text-caption text-medium-emphasis">{{ line }}</div>
                          </div>
                          <v-chip v-if="row.status" :color="statusColor(row.status)" size="x-small" class="flex-shrink-0">{{ statusLabel(row.status) }}</v-chip>
                        </div>
                      </template>
                    </div>
                  </v-expansion-panel-text>
                </v-expansion-panel>
              </v-expansion-panels>
            </template>
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12">
        <v-card>
          <!-- Where the companies are billed: a company of the platform, with its own modules (12.1) -->
          <div class="d-flex align-start ga-2 px-4 pt-4" role="region" aria-label="Facturación de la plataforma">
            <v-icon class="text-medium-emphasis">mdi-receipt-text-outline</v-icon>
            <span class="text-body-2">
              <template v-if="billerCompany">
                Las cuotas, cuentas de cobro, abonos y recibos de caja de cada empresa se manejan aquí, en
                <router-link to="/plataforma/facturacion-automatica">Facturación automática</router-link> y
                <router-link to="/plataforma/cartera">Cartera</router-link>.
                <span class="text-medium-emphasis">
                  Salen a nombre de <strong>{{ billerCompany.name }}</strong> (la fila marcada "Factura la plataforma"): esa es
                  la empresa que factura, no un cliente. Vincula cada empresa en la columna Cartera.
                </span>
              </template>
              <span v-else class="text-medium-emphasis">
                Todavía no eliges con qué empresa facturas: hazlo en
                <router-link to="/plataforma/facturacion-automatica">Facturación automática</router-link>
                o con el botón de recibo en su fila (necesita Facturación automática).
              </span>
            </span>
          </div>
          <!-- Which companies to see: real customers unless she picks another kind (remembered in this browser). -->
          <div class="d-flex flex-wrap align-center column-gap-4 px-4 pt-3">
            <v-chip-group
              v-model="companyView"
              mandatory
              column
              selected-class="text-primary"
              role="radiogroup"
              aria-label="Qué empresas ver"
              class="flex-grow-1"
            >
              <v-chip
                v-for="view in companyViews"
                :key="view.value"
                :value="view.value"
                filter
                variant="outlined"
                size="small"
                role="radio"
                :aria-checked="companyView === view.value"
              >
                {{ view.title }}
                <span class="ml-1 font-weight-bold tabular-nums">{{ view.count }}</span>
              </v-chip>
            </v-chip-group>
            <v-text-field
              v-model="companySearch"
              label="Buscar por nombre, código, NIT o ciudad"
              prepend-inner-icon="mdi-magnify"
              density="compact"
              variant="outlined"
              hide-details
              clearable
              min-width="240"
              max-width="360"
              class="py-1"
            />
          </div>
          <!-- On a phone each company stacks its columns: its cartera reads without scrolling sideways. -->
          <v-data-table
            :headers="headers"
            :items="visibleCompanies"
            :loading="loading"
            :no-data-text="noCompaniesText"
            mobile-breakpoint="sm"
            class="elevation-0"
          >
            <template #item.name="{ item }">
              <div>
                <strong>{{ item.name }}</strong>
                <v-chip v-if="item.is_template" size="x-small" color="primary" variant="flat" class="ml-2">
                  Plantilla
                </v-chip>
                <v-chip v-if="item.is_test" size="x-small" color="secondary" variant="tonal" prepend-icon="mdi-flask-outline" class="ml-2">
                  Cuenta de prueba
                </v-chip>
                <div class="text-caption text-medium-emphasis">{{ [item.slug, item.city].filter(Boolean).join(' · ') }}</div>
              </div>
            </template>
            <template #item.business_type="{ item }">
              <!-- Wraps: "Cobro mensual (conjuntos, edificios, parqueaderos)" on one line pushed the table past the card. -->
              <v-chip size="small" variant="tonal" max-width="180" class="h-auto py-1 text-wrap">{{ businessTypeLabel(item.business_type) }}</v-chip>
            </template>
            <template #item.users_count="{ item }">
              <v-chip size="small" color="primary" variant="tonal">
                {{ item.users_count }} usuarios
              </v-chip>
            </template>
            <template #item.active="{ item }">
              <v-tooltip v-if="item.data_deleted_at" :text="`Sus datos se eliminaron el ${formatMomentDay(item.data_deleted_at)}`">
                <template #activator="{ props }">
                  <v-chip v-bind="props" color="error" variant="outlined" size="small">Datos eliminados</v-chip>
                </template>
              </v-tooltip>
              <v-chip v-else :color="item.active ? 'success' : 'error'" size="small">
                {{ item.active ? 'Activa' : 'Inactiva' }}
              </v-chip>
            </template>
            <template #item.subscription="{ item }">
              <v-chip
                v-if="item.subscription"
                :color="statusColor(item.subscription.status)"
                size="small"
              >
                {{ statusLabel(item.subscription.status) }}
              </v-chip>
              <v-chip v-else color="secondary" size="small" variant="outlined">
                Sin suscripción
              </v-chip>
            </template>
            <template #item.period_end="{ item }">
              {{ item.subscription?.current_period_end || '—' }}
            </template>
            <template #item.billing="{ item }">
              <v-chip v-if="item.is_platform_biller" size="small" color="primary" variant="tonal" prepend-icon="mdi-receipt-text-outline">
                Factura la plataforma
              </v-chip>
              <!-- Read-only: what it owes is the billing company's Cartera. -->
              <div v-else-if="item.billing && !item.is_template" class="py-1">
                <v-chip :color="billingStatusColor(item.billing.status)" size="small" variant="tonal">
                  {{ billingStatusLabel(item.billing.status) }}
                </v-chip>
                <template v-if="item.billing.customer_id">
                  <div v-if="item.billing.balance" class="text-caption tabular-nums">
                    Debe {{ money(item.billing.balance) }}<span v-if="item.billing.overdue_balance" class="text-error"> · vencido {{ money(item.billing.overdue_balance) }}</span>
                  </div>
                  <div class="text-caption text-medium-emphasis">
                    Cliente {{ item.billing.customer_name }}
                    <v-btn
                      icon="mdi-link-variant-off"
                      size="x-small"
                      variant="text"
                      density="comfortable"
                      :aria-label="`Desvincular ${item.name} de su cliente en ${billerCompany?.name}`"
                      @click="unlinkCustomer(item)"
                    />
                  </div>
                </template>
                <div v-else-if="item.subscription">
                  <v-btn size="x-small" variant="tonal" color="primary" class="mt-1" prepend-icon="mdi-link-variant" @click="openLinkDialog(item)">
                    Vincular
                  </v-btn>
                </div>
              </div>
              <span v-else class="text-medium-emphasis">—</span>
            </template>
            <template #item.actions="{ item }">
              <!-- Wraps instead of pushing the table past the card: six actions are wider than a phone. -->
              <div class="d-flex flex-wrap align-center">
                <v-tooltip text="Copiar un catálogo base a esta empresa">
                  <template #activator="{ props }">
                    <v-btn v-bind="props" icon size="small" variant="text" :aria-label="`Copiar catálogo a ${item.name}`" @click="openCopyCatalog(item)">
                      <v-icon size="small">mdi-content-duplicate</v-icon>
                    </v-btn>
                  </template>
                </v-tooltip>
                <v-tooltip text="Ver y editar empresa">
                  <template #activator="{ props }">
                    <v-btn v-bind="props" icon size="small" variant="text" :aria-label="`Ver detalle de ${item.name}`" @click="openDetailDialog(item)">
                      <v-icon size="small">mdi-eye-outline</v-icon>
                    </v-btn>
                  </template>
                </v-tooltip>
                <v-tooltip text="Gestionar suscripción y pagos">
                  <template #activator="{ props }">
                    <v-btn v-bind="props" icon size="small" variant="text" :aria-label="`Suscripción de ${item.name}`" @click="openSubscriptionDialog(item)">
                      <v-icon size="small">mdi-credit-card-outline</v-icon>
                    </v-btn>
                  </template>
                </v-tooltip>
                <v-tooltip v-if="!item.is_template" :text="item.is_test ? 'Marcar como cliente real' : 'Marcar como cuenta de prueba'">
                  <template #activator="{ props }">
                    <v-btn
                      v-bind="props"
                      icon
                      size="small"
                      variant="text"
                      :aria-label="item.is_test ? `Marcar ${item.name} como cliente real` : `Marcar ${item.name} como cuenta de prueba`"
                      @click="toggleTestAccount(item)"
                    >
                      <v-icon size="small">{{ item.is_test ? 'mdi-flask-off-outline' : 'mdi-flask-outline' }}</v-icon>
                    </v-btn>
                  </template>
                </v-tooltip>
                <v-tooltip
                  v-if="!item.is_template && item.modules.includes('recurring_billing')"
                  :text="item.is_platform_biller ? 'Dejar de facturar la plataforma con esta empresa' : 'Facturar la plataforma con esta empresa'"
                >
                  <template #activator="{ props }">
                    <v-btn
                      v-bind="props"
                      icon
                      size="small"
                      variant="text"
                      :aria-label="item.is_platform_biller ? `Dejar de facturar la plataforma con ${item.name}` : `Facturar la plataforma con ${item.name}`"
                      @click="toggleBiller(item)"
                    >
                      <v-icon size="small">{{ item.is_platform_biller ? 'mdi-receipt-text-remove-outline' : 'mdi-receipt-text-outline' }}</v-icon>
                    </v-btn>
                  </template>
                </v-tooltip>
                <v-tooltip :text="item.active ? 'Desactivar empresa' : 'Reactivar empresa'">
                  <template #activator="{ props }">
                    <v-btn
                      v-bind="props"
                      icon
                      size="small"
                      variant="text"
                      :color="item.active ? 'error' : 'success'"
                      :aria-label="`${item.active ? 'Desactivar' : 'Activar'} ${item.name}`" @click="confirmToggle(item)"
                    >
                      <v-icon size="small">{{ item.active ? 'mdi-domain-off' : 'mdi-domain' }}</v-icon>
                    </v-btn>
                  </template>
                </v-tooltip>
                <!-- Active too: one created by mistake is purged without deactivating it; the dialog says what applies. -->
                <v-tooltip v-if="!item.is_template" text="Eliminar empresa">
                  <template #activator="{ props }">
                    <v-btn
                      v-bind="props"
                      icon
                      size="small"
                      variant="text"
                      color="error"
                      :aria-label="`Eliminar la empresa ${item.name}`"
                      @click="openDeleteDialog(item)"
                    >
                      <v-icon size="small">mdi-delete-forever</v-icon>
                    </v-btn>
                  </template>
                </v-tooltip>
              </div>
            </template>
          </v-data-table>
        </v-card>
      </v-col>
    </v-row>

    <!-- Vendedores del SaaS -->
    <v-row v-else-if="tab === 'sellers'">
      <v-col cols="12">
        <v-card>
          <v-data-table
            :headers="sellerHeaders"
            :items="sellers"
            :loading="loadingSellers"
            class="elevation-0"
          >
            <template #item.active="{ item }">
              <v-chip :color="item.active ? 'success' : 'secondary'" size="small">
                {{ item.active ? 'Activo' : 'Inactivo' }}
              </v-chip>
            </template>
            <template #item.actions="{ item }">
              <v-btn icon size="small" variant="text" :aria-label="`Editar al vendedor ${item.name}`" @click="openSellerDialog(item)">
                <v-icon size="small">mdi-pencil</v-icon>
              </v-btn>
            </template>
            <template #no-data>
              <p class="text-medium-emphasis py-6">Aún no hay vendedores registrados</p>
            </template>
          </v-data-table>
        </v-card>
      </v-col>
    </v-row>

    <!-- Seguridad de la cuenta de plataforma -->
    <v-row v-else-if="tab === 'security'">
      <v-col cols="12" md="8" lg="6">
        <TwoFactorSetup />
      </v-col>
    </v-row>

    <!-- Ventas: cada venta, el reparto de lo recaudado y los resultados por vendedor -->
    <v-row v-else>
      <v-col cols="12">
        <v-row dense>
          <v-col cols="6" sm="4" md="3">
            <DateField v-model="salesPeriod.from" label="Desde" :max="salesPeriod.to || todayIso()" density="compact" hide-details @update:model-value="loadSalesSection" />
          </v-col>
          <v-col cols="6" sm="4" md="3">
            <DateField v-model="salesPeriod.to" label="Hasta" :min="salesPeriod.from" :max="todayIso()" density="compact" hide-details @update:model-value="loadSalesSection" />
          </v-col>
        </v-row>
      </v-col>

      <v-col v-for="stat in salesStats" :key="stat.title" cols="12" sm="6" lg="3">
        <v-card class="pa-4 h-100">
          <div class="text-subtitle-2 text-medium-emphasis">{{ stat.title }}</div>
          <div class="text-h4 tabular-nums my-1">{{ stat.value }}</div>
          <div class="text-caption text-medium-emphasis">{{ stat.subtitle }}</div>
        </v-card>
      </v-col>

      <v-col cols="12">
        <v-card role="region" aria-label="Ventas del periodo">
          <!-- The seller filter narrows this list only: the totals and the split are the whole period's. -->
          <v-card-title class="d-flex align-center flex-wrap ga-2">
            Ventas del periodo
            <v-spacer />
            <v-select
              v-model="salesSeller"
              :items="sellers"
              item-title="name"
              item-value="id"
              label="Vendedor"
              density="compact"
              hide-details
              clearable
              min-width="200"
              max-width="280"
            />
          </v-card-title>
          <v-data-table
            :headers="saleHeaders"
            :items="filteredSales"
            :loading="loadingSales"
            :items-per-page="25"
            mobile-breakpoint="sm"
            class="elevation-0"
          >
            <template #item.sold_at="{ item }">
              <span class="text-no-wrap">{{ formatDay(item.sold_at) }}</span>
            </template>
            <template #item.company="{ item }">
              <strong>{{ item.company.name }}</strong>
              <div class="text-caption text-medium-emphasis">
                {{ item.company.city || '—' }}
                <template v-if="item.company.status"> · {{ statusLabel(item.company.status) }}</template>
              </div>
            </template>
            <template #item.kind="{ item }">
              <v-chip size="small" variant="tonal" :prepend-icon="saleKindIcons[item.kind]">
                {{ saleKindLabels[item.kind] }}
              </v-chip>
            </template>
            <template #item.seller="{ item }">
              <span v-if="item.seller">{{ item.seller }}</span>
              <span v-else class="text-medium-emphasis">Sin vendedor</span>
            </template>
            <template #item.modules="{ item }">
              <div class="text-body-2">{{ item.modules.map(featureLabel).join(', ') || '—' }}</div>
              <div class="text-caption text-medium-emphasis">{{ saleLimits(item) }}</div>
              <div v-if="item.notes" class="text-caption">{{ item.notes }}</div>
            </template>
            <template #item.monthly_price="{ item }">
              <span class="text-no-wrap">{{ item.monthly_price !== null ? money(item.monthly_price) : '—' }}</span>
              <div v-if="item.kind === 'upgrade' && item.previous_monthly_price !== null" class="text-caption text-medium-emphasis text-no-wrap">
                antes {{ money(item.previous_monthly_price) }}
              </div>
            </template>
            <template #item.actions="{ item }">
              <div class="d-flex">
                <v-btn
                  icon
                  size="small"
                  variant="text"
                  :aria-label="item.kind === 'new' ? `Editar la venta inicial de ${item.company.name}` : `Editar la ampliación de ${item.company.name}`"
                  @click="openSaleDialog(item)"
                >
                  <v-icon size="small">mdi-pencil</v-icon>
                </v-btn>
                <v-btn
                  v-if="item.kind === 'upgrade'"
                  icon
                  size="small"
                  variant="text"
                  color="error"
                  :aria-label="`Eliminar la ampliación de ${item.company.name}`"
                  @click="confirmDeleteSale(item)"
                >
                  <v-icon size="small">mdi-delete-outline</v-icon>
                </v-btn>
              </div>
            </template>
            <template #no-data>
              <p class="text-medium-emphasis py-6">No hay ventas entre estas fechas</p>
            </template>
          </v-data-table>
        </v-card>
      </v-col>

      <v-col cols="12" lg="4">
        <v-card class="h-100" role="region" aria-label="Reparto de lo recaudado">
          <v-card-title>Reparto de lo recaudado</v-card-title>
          <v-card-subtitle class="text-wrap">Cada pago se reparte al registrarlo y así queda.</v-card-subtitle>
          <v-table density="compact">
            <tbody>
              <tr v-for="line in salesOverview?.split ?? []" :key="line.key">
                <td>
                  {{ line.label }}
                  <div class="text-caption text-medium-emphasis">{{ splitRole(line) }}</div>
                </td>
                <td class="text-right tabular-nums">{{ money(line.amount) }}</td>
              </tr>
              <tr>
                <td class="font-weight-bold">Total recaudado</td>
                <td class="text-right tabular-nums font-weight-bold">{{ money(salesOverview?.summary.collected ?? 0) }}</td>
              </tr>
            </tbody>
          </v-table>
          <v-card-text class="text-caption text-medium-emphasis">
            El vendedor recibe el 30% de lo que el cliente paga en su primer año; Valentina y Mauricio, el 30% cada uno, y mantenimiento, el 10%.
            Sin vendedor, o pasado ese año, ese 30% queda para Servify POS.
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" lg="8">
        <v-card class="h-100" role="region" aria-label="Por vendedor">
          <v-card-title>Por vendedor</v-card-title>
          <v-data-table
            :headers="statsHeaders"
            :items="sellerStats"
            :loading="loadingStats"
            mobile-breakpoint="sm"
            class="elevation-0"
          >
            <template #item.monthly_recurring="{ item }">
              {{ money(item.monthly_recurring) }}
            </template>
            <template #item.total_collected="{ item }">
              {{ money(item.total_collected) }}
            </template>
            <template #item.commission_period="{ item }">
              <span class="font-weight-bold">{{ money(item.commission_period ?? 0) }}</span>
            </template>
            <template #item.commission_total="{ item }">
              {{ money(item.commission_total) }}
            </template>
            <template #item.last_sale_at="{ item }">
              {{ item.last_sale_at ? formatDay(item.last_sale_at) : '—' }}
            </template>
            <template #no-data>
              <p class="text-medium-emphasis py-6">Sin ventas asociadas a vendedores todavía</p>
            </template>
          </v-data-table>
        </v-card>
      </v-col>
    </v-row>

    <!-- Dialog: registrar una ampliación (se vuelve el acuerdo de la empresa) -->
    <v-dialog v-model="upgradeDialog" max-width="720" persistent>
      <v-card>
        <v-card-title>Registrar ampliación</v-card-title>
        <v-card-text>
          <v-form ref="upgradeFormRef" @submit.prevent="saveUpgrade">
            <v-autocomplete
              v-model="upgradeData.company_id"
              :items="upgradeCompanies"
              item-title="name"
              item-value="id"
              :loading="loading"
              :rules="[(v: number | null) => !!v || 'Elige la empresa']"
              @update:model-value="prefillUpgrade"
            >
              <template #label>Empresa <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
            </v-autocomplete>

            <template v-if="upgradeCompany">
              <v-alert type="info" variant="tonal" density="compact" class="mb-4">
                Al guardar, {{ upgradeCompany.name }} queda con estos módulos, este valor mensual y estos límites.
                Hoy paga {{ upgradeCompany.subscription?.monthly_price != null ? money(upgradeCompany.subscription.monthly_price) : 'sin valor acordado' }}.
              </v-alert>
              <v-row dense>
                <v-col cols="12" sm="6">
                  <DateField v-model="upgradeData.sold_at" label="Fecha de la venta" :max="todayIso()" />
                </v-col>
                <v-col cols="12" sm="6">
                  <v-select
                    v-model="upgradeData.seller_id"
                    :items="sellers"
                    item-title="name"
                    item-value="id"
                    label="Vendedor"
                    hint="Quién hizo la ampliación"
                    persistent-hint
                    clearable
                  />
                </v-col>
                <v-col cols="12" sm="6">
                  <MoneyField
                    v-model="upgradeData.monthly_price"
                    :rules="[(v: number | null) => v !== null || 'Escribe el nuevo valor mensual']"
                  >
                    <template #label>Nuevo valor mensual (COP) <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
                  </MoneyField>
                </v-col>
                <v-col cols="12" sm="6">
                  <v-text-field v-model="upgradeData.plan" label="Plan" :rules="[(v: string) => !!v.trim() || 'Escribe el plan']" />
                </v-col>
                <v-col cols="6">
                  <v-text-field v-model.number="upgradeData.max_tables" label="Mesas incluidas" type="number" min="1" />
                </v-col>
                <v-col cols="6">
                  <v-text-field v-model.number="upgradeData.max_users" label="Empleados incluidos" type="number" min="1" />
                </v-col>
              </v-row>
              <p class="text-subtitle-2 mt-2 mb-1">Módulos</p>
              <v-row dense>
                <v-col v-for="feature in allFeatures" :key="feature" cols="6" md="4">
                  <v-checkbox
                    v-model="upgradeData.modules"
                    :label="featureLabel(feature)"
                    :value="feature"
                    density="compact"
                    hide-details
                  />
                </v-col>
              </v-row>
              <v-textarea v-model="upgradeData.notes" label="Notas (opcional)" rows="2" class="mt-3" />
            </template>
          </v-form>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="upgradeDialog = false">Cancelar</v-btn>
          <v-btn color="primary" :loading="saving" :disabled="!upgradeCompany" @click="saveUpgrade">Registrar ampliación</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog: corregir una venta (fecha, vendedor, notas) -->
    <v-dialog v-model="saleDialog" max-width="480" persistent>
      <v-card v-if="editingSale">
        <v-card-title>Editar venta</v-card-title>
        <v-card-subtitle>{{ editingSale.company.name }} · {{ saleKindLabels[editingSale.kind] }}</v-card-subtitle>
        <v-card-text>
          <DateField v-model="saleForm.sold_at" label="Fecha de la venta" :max="todayIso()" />
          <v-select
            v-model="saleForm.seller_id"
            :items="sellers"
            item-title="name"
            item-value="id"
            label="Vendedor"
            :hint="editingSale.kind === 'new' ? 'También es el vendedor de la suscripción. Los pagos ya registrados conservan su reparto.' : ''"
            persistent-hint
            clearable
          />
          <v-textarea v-model="saleForm.notes" label="Notas (opcional)" rows="2" class="mt-3" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="saleDialog = false">Cancelar</v-btn>
          <v-btn color="primary" :loading="saving" :disabled="!saleForm.sold_at" @click="saveSale">Guardar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog: crear/editar vendedor -->
    <v-dialog v-model="sellerDialog" max-width="480" persistent>
      <v-card>
        <v-card-title>{{ editingSeller ? 'Editar vendedor' : 'Nuevo vendedor' }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="sellerForm.name"
            :rules="[(v: string) => !!v || 'Nombre requerido']"
          >
            <template #label>
              Nombre <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
            </template>
          </v-text-field>
          <v-text-field v-model="sellerForm.email" label="Correo (opcional)" type="email" />
          <v-text-field v-model="sellerForm.phone" label="Teléfono (opcional)" />
          <v-switch
            v-if="editingSeller"
            v-model="sellerForm.active"
            label="Activo"
            color="success"
            hide-details
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="sellerDialog = false">Cancelar</v-btn>
          <v-btn color="primary" :loading="saving" @click="saveSeller">Guardar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog: crear empresa -->
    <!-- Ancho a propósito: dos columnas para que todo el formulario quepa
         sin scrollear (empresa a la izquierda, admin y acuerdo a la derecha) -->
    <v-dialog v-model="createDialog" max-width="960" persistent>
      <v-card>
        <v-card-title>Nueva empresa</v-card-title>
        <v-card-text>
          <v-form ref="createForm" @submit.prevent="saveCompany">
            <p class="text-caption text-medium-emphasis mb-3">
              Los campos con
              <span class="text-error font-weight-bold">*</span>
              son obligatorios.
            </p>

            <v-row>
              <v-col cols="12" md="6">
                <p class="text-subtitle-2 mb-2">Empresa</p>
                <v-row dense>
                  <v-col cols="12" sm="8">
                    <v-text-field
                      v-model="createData.name"
                      :rules="[(v: string) => !!v || 'Nombre requerido']"
                      required
                    >
                      <template #label>Nombre de la empresa <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
                    </v-text-field>
                  </v-col>
                  <v-col cols="12" sm="4">
                    <v-text-field v-model="createData.city" label="Ciudad (opcional)" />
                  </v-col>
                </v-row>
                <v-select
                  v-model="createData.business_type"
                  :items="businessTypeOptions"
                  item-title="title"
                  item-value="value"
                  label="Tipo de negocio"
                  class="mt-2"
                  hint="Marca los módulos que necesita; puedes ajustarlos"
                  persistent-hint
                  @update:model-value="createData.modules = [...presetModules($event)]; createData.order_mode = presetOrderMode($event)"
                />

                <p class="text-subtitle-2 mt-4 mb-1">Módulos activos</p>
                <v-row dense>
                  <v-col v-for="feature in allFeatures" :key="feature" cols="6">
                    <v-checkbox
                      v-model="createData.modules"
                      :label="featureLabel(feature)"
                      :value="feature"
                      density="compact"
                      hide-details
                    />
                  </v-col>
                </v-row>
                <v-select
                  v-if="createData.modules.includes('orders')"
                  v-model="createData.order_mode"
                  :items="orderModeOptions"
                  label="Cómo toma los pedidos"
                  hint="El administrador lo cambia en Configuración"
                  persistent-hint
                  class="mt-3"
                />
                <v-row dense class="mt-3">
                  <v-col cols="6">
                    <v-text-field v-model="createData.email" label="Correo (opcional)" type="email" />
                  </v-col>
                  <v-col cols="6">
                    <v-text-field v-model="createData.phone" label="Teléfono (opcional)" />
                  </v-col>
                </v-row>
                <v-checkbox
                  v-model="createData.is_test"
                  label="Cuenta de prueba"
                  hint="Una demo o una copia para ensayar: no cuenta en Novedades, Ventas ni comisiones"
                  persistent-hint
                  density="compact"
                />
              </v-col>

              <v-col cols="12" md="6">
                <p class="text-subtitle-2 mb-2">Administrador de la empresa</p>
                <v-text-field
                  v-model="createData.admin.name"
                  :rules="[(v: string) => !!v || 'Nombre requerido']"
                >
                  <template #label>Nombre del administrador <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
                </v-text-field>
                <v-text-field
                  v-model="createData.admin.email"
                  type="email"
                  class="mt-1"
                  :rules="[(v: string) => !!v || 'El correo es obligatorio']"
                >
                  <template #label>Correo de acceso <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
                </v-text-field>
                <v-row dense class="mt-1">
                  <v-col cols="12" sm="6">
                    <PasswordField
                      v-model="createData.admin.password"
                      :rules="passwordRules"
                      :hint="PASSWORD_HINT"
                      persistent-hint
                      autocomplete="new-password"
                    >
                      <template #label>Contraseña inicial <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
                    </PasswordField>
                  </v-col>
                  <v-col cols="12" sm="6">
                    <PasswordField
                      v-model="adminPasswordConfirmation"
                      :rules="confirmPasswordRules(() => createData.admin.password)"
                      autocomplete="new-password"
                    >
                      <template #label>Confirmar contraseña <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
                    </PasswordField>
                  </v-col>
                </v-row>

                <v-divider class="my-3" />
                <p class="text-subtitle-2 mb-2">Acuerdo comercial</p>
                <v-row dense>
                  <v-col cols="6">
                    <MoneyField
                      v-model="createData.monthly_price"
                      label="Valor mensual (COP)"
                      hint="Los pagos deberán coincidir con este valor"
                      persistent-hint
                    />
                  </v-col>
                  <v-col cols="6">
                    <v-select
                      v-model="createData.seller_id"
                      :items="sellers"
                      item-title="name"
                      item-value="id"
                      label="Vendedor"
                      hint="Quién hizo la venta"
                      persistent-hint
                      clearable
                    />
                  </v-col>
                  <v-col cols="4">
                    <v-text-field
                      v-model.number="createData.max_tables"
                      label="Mesas incluidas"
                      type="number"
                      min="1"
                    />
                  </v-col>
                  <v-col cols="4">
                    <v-text-field
                      v-model.number="createData.max_users"
                      label="Empleados incluidos"
                      type="number"
                      min="1"
                    />
                  </v-col>
                  <v-col cols="4">
                    <v-text-field
                      v-model.number="createData.trial_days"
                      label="Días de prueba"
                      type="number"
                    />
                  </v-col>
                </v-row>
              </v-col>
            </v-row>
          </v-form>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="createDialog = false">Cancelar</v-btn>
          <v-btn color="primary" :loading="saving" @click="saveCompany">Crear empresa</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog: detalle y edición de empresa -->
    <v-dialog v-model="detailDialog" max-width="860">
      <v-card>
        <v-card-title class="d-flex align-center">
          <span>{{ detail?.name || 'Empresa' }}</span>
          <v-chip
            v-if="detail"
            :color="detail.active ? 'success' : 'error'"
            size="small"
            class="ml-3"
          >
            {{ detail.active ? 'Activa' : 'Inactiva' }}
          </v-chip>
          <v-chip v-if="detail?.is_test" size="small" color="secondary" variant="tonal" prepend-icon="mdi-flask-outline" class="ml-2">
            Cuenta de prueba
          </v-chip>
          <v-spacer />
          <v-btn
            v-if="!editingDetail"
            color="primary"
            variant="tonal"
            size="small"
            @click="startEditDetail"
          >
            <v-icon start size="small">mdi-pencil</v-icon>
            Editar
          </v-btn>
        </v-card-title>

        <v-card-text>
          <v-progress-linear v-if="loadingDetail" indeterminate color="primary" class="mb-4" />

          <template v-if="detail">
            <!-- Datos de la empresa -->
            <v-form v-if="editingDetail" ref="editFormRef" @submit.prevent="saveDetail">
              <v-row dense>
                <v-col cols="6">
                  <v-text-field
                    v-model="editData.name"
                    :rules="[(v: string) => !!v || 'Nombre requerido']"
                  >
                    <template #label>Nombre <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
                  </v-text-field>
                </v-col>
                <v-col cols="6">
                  <v-text-field
                    v-model="editData.slug"
                    hint="Lo usa la app móvil (header X-Company); cambiarlo requiere actualizar la app"
                    persistent-hint
                    :rules="[(v: string) => !!v || 'Slug requerido']"
                  >
                    <template #label>Slug (identificador público) <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
                  </v-text-field>
                </v-col>
                <v-col cols="6">
                  <v-text-field v-model="editData.email" label="Correo" type="email" />
                </v-col>
                <v-col cols="6">
                  <v-text-field v-model="editData.phone" label="Teléfono" />
                </v-col>
                <v-col cols="6">
                  <v-text-field
                    v-model="editData.city"
                    label="Ciudad"
                    hint="La misma de Configuración › Datos del negocio"
                    persistent-hint
                  />
                </v-col>
                <v-col cols="6">
                  <v-checkbox
                    v-model="editData.is_test"
                    label="Cuenta de prueba"
                    hint="No cuenta en Novedades, Ventas ni comisiones"
                    persistent-hint
                    density="compact"
                  />
                </v-col>
              </v-row>

              <v-select
                v-model="editData.business_type"
                :items="businessTypeOptions"
                item-title="title"
                item-value="value"
                label="Tipo de negocio"
                hint="Cambiarlo re-sugiere los módulos del vertical"
                persistent-hint
              />

              <p class="text-subtitle-2 mt-4 mb-1">Módulos activos</p>
              <p class="text-caption text-medium-emphasis mb-2">
                Desmarca todos para volver a los del tipo de negocio
                ({{ presetModules(editData.business_type).map(featureLabel).join(', ') }}).
              </p>
              <v-row dense>
                <v-col v-for="feature in allFeatures" :key="feature" cols="6" md="4">
                  <v-checkbox
                    v-model="editData.modules"
                    :label="featureLabel(feature)"
                    :value="feature"
                    density="compact"
                    hide-details
                  />
                </v-col>
              </v-row>
              <v-select
                v-if="editData.modules.includes('orders')"
                v-model="editData.order_mode"
                :items="orderModeOptions"
                label="Cómo toma los pedidos"
                hint="Solo cambia lo que ofrecen las pantallas; el administrador también lo cambia en Configuración"
                persistent-hint
                class="mt-3"
              />
              <div class="d-flex justify-end mt-2">
                <v-btn variant="text" class="mr-2" @click="editingDetail = false">Cancelar</v-btn>
                <v-btn color="primary" :loading="saving" @click="saveDetail">Guardar cambios</v-btn>
              </div>
            </v-form>

            <v-row v-else dense>
              <v-col cols="6">
                <div class="text-caption text-medium-emphasis">Slug</div>
                <div>{{ detail.slug }}</div>
              </v-col>
              <v-col cols="6">
                <div class="text-caption text-medium-emphasis">Tipo de negocio</div>
                <div>
                  {{ businessTypeLabel(detail.business_type) }}
                  <v-chip v-if="detail.modules_customized" size="x-small" class="ml-1" color="info" variant="tonal">
                    módulos personalizados
                  </v-chip>
                </div>
              </v-col>
              <v-col cols="12">
                <div class="text-caption text-medium-emphasis">Módulos activos</div>
                <v-chip
                  v-for="feature in detail.modules"
                  :key="feature"
                  size="x-small"
                  class="mr-1 mb-1"
                  variant="outlined"
                >
                  {{ featureLabel(feature) }}
                </v-chip>
              </v-col>
              <v-col v-if="detail.modules.includes('orders')" cols="6">
                <div class="text-caption text-medium-emphasis">Cómo toma los pedidos</div>
                <div>{{ label(orderModeLabels, detail.order_mode) }}</div>
              </v-col>
              <v-col cols="6">
                <div class="text-caption text-medium-emphasis">Creada</div>
                <div>{{ formatMomentDay(detail.created_at) }}</div>
              </v-col>
              <v-col cols="6">
                <div class="text-caption text-medium-emphasis">Correo</div>
                <div>{{ detail.email || '—' }}</div>
              </v-col>
              <v-col cols="6">
                <div class="text-caption text-medium-emphasis">Teléfono</div>
                <div>{{ detail.phone || '—' }}</div>
              </v-col>
              <v-col cols="6">
                <div class="text-caption text-medium-emphasis">Ciudad</div>
                <div>{{ detail.city || '—' }}</div>
              </v-col>
              <v-col cols="6">
                <div class="text-caption text-medium-emphasis">Suscripción</div>
                <v-chip
                  v-if="detail.subscription"
                  :color="statusColor(detail.subscription.status)"
                  size="small"
                >
                  {{ statusLabel(detail.subscription.status) }}
                </v-chip>
                <span v-else>Sin suscripción</span>
              </v-col>
              <v-col cols="6">
                <div class="text-caption text-medium-emphasis">Pagada hasta</div>
                <div>{{ detail.subscription?.current_period_end || '—' }}</div>
              </v-col>
            </v-row>

            <!-- Usuarios -->
            <v-divider class="my-4" />
            <p class="text-subtitle-2 mb-2">Usuarios ({{ detail.users.length }})</p>
            <v-table density="compact">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Correo</th>
                  <th>Rol</th>
                  <th>Estado</th>
                  <th>Último ingreso</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="user in detail.users" :key="user.id">
                  <td>{{ user.name }}</td>
                  <td>{{ user.email }}</td>
                  <td>{{ user.role === 'admin' ? 'Admin' : 'Empleado' }}</td>
                  <td>
                    <div class="d-flex flex-column align-start ga-1">
                      <v-chip :color="user.active ? 'success' : 'secondary'" size="x-small">
                        {{ user.active ? 'Activo' : 'Inactivo' }}
                      </v-chip>
                      <v-chip v-if="user.must_change_password" color="warning" variant="tonal" size="x-small">
                        Contraseña temporal
                      </v-chip>
                    </div>
                  </td>
                  <td>{{ user.last_login_at ? formatMomentDay(user.last_login_at) : 'Nunca' }}</td>
                  <td class="text-right">
                    <v-tooltip v-if="user.role === 'admin'" text="Restablecer contraseña">
                      <template #activator="{ props }">
                        <v-btn
                          v-bind="props"
                          icon
                          size="small"
                          variant="text"
                          :aria-label="`Restablecer la contraseña de ${user.name}`"
                          @click="openTemporaryPasswordDialog(user)"
                        >
                          <v-icon size="small">mdi-lock-reset</v-icon>
                        </v-btn>
                      </template>
                    </v-tooltip>
                  </td>
                </tr>
              </tbody>
            </v-table>

            <!-- Pagos -->
            <v-divider class="my-4" />
            <p class="text-subtitle-2 mb-2">Historial de pagos ({{ detail.payments.length }})</p>
            <v-table v-if="detail.payments.length" density="compact">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Monto</th>
                  <th>Método</th>
                  <th>Referencia</th>
                  <th>Periodo cubierto</th>
                  <th>Comisión</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="payment in detail.payments" :key="payment.id">
                  <td>{{ payment.paid_at }}</td>
                  <td>{{ money(payment.amount) }} {{ payment.currency }}</td>
                  <td>{{ methodLabel(payment.method) }}</td>
                  <td>
                    {{ payment.reference || '—' }}
                    <div v-if="payment.billing_receipt_number" class="text-caption text-medium-emphasis">RC-{{ payment.billing_receipt_number }}</div>
                  </td>
                  <td>{{ payment.period_start }} → {{ payment.period_end }}</td>
                  <td>{{ sellerShare(payment) }}</td>
                </tr>
              </tbody>
            </v-table>
            <p v-else class="text-body-2 text-medium-emphasis">Sin pagos registrados todavía.</p>
          </template>
        </v-card-text>

        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="detailDialog = false">Cerrar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog: contraseña temporal para el admin que no logra usar el enlace del correo -->
    <v-dialog v-model="temporaryPasswordDialog" max-width="480" persistent>
      <v-card v-if="temporaryPasswordTarget">
        <v-card-title class="text-wrap">Restablecer contraseña</v-card-title>
        <v-card-subtitle class="text-wrap">
          {{ temporaryPasswordTarget.name }} · {{ temporaryPasswordTarget.email }}
        </v-card-subtitle>
        <v-card-text>
          <p class="text-body-2 mb-1">Díctasela al dueño: al entrar, el sistema le pedirá cambiarla.</p>
          <p class="text-caption text-medium-emphasis mb-4">Se cierran las sesiones que tenga abiertas, también la de la app.</p>
          <v-form ref="temporaryPasswordForm" @submit.prevent="saveTemporaryPassword">
            <PasswordField
              v-model="temporaryPasswordData.password"
              :rules="passwordRules"
              :hint="PASSWORD_HINT"
              persistent-hint
              autocomplete="new-password"
              class="mb-2"
            >
              <template #label>Contraseña temporal <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
            </PasswordField>
            <PasswordField
              v-model="temporaryPasswordData.password_confirmation"
              :rules="confirmPasswordRules(() => temporaryPasswordData.password)"
              autocomplete="new-password"
            >
              <template #label>Confirmar contraseña <span class="text-error font-weight-bold" title="Campo obligatorio">*</span></template>
            </PasswordField>
          </v-form>
          <v-alert v-if="temporaryPasswordError" type="error" variant="tonal" density="compact" class="mt-3">
            {{ temporaryPasswordError }}
          </v-alert>
        </v-card-text>
        <v-card-actions class="flex-wrap">
          <v-spacer />
          <v-btn variant="text" :disabled="savingTemporaryPassword" @click="temporaryPasswordDialog = false">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :loading="savingTemporaryPassword" @click="saveTemporaryPassword">
            Guardar contraseña temporal
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog: suscripción y pagos -->
    <v-dialog v-model="subscriptionDialog" max-width="640" persistent>
      <v-card v-if="selectedCompany">
        <v-card-title>Suscripción — {{ selectedCompany.name }}</v-card-title>
        <v-card-text>
          <v-row dense>
            <v-col cols="6">
              <v-select
                v-model="subscriptionData.status"
                label="Estado"
                :items="statusOptions"
                item-title="label"
                item-value="value"
              />
            </v-col>
            <v-col cols="6">
              <DateField
                v-model="subscriptionData.current_period_end"
                label="Pagada hasta"
              />
            </v-col>
            <v-col cols="6">
              <v-text-field v-model="subscriptionData.plan" label="Plan" />
            </v-col>
            <v-col cols="6">
              <v-text-field
                v-model.number="subscriptionData.grace_days"
                label="Días de gracia"
                type="number"
              />
            </v-col>
            <v-col cols="6">
              <MoneyField
                v-model="subscriptionData.monthly_price"
                label="Valor mensual (COP)"
                hint="Los pagos deben coincidir con este valor"
                persistent-hint
              />
            </v-col>
            <v-col cols="6">
              <v-select
                v-model="subscriptionData.seller_id"
                :items="sellers"
                item-title="name"
                item-value="id"
                label="Vendedor"
                clearable
              />
            </v-col>
            <v-col cols="6">
              <v-text-field
                v-model.number="subscriptionData.max_tables"
                label="Límite de mesas"
                type="number"
                hint="Plan base: 10"
                persistent-hint
              />
            </v-col>
            <v-col cols="6">
              <v-text-field
                v-model.number="subscriptionData.max_users"
                label="Límite de usuarios"
                type="number"
                hint="Plan base: 5"
                persistent-hint
              />
            </v-col>
          </v-row>
          <v-btn color="primary" variant="tonal" block :loading="saving" @click="saveSubscription">
            Guardar suscripción
          </v-btn>

          <v-divider class="my-4" />
          <p class="text-subtitle-2 mb-2">Registrar pago manual</p>
          <v-row dense>
            <v-col cols="6">
              <MoneyField v-model="paymentData.amount" label="Monto (COP)" empty-as-zero />
            </v-col>
            <v-col cols="6">
              <v-text-field
                v-model.number="paymentData.months"
                label="Meses que cubre"
                type="number"
              />
            </v-col>
            <v-col cols="6">
              <v-select
                v-model="paymentData.method"
                label="Método"
                :items="methodOptions"
                item-title="label"
                item-value="value"
              />
            </v-col>
            <v-col cols="6">
              <v-text-field v-model="paymentData.reference" label="Referencia (opcional)" />
            </v-col>
          </v-row>

          <!-- The same money in the billing company's Cartera: counted once (12.1) -->
          <template v-if="selectedCompany.billing?.customer_id">
            <v-radio-group
              v-model="paymentData.billing"
              density="compact"
              hide-details
              class="mb-2"
              :label="`En la Cartera de ${billerCompany?.name ?? 'la empresa que factura'}`"
            >
              <v-radio value="abono" :label="`Registrar el abono allí (recibo de caja); debe ${money(selectedCompany.billing.balance ?? 0)}`" />
              <v-radio value="receipt" label="Ya registré el abono en su Cartera" />
              <v-radio value="none" label="Solo aquí: su Cartera no cambia" />
            </v-radio-group>
            <p v-if="paymentData.billing === 'abono'" class="text-caption text-medium-emphasis mb-2">
              Si paga más de lo que debe, Facturación automática emite primero la cuenta de cobro de los meses que paga.
            </p>
            <v-text-field
              v-if="paymentData.billing === 'receipt'"
              v-model.number="paymentData.receipt_number"
              type="number"
              min="1"
              prefix="RC-"
              label="Recibo de caja de ese abono"
              :rules="[(v: number | null) => !!v || 'Escribe el número del recibo de caja']"
              class="mb-2"
            />
          </template>

          <!-- Pago distinto al acuerdo: el motivo es obligatorio y queda escrito -->
          <v-alert
            v-if="paymentDiffers"
            type="warning"
            variant="tonal"
            density="compact"
            class="mb-2"
          >
            El valor acordado es {{ money(expectedPayment) }} por
            {{ paymentData.months }} mes(es). Indica el motivo de la diferencia.
          </v-alert>
          <v-textarea
            v-if="paymentDiffers"
            v-model="paymentData.discrepancy_reason"
            rows="2"
            class="mb-2"
          >
            <template #label>
              Motivo de la diferencia <span class="text-error font-weight-bold" title="Campo obligatorio">*</span>
            </template>
          </v-textarea>

                <v-btn
                  color="primary"
                  block
                  :loading="saving"
            :disabled="!selectedCompany.subscription || !paymentData.amount || (paymentDiffers && !paymentData.discrepancy_reason.trim())"
            @click="savePayment"
          >
            <v-icon start>mdi-cash-check</v-icon>
            Registrar pago y extender periodo
          </v-btn>
          <p v-if="!selectedCompany.subscription" class="text-caption text-error mt-2">
            Guarda primero la suscripción para poder registrar pagos.
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="subscriptionDialog = false">Cerrar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog: the company as a customer of the billing company (12.1) -->
    <v-dialog v-model="linkDialog" max-width="520">
      <v-card v-if="linkTarget">
        <v-card-title class="text-wrap">Vincular {{ linkTarget.name }}</v-card-title>
        <v-card-text>
          <p class="text-body-2 mb-3">
            La empresa queda como cliente en Facturación automática y Cartera. Si ya existe un cliente con este documento, se usa ese;
            si no, se crea con estos datos<template v-if="linkTarget.subscription?.monthly_price">
            y su cuota de {{ money(linkTarget.subscription.monthly_price) }}</template>.
          </p>
          <v-form ref="linkForm" @submit.prevent="saveLink">
            <v-text-field v-model="linkData.name" label="Nombre o razón social" :rules="[(v: string) => !!v.trim() || 'Escribe el nombre']" />
            <v-row dense>
              <v-col cols="4">
                <v-select v-model="linkData.document_type" :items="['NIT', 'CC', 'CE']" label="Tipo" />
              </v-col>
              <v-col cols="8">
                <v-text-field
                  v-model="linkData.document_number"
                  label="Número de documento"
                  :rules="[(v: string) => !!v.trim() || 'Escribe el documento']"
                  :hint="linkDigit ? `DV ${linkDigit} · lo calcula el sistema` : 'El de Datos del negocio de la empresa'"
                  persistent-hint
                />
              </v-col>
            </v-row>
            <v-text-field v-model="linkData.email" label="Correo (opcional)" type="email" class="mt-2" />
            <v-text-field v-model="linkData.phone" label="Teléfono (opcional)" />
          </v-form>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="linkDialog = false">Cancelar</v-btn>
          <v-btn color="primary" variant="flat" :loading="linking" @click="saveLink">Vincular</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog: eliminar empresa -->
    <v-dialog v-model="deleteDialog" max-width="600" persistent scrollable>
      <v-card v-if="deleteTarget">
        <v-card-title class="text-wrap">Eliminar {{ deleteTarget.name }}</v-card-title>
        <v-card-text>
          <v-progress-linear v-if="loadingPlan" indeterminate color="error" class="mb-4" />

          <template v-else-if="deletionPlan">
            <!-- Both only when nothing must be kept and it still has data: a purge removes the company too. -->
            <v-radio-group
              v-if="purgeAllowed && dataDeletable"
              v-model="deleteMode"
              label="Qué quieres hacer"
              density="compact"
              hide-details
              class="mb-4"
            >
              <v-radio value="purge" label="Borrarla definitivamente, con la empresa" />
              <v-radio value="delete" label="Eliminar sus datos y conservar la empresa" />
            </v-radio-group>
          </template>

          <!-- Borrar definitivamente: a company created by mistake, or one whose deletion left nothing kept. -->
          <template v-if="!loadingPlan && deletionPlan && deleteMode === 'purge' && purgeAllowed">
            <p class="text-body-2 mb-2">
              No tiene ventas, facturas, abonos, compras, gastos ni pagos a la plataforma: no hay nada que la ley
              obligue a guardar. Se borra todo, también la empresa, su suscripción y sus usuarios, y su código
              <strong>{{ deleteTarget.slug }}</strong> y su nombre quedan libres para usarlos de nuevo.
            </p>
            <v-alert type="error" variant="tonal" density="compact" class="mb-4">
              No se puede deshacer: la empresa desaparece de la lista y sus usuarios ya no podrán entrar.
            </v-alert>
            <template v-if="purgeRows.length">
              <p class="text-subtitle-2 mb-1">Lo que se borra</p>
              <v-table density="compact" class="mb-1">
                <tbody>
                  <tr v-for="row in purgeRows" :key="row.label">
                    <td>{{ row.label }}</td>
                    <td class="text-right">{{ row.count }}</td>
                  </tr>
                </tbody>
              </v-table>
            </template>
          </template>

          <template v-else-if="!loadingPlan && deletionPlan">
            <p class="text-body-2 mb-2">
              Se borra toda su información: pedidos, cobros, productos, kardex, clientes, usuarios,
              gastos, caja, facturación e imágenes. Sus usuarios ya no podrán entrar y no se puede deshacer.
            </p>
            <p class="text-body-2 text-medium-emphasis mb-4">
              Por ley se conservan su suscripción, sus pagos y sus ventas durante 10 años; la empresa queda
              desactivada, sin correo ni teléfono.
            </p>
            <!-- Why it cannot go away whole: what the law keeps, named. -->
            <v-alert
              v-if="deletionPlan.purge.refusal"
              type="info"
              variant="tonal"
              density="compact"
              class="mb-4"
              title="No se puede borrar definitivamente"
            >
              {{ deletionPlan.purge.refusal }}
            </v-alert>
            <v-alert v-if="deletionPlan.refusal" type="warning" variant="tonal" density="compact">
              {{ deletionPlan.refusal }}
            </v-alert>
            <v-alert v-else-if="deletionPlan.nothing_to_delete" type="info" variant="tonal" density="compact">
              No le quedan datos por eliminar: solo la empresa desactivada, su suscripción, sus pagos y sus ventas.
            </v-alert>

            <template v-else>
              <p class="text-subtitle-2 mb-1">Lo que se borra</p>
              <v-table density="compact" class="mb-1">
                <tbody>
                  <tr v-for="row in planRows" :key="row.label">
                    <td>{{ row.label }}</td>
                    <td class="text-right">{{ row.count }}</td>
                  </tr>
                </tbody>
              </v-table>
              <p v-if="deletionPlan.shared_files > 0" class="text-caption text-medium-emphasis">
                {{ deletionPlan.shared_files }} imágenes se conservan: otra empresa copió su catálogo y las usa.
              </p>

              <v-divider class="my-4" />
              <div class="d-flex align-center flex-wrap ga-3">
                <v-btn
                  color="primary"
                  variant="tonal"
                  prepend-icon="mdi-download"
                  :loading="downloadingExport"
                  @click="downloadExport"
                >
                  Descargar copia
                </v-btn>
                <span class="text-body-2 text-medium-emphasis">{{ exportStatus }}</span>
              </div>
              <p class="text-caption text-medium-emphasis mt-2">
                Trae sus datos personales y las contraseñas cifradas: entrégasela solo al negocio.
              </p>

              <v-checkbox
                v-if="deletionPlan.needs_wait"
                v-model="deleteForm.now"
                label="El negocio pidió la eliminación (no esperar 90 días)"
                :hint="waitHint"
                persistent-hint
                density="compact"
                class="mt-3"
              />
              <v-checkbox
                v-if="!deletionPlan.recent_export"
                v-model="deleteForm.withoutExport"
                label="Eliminar sin copia"
                hint="Solo si el negocio ya tiene la suya."
                persistent-hint
                density="compact"
                class="mt-3"
              />
            </template>
          </template>

          <template v-if="showConfirmField">
            <!-- Above the field and not as its label: a floating label cuts a long code on a phone. -->
            <label for="delete-company-confirm" class="d-block text-body-2 text-break mt-5 mb-2">
              Escribe <strong>{{ deleteTarget.slug }}</strong> para confirmar
            </label>
            <v-text-field
              id="delete-company-confirm"
              v-model="deleteForm.confirm"
              autocomplete="off"
              spellcheck="false"
              density="comfortable"
              hide-details
            />
          </template>

          <v-alert v-if="deleteError" type="error" variant="tonal" density="compact" class="mt-4">
            {{ deleteError }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" :disabled="deleting" @click="deleteDialog = false">Cancelar</v-btn>
          <v-btn color="error" variant="flat" :loading="deleting" :disabled="!canDelete" @click="confirmDelete">
            {{ isPurge ? 'Borrar definitivamente' : 'Eliminar sus datos' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <CopyCatalogDialog
      v-model="copyCatalogDialog"
      :company="copyCatalogTarget"
      @copied="onCatalogCopied"
    />

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" :timeout="snackbar.color === 'error' ? 9000 : 3000" closable>
      {{ snackbar.text }}
    </v-snackbar>
  </v-container>
</template>

<script setup lang="ts">
import { money } from '@/utils/money'
import { formatDateTime, formatDay, formatMomentDay, todayIso } from '@/utils/dates'
import { errorMessage } from '@/utils/errors'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import platformService from '../services/platformService'
import type {
  CompanyBillingStatus,
  CompanyDeletionPlan,
  PlatformActivity,
  PlatformCompany,
  PlatformCompanyDetail,
  PlatformCompanyUser,
  PlatformPayment,
  PlatformSale,
  PlatformSeller,
  SaleKind,
  SalesOverview,
  SellerStats,
  SplitLine,
} from '../types/platform'
import { ALL_FEATURES, type BusinessType, type Feature, type OrderMode, type SubscriptionStatus } from '../types/auth'
import { PASSWORD_HINT, confirmPasswordRules, passwordRules } from '../utils/validation'
import { label, options, orderModeLabels } from '../utils/labels'
import CopyCatalogDialog from '../components/CopyCatalogDialog.vue'
import PasswordField from '../components/PasswordField.vue'
import TwoFactorSetup from '../components/TwoFactorSetup.vue'
import DateField from '../components/DateField.vue'
import MoneyField from '../components/MoneyField.vue'
import { customerVerificationDigit } from '../utils/validation'

const loading = ref(false)
const saving = ref(false)
const companies = ref<PlatformCompany[]>([])

const headers = [
  { title: 'Empresa', key: 'name' },
  { title: 'Tipo', key: 'business_type' },
  { title: 'Usuarios', key: 'users_count', sortable: false },
  { title: 'Estado', key: 'active' },
  { title: 'Suscripción', key: 'subscription', sortable: false },
  { title: 'Pagada hasta', key: 'period_end', sortable: false, nowrap: true },
  { title: 'Cartera', key: 'billing', sortable: false, minWidth: '150' },
  { title: 'Acciones', key: 'actions', sortable: false, minWidth: '128' },
]

const statusOptions = [
  { label: 'Prueba', value: 'trial' },
  { label: 'Activa', value: 'active' },
  { label: 'En gracia', value: 'grace' },
  { label: 'Suspendida', value: 'suspended' },
]

const methodOptions = [
  { label: 'Transferencia', value: 'transfer' },
  { label: 'Efectivo', value: 'cash' },
  { label: 'Pasarela', value: 'gateway' },
  { label: 'Otro', value: 'other' },
]

const snackbar = ref({ show: false, text: '', color: 'success' })

// Copiar un catálogo base a una empresa recién creada.
const copyCatalogDialog = ref(false)
const copyCatalogTarget = ref<{ id: number; name: string } | null>(null)

const openCopyCatalog = (company: PlatformCompany) => {
  copyCatalogTarget.value = { id: company.id, name: company.name }
  copyCatalogDialog.value = true
}

const onCatalogCopied = (summary: { categories: number; products: number }) => {
  notify(
    `Se copiaron ${summary.products} productos y ${summary.categories} categorías a ${copyCatalogTarget.value?.name}.`,
  )
}

const notify = (text: string, color: 'success' | 'error' = 'success') => {
  snackbar.value = { show: true, text, color }
}

const statusColor = (status: SubscriptionStatus): string => ({
  trial: 'info',
  active: 'success',
  grace: 'warning',
  suspended: 'error',
}[status] || 'secondary')

const statusLabel = (status: SubscriptionStatus): string => ({
  trial: 'Prueba',
  active: 'Activa',
  grace: 'En gracia',
  suspended: 'Suspendida',
}[status] || status)

const methodLabel = (method: string): string => ({
  transfer: 'Transferencia',
  cash: 'Efectivo',
  gateway: 'Pasarela',
  other: 'Otro',
}[method] || method)


// --- Billing the companies through the platform's billing company (12.1) ---
const billingStatusLabel = (status: CompanyBillingStatus): string => ({
  up_to_date: 'Al día',
  pending: 'Por pagar',
  overdue: 'En mora',
  unlinked: 'Sin vincular',
}[status] || status)

const billingStatusColor = (status: CompanyBillingStatus): string => ({
  up_to_date: 'success',
  pending: 'info',
  overdue: 'error',
  unlinked: 'secondary',
}[status] || 'secondary')

// The company whose Clientes, Facturación automática and Cartera bill the others.
const billerCompany = computed(() => companies.value.find(company => company.is_platform_biller) ?? null)

const toggleBiller = async (company: PlatformCompany) => {
  const other = billerCompany.value
  if (!company.is_platform_biller && other && other.id !== company.id
    && !window.confirm(`Hoy factura "${other.name}". Si factura "${company.name}", las empresas se desvinculan de los clientes de "${other.name}". ¿Continuar?`)) return
  if (company.is_platform_biller
    && !window.confirm(`Si "${company.name}" deja de facturar la plataforma, las empresas se desvinculan de sus clientes (los clientes y su cartera se quedan allí). ¿Continuar?`)) return
  try {
    await platformService.updateCompany(company.id, { is_platform_biller: !company.is_platform_biller })
    notify(company.is_platform_biller
      ? `"${company.name}" ya no factura la plataforma.`
      : `"${company.name}" factura ahora la plataforma: vincula cada empresa con su cliente allí.`)
    await Promise.all([loadCompanies(), loadActivity()])
  } catch (error) {
    notify(errorMessage(error, 'No fue posible cambiar la empresa que factura. Inténtalo de nuevo.'), 'error')
  }
}

const linkDialog = ref(false)
const linkTarget = ref<PlatformCompany | null>(null)
const linkForm = ref()
const linking = ref(false)
const linkData = ref({ name: '', document_type: 'NIT', document_number: '', email: '', phone: '' })
const linkDigit = computed(() => customerVerificationDigit(linkData.value.document_type, linkData.value.document_number))

/** Starts from the company's own data: its name, Datos del negocio's NIT, its email and phone. */
const openLinkDialog = (company: PlatformCompany) => {
  linkTarget.value = company
  linkData.value = {
    name: company.name,
    document_type: 'NIT',
    document_number: company.nit ?? '',
    email: company.email ?? '',
    phone: company.phone ?? '',
  }
  linkDialog.value = true
}

const saveLink = async () => {
  if (!linkTarget.value) return
  const { valid } = await linkForm.value.validate()
  if (!valid) return
  linking.value = true
  try {
    notify(await platformService.linkBillingCustomer(linkTarget.value.id, {
      name: linkData.value.name.trim(),
      document_type: linkData.value.document_type,
      document_number: linkData.value.document_number.trim(),
      email: linkData.value.email.trim() || null,
      phone: linkData.value.phone.trim() || null,
    }))
    linkDialog.value = false
    await loadCompanies()
  } catch (error) {
    notify(errorMessage(error, 'No fue posible vincular la empresa. Inténtalo de nuevo.'), 'error')
  } finally {
    linking.value = false
  }
}

const unlinkCustomer = async (company: PlatformCompany) => {
  if (!window.confirm(`¿Desvincular "${company.name}" de su cliente? El cliente y su cartera se quedan en "${billerCompany.value?.name}".`)) return
  try {
    notify(await platformService.unlinkBillingCustomer(company.id))
    await loadCompanies()
  } catch (error) {
    notify(errorMessage(error, 'No fue posible desvincular la empresa. Inténtalo de nuevo.'), 'error')
  }
}

// --- Which companies the list shows: every one is loaded, so the filter and its counts are computed here ---
type CompanyView = 'real' | 'test' | 'mine' | 'templates' | 'deleted' | 'all'
const COMPANY_VIEW_KEY = 'pos.platform.companyView'
const COMPANY_VIEWS: { value: CompanyView; title: string; empty: string; matches: (company: PlatformCompany) => boolean }[] = [
  // Company::realCustomers(), minus the platform's own billing company and what was deleted.
  {
    value: 'real',
    title: 'Reales',
    empty: 'No hay clientes reales.',
    matches: c => !c.is_template && !c.is_test && !c.is_platform_biller && !c.data_deleted_at,
  },
  { value: 'test', title: 'De prueba', empty: 'No hay cuentas de prueba.', matches: c => c.is_test && !c.is_template && !c.data_deleted_at },
  { value: 'mine', title: 'La mía', empty: 'Ninguna empresa factura la plataforma.', matches: c => c.is_platform_biller },
  { value: 'templates', title: 'Plantillas', empty: 'No hay plantillas.', matches: c => c.is_template },
  { value: 'deleted', title: 'Datos eliminados', empty: 'Ninguna empresa tiene los datos eliminados.', matches: c => !!c.data_deleted_at },
  { value: 'all', title: 'Todas', empty: 'No hay empresas.', matches: () => true },
]

const readCompanyView = (): CompanyView => {
  try {
    const saved = localStorage.getItem(COMPANY_VIEW_KEY)
    return COMPANY_VIEWS.some(view => view.value === saved) ? (saved as CompanyView) : 'real'
  } catch {
    // Storage blocked (private window, a policy): the default view still works.
    return 'real'
  }
}
const companyViewChoice = ref<CompanyView>(readCompanyView())
const companyView = computed<CompanyView>({
  get: () => companyViewChoice.value,
  set: value => {
    companyViewChoice.value = value
    try {
      localStorage.setItem(COMPANY_VIEW_KEY, value)
    } catch {
      // Not remembered in this browser; the choice still applies now.
    }
  },
})
const companySearch = ref<string | null>('')

// Case and accents aside: "uraba" finds "Urabá".
const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const searchedCompanies = computed(() => {
  const term = fold((companySearch.value ?? '').trim())
  if (!term) return companies.value
  return companies.value.filter(company =>
    [company.name, company.slug, company.nit, company.city, company.email].some(value => value && fold(value).includes(term)),
  )
})
const companyViews = computed(() =>
  COMPANY_VIEWS.map(view => ({ ...view, count: searchedCompanies.value.filter(view.matches).length })),
)
const activeCompanyView = computed(() => COMPANY_VIEWS.find(view => view.value === companyView.value) ?? COMPANY_VIEWS[0]!)
const visibleCompanies = computed(() => searchedCompanies.value.filter(activeCompanyView.value.matches))
const noCompaniesText = computed(() =>
  (companySearch.value ?? '').trim()
    ? `Ninguna empresa de «${activeCompanyView.value.title}» coincide con «${(companySearch.value ?? '').trim()}».`
    : activeCompanyView.value.empty,
)

const loadCompanies = async () => {
  loading.value = true
  try {
    companies.value = await platformService.listCompanies()
  } catch (error) {
    notify(errorMessage(error, 'No fue posible cargar las empresas. Inténtalo de nuevo.'), 'error')
  } finally {
    loading.value = false
  }
}

// --- Crear empresa ---
const createDialog = ref(false)
const createForm = ref()
const emptyCreateData = () => ({
  name: '',
  email: '',
  phone: '',
  city: '',
  is_test: false,
  business_type: 'restaurant' as BusinessType,
  modules: [...BUSINESS_TYPE_PRESETS.restaurant] as Feature[],
  order_mode: 'tables' as OrderMode,
  admin: { name: '', email: '', password: '' },
  trial_days: 15,
  // Acuerdo comercial: precio, qué incluye y quién vendió.
  monthly_price: null as number | null,
  max_tables: 10,
  max_users: 5,
  seller_id: null as number | null,
})

// --- Tipos de negocio y módulos ---
const allFeatures = ALL_FEATURES

const businessTypeOptions = [
  { value: 'restaurant', title: 'Restaurante' },
  { value: 'billiard', title: 'Billar' },
  { value: 'store', title: 'Tienda' },
  { value: 'recurring', title: 'Cobro mensual (conjuntos, edificios, parqueaderos)' },
  { value: 'workshop', title: 'Taller / Vehículos (talleres, concesionarios, motos)' },
  { value: 'other', title: 'Otro (todo activo)' },
]

// Espejo de Company::BUSINESS_TYPES del backend: sirve solo para mostrar
// qué activará cada tipo; la lista real la calcula el servidor.
const BUSINESS_TYPE_PRESETS: Record<BusinessType, Feature[]> = {
  restaurant: ['orders', 'menu', 'inventory', 'recipes', 'customers', 'expenses', 'reports'],
  billiard: ['orders', 'menu', 'inventory', 'time_billing', 'customers', 'expenses', 'reports'],
  store: ['menu', 'inventory', 'customers', 'expenses', 'reports'],
  recurring: ['customers', 'recurring_billing', 'expenses', 'reports', 'reservations'],
  workshop: ['orders', 'menu', 'inventory', 'customers', 'expenses', 'reports', 'workshop'],
  other: ALL_FEATURES,
}

const featureLabels: Record<Feature, string> = {
  orders: 'Pedidos y mesas',
  time_billing: 'Cobro por tiempo',
  menu: 'Menú',
  inventory: 'Inventario',
  recipes: 'Recetas',
  customers: 'Clientes',
  expenses: 'Gastos',
  reports: 'Reportes',
  recurring_billing: 'Facturación automática',
  reservations: 'Reservas de espacios',
  workshop: 'Taller',
}

const featureLabel = (feature: Feature): string => featureLabels[feature] || feature

// Espejo de Company::ORDER_MODE_PRESETS: a store and a workshop sell by customer, the rest on tables.
const presetOrderMode = (type: BusinessType): OrderMode => (type === 'store' || type === 'workshop' ? 'customers' : 'tables')
const orderModeOptions = options(orderModeLabels)

/**
 * Si la selección es idéntica al preset del tipo de negocio, se envía vacío:
 * así la empresa sigue heredando futuros cambios del preset en vez de quedar
 * congelada con una lista propia.
 */
const modulesToSend = (type: BusinessType, selected: Feature[]): Feature[] => {
  const preset = [...presetModules(type)].sort().join(',')
  return [...selected].sort().join(',') === preset ? [] : selected
}
const presetModules = (type: BusinessType): Feature[] => BUSINESS_TYPE_PRESETS[type] ?? []
const businessTypeLabel = (type: BusinessType): string =>
  businessTypeOptions.find(o => o.value === type)?.title ?? type
const createData = ref(emptyCreateData())
// Apart from createData, which goes to the API as it is.
const adminPasswordConfirmation = ref('')

const openCreateDialog = () => {
  createData.value = emptyCreateData()
  adminPasswordConfirmation.value = ''
  createDialog.value = true
}

const saveCompany = async () => {
  const { valid } = await createForm.value.validate()
  if (!valid) return

  saving.value = true
  try {
    await platformService.createCompany({
      ...createData.value,
      modules: modulesToSend(createData.value.business_type, createData.value.modules),
      email: createData.value.email || undefined,
      phone: createData.value.phone || undefined,
      city: createData.value.city.trim() || undefined,
    })
    createDialog.value = false
    notify('Empresa creada exitosamente')
    await Promise.all([loadCompanies(), loadActivity()])
  } catch (error: any) {
    notify(errorMessage(error, 'No fue posible crear la empresa. Inténtalo de nuevo.'), 'error')
  } finally {
    saving.value = false
  }
}

// --- Detalle y edición de empresa ---
const detailDialog = ref(false)
const loadingDetail = ref(false)
const editingDetail = ref(false)
const detail = ref<PlatformCompanyDetail | null>(null)
const editFormRef = ref()
const editData = ref({
  name: '',
  slug: '',
  email: '',
  phone: '',
  city: '',
  is_test: false,
  business_type: 'restaurant' as BusinessType,
  modules: [] as Feature[],
  order_mode: 'tables' as OrderMode,
})

const openDetailDialog = async (company: PlatformCompany) => {
  detailDialog.value = true
  editingDetail.value = false
  detail.value = null
  loadingDetail.value = true
  try {
    detail.value = await platformService.getCompany(company.id)
  } catch (error) {
    notify(errorMessage(error, 'No fue posible cargar el detalle de la empresa. Inténtalo de nuevo.'), 'error')
    detailDialog.value = false
  } finally {
    loadingDetail.value = false
  }
}

const startEditDetail = () => {
  if (!detail.value) return
  editData.value = {
    name: detail.value.name,
    slug: detail.value.slug,
    email: detail.value.email || '',
    phone: detail.value.phone || '',
    city: detail.value.city || '',
    is_test: detail.value.is_test,
    business_type: detail.value.business_type,
    // Siempre se muestran los módulos efectivos (antes, si seguían el preset,
    // los checkboxes salían todos vacíos).
    modules: [...detail.value.modules],
    order_mode: detail.value.order_mode,
  }
  editingDetail.value = true
}

const saveDetail = async () => {
  if (!detail.value) return
  const { valid } = await editFormRef.value.validate()
  if (!valid) return

  saving.value = true
  try {
    await platformService.updateCompany(detail.value.id, {
      name: editData.value.name,
      slug: editData.value.slug,
      email: editData.value.email || null,
      phone: editData.value.phone || null,
      city: editData.value.city.trim() || null,
      is_test: editData.value.is_test,
      business_type: editData.value.business_type,
      modules: modulesToSend(editData.value.business_type, editData.value.modules),
      order_mode: editData.value.order_mode,
    })
    notify('Empresa actualizada exitosamente')
    editingDetail.value = false
    await Promise.all([loadCompanies(), loadActivity()])
    detail.value = await platformService.getCompany(detail.value.id)
  } catch (error: any) {
    notify(errorMessage(error, 'No fue posible actualizar la empresa. Inténtalo de nuevo.'), 'error')
  } finally {
    saving.value = false
  }
}

// --- Contraseña temporal de un admin (se la dictan por teléfono) ---
const temporaryPasswordDialog = ref(false)
const temporaryPasswordTarget = ref<PlatformCompanyUser | null>(null)
const temporaryPasswordForm = ref()
const temporaryPasswordData = ref({ password: '', password_confirmation: '' })
const temporaryPasswordError = ref('')
const savingTemporaryPassword = ref(false)

const openTemporaryPasswordDialog = (user: PlatformCompanyUser) => {
  temporaryPasswordTarget.value = user
  temporaryPasswordData.value = { password: '', password_confirmation: '' }
  temporaryPasswordError.value = ''
  temporaryPasswordDialog.value = true
}

const saveTemporaryPassword = async () => {
  if (!detail.value || !temporaryPasswordTarget.value) return
  const { valid } = await temporaryPasswordForm.value.validate()
  if (!valid) return

  const companyId = detail.value.id
  savingTemporaryPassword.value = true
  temporaryPasswordError.value = ''
  try {
    const message = await platformService.setTemporaryPassword(
      companyId,
      temporaryPasswordTarget.value.id,
      temporaryPasswordData.value,
    )
    temporaryPasswordDialog.value = false
    notify(message)
  } catch (error) {
    temporaryPasswordError.value = errorMessage(error, 'No fue posible guardar la contraseña temporal. Inténtalo de nuevo.')
    return
  } finally {
    savingTemporaryPassword.value = false
  }

  try {
    detail.value = await platformService.getCompany(companyId)
  } catch {
    // Only the "Contraseña temporal" chip waits for the next opening: the password is saved.
  }
}

// --- Suscripción y pagos ---
const subscriptionDialog = ref(false)
const selectedCompany = ref<PlatformCompany | null>(null)
const subscriptionData = ref({
  status: 'active' as SubscriptionStatus,
  current_period_end: '',
  plan: 'standard',
  grace_days: 7,
  max_tables: 10,
  max_users: 5,
  monthly_price: null as number | null,
  seller_id: null as number | null,
})
const emptyPayment = (company?: PlatformCompany) => ({
  amount: 0,
  months: 1,
  method: 'transfer' as const,
  reference: '',
  discrepancy_reason: '',
  paid_at: '',
  // A linked company's payment is also its abono in the billing company's Cartera.
  billing: (company?.billing?.customer_id ? 'abono' : 'none') as 'abono' | 'receipt' | 'none',
  receipt_number: null as number | null,
})
const paymentData = ref(emptyPayment())

// Pago vs. acuerdo: si el monto no es precio × meses, se exige motivo.
const expectedPayment = computed(() => {
  const price = subscriptionData.value.monthly_price
  return price !== null && price > 0 ? price * (paymentData.value.months || 1) : null
})
const paymentDiffers = computed(
  () =>
    expectedPayment.value !== null &&
    paymentData.value.amount > 0 &&
    Math.abs(paymentData.value.amount - expectedPayment.value) > 0.01,
)

const openSubscriptionDialog = (company: PlatformCompany) => {
  selectedCompany.value = company
  subscriptionData.value = {
    status: company.subscription?.status ?? 'trial',
    current_period_end: company.subscription?.current_period_end ?? '',
    plan: company.subscription?.plan ?? 'standard',
    grace_days: company.subscription?.grace_days ?? 7,
    max_tables: company.subscription?.max_tables ?? 10,
    max_users: company.subscription?.max_users ?? 5,
    monthly_price: company.subscription?.monthly_price ?? null,
    seller_id: company.subscription?.seller_id ?? null,
  }
  paymentData.value = emptyPayment(company)
  subscriptionDialog.value = true
}

const saveSubscription = async () => {
  if (!selectedCompany.value) return

  saving.value = true
  try {
    await platformService.saveSubscription(selectedCompany.value.id, {
      ...subscriptionData.value,
      current_period_end: subscriptionData.value.current_period_end || null,
    })
    notify('Suscripción guardada')
    await loadCompanies()
    selectedCompany.value = companies.value.find(c => c.id === selectedCompany.value?.id) ?? null
  } catch (error: any) {
    notify(errorMessage(error, 'No fue posible guardar la suscripción. Inténtalo de nuevo.'), 'error')
  } finally {
    saving.value = false
  }
}

const savePayment = async () => {
  if (!selectedCompany.value) return

  saving.value = true
  try {
    const { message, payment } = await platformService.registerPayment(selectedCompany.value.id, {
      amount: paymentData.value.amount,
      months: paymentData.value.months,
      method: paymentData.value.method,
      reference: paymentData.value.reference || undefined,
      paid_at: paymentData.value.paid_at || undefined,
      discrepancy_reason: paymentDiffers.value
        ? paymentData.value.discrepancy_reason.trim()
        : undefined,
      billing: selectedCompany.value.billing?.customer_id ? paymentData.value.billing : 'none',
      receipt_number: paymentData.value.billing === 'receipt' ? paymentData.value.receipt_number ?? undefined : undefined,
    })
    // The API names the recibo de caja when the payment is one in the billing company's Cartera.
    notify(payment.billing_receipt_number ? message : 'Pago registrado y periodo extendido')
    subscriptionDialog.value = false
    const reopened = detailDialog.value && detail.value?.id === selectedCompany.value.id ? detail.value.id : null
    await Promise.all([loadCompanies(), loadActivity()])
    if (reopened) detail.value = await platformService.getCompany(reopened)
  } catch (error: any) {
    notify(errorMessage(error, 'No fue posible registrar el pago. Inténtalo de nuevo.'), 'error')
  } finally {
    saving.value = false
  }
}

// --- Cuenta de prueba / cliente real ---
const toggleTestAccount = async (company: PlatformCompany) => {
  try {
    await platformService.updateCompany(company.id, { is_test: !company.is_test })
    notify(
      company.is_test
        ? `"${company.name}" volvió a contar como cliente real.`
        : `"${company.name}" quedó como cuenta de prueba: ya no cuenta en Novedades, Ventas ni comisiones.`,
    )
    await Promise.all([loadCompanies(), loadActivity()])
  } catch (error) {
    notify(errorMessage(error, 'No fue posible cambiar la cuenta. Inténtalo de nuevo.'), 'error')
  }
}

// --- Activar / desactivar ---
const confirmToggle = async (company: PlatformCompany) => {
  const action = company.active ? 'desactivar' : 'reactivar'
  if (!window.confirm(`¿Seguro que quieres ${action} a "${company.name}"?`)) return

  try {
    await platformService.toggleActive(company.id)
    notify(company.active ? 'Empresa desactivada' : 'Empresa reactivada')
    await loadCompanies()
  } catch (error: any) {
    notify(errorMessage(error, 'No fue posible cambiar el estado. Inténtalo de nuevo.'), 'error')
  }
}

// --- Eliminar empresa (las mismas reglas de tenant:delete) ---
const deleteDialog = ref(false)
const deleteTarget = ref<PlatformCompany | null>(null)
const deletionPlan = ref<CompanyDeletionPlan | null>(null)
const loadingPlan = ref(false)
const downloadingExport = ref(false)
const deleting = ref(false)
const deleteError = ref('')
const deleteForm = ref({ now: false, withoutExport: false, confirm: '' })
// 'purge' removes the company row too (nothing the law keeps); 'delete' is tenant:delete.
const deleteMode = ref<'purge' | 'delete'>('delete')

const tableLabels: Record<string, string> = {
  company_settings: 'Configuración',
  taxes: 'Impuestos',
  document_types: 'Tipos de documento',
  users: 'Usuarios',
  privacy_acceptances: 'Aceptaciones de la política',
  categories: 'Categorías',
  variant_groups: 'Grupos de variantes',
  variants: 'Variantes',
  expense_categories: 'Categorías de gastos',
  dining_tables: 'Mesas',
  suppliers: 'Proveedores',
  customers: 'Clientes',
  products: 'Productos',
  menu_items: 'Ítems del menú',
  menu_item_modifiers: 'Modificadores del menú',
  recipes: 'Recetas',
  recipe_ingredients: 'Ingredientes de recetas',
  orders: 'Pedidos',
  order_items: 'Productos en pedidos',
  order_payments: 'Cobros',
  expenses: 'Gastos',
  inventory_movements: 'Movimientos del kardex',
  financial_movements: 'Movimientos de dinero',
  cash_sessions: 'Cierres de caja',
  recurring_invoices: 'Facturas y cuentas de cobro',
  recurring_invoice_payments: 'Abonos',
  reservation_spaces: 'Espacios reservables',
  reservations: 'Reservas',
  vehicles: 'Vehículos',
  work_orders: 'Órdenes de trabajo',
  payment_methods: 'Formas de pago',
  withholding_concepts: 'Conceptos de retención',
  subscriptions: 'Suscripción',
  subscription_payments: 'Pagos a la plataforma',
  sales: 'Venta de Servify (el alta)',
}

const PLAN_ROWS_SHOWN = 6

// The biggest tables by name and the rest in one line: 28 rows would bury what matters.
const planRows = computed(() => {
  const plan = deletionPlan.value
  if (!plan) return []
  const tables = Object.entries(plan.tables)
    .filter(([table, count]) => count > 0 && !plan.kept.includes(table))
    .sort(([, a], [, b]) => b - a)
  const rest = tables.slice(PLAN_ROWS_SHOWN).reduce((sum, [, count]) => sum + count, 0)
  return [
    ...tables.slice(0, PLAN_ROWS_SHOWN).map(([table, count]) => ({ label: tableLabels[table] ?? table, count })),
    ...(rest > 0 ? [{ label: 'Otros registros', count: rest }] : []),
    ...(plan.files > 0 ? [{ label: 'Imágenes', count: plan.files }] : []),
  ]
})

const purgeAllowed = computed(() => !!deletionPlan.value && deletionPlan.value.purge.refusal === null)
const dataDeletable = computed(() => {
  const plan = deletionPlan.value
  return !!plan && !plan.refusal && !plan.nothing_to_delete
})
const isPurge = computed(() => deleteMode.value === 'purge' && purgeAllowed.value)
const showConfirmField = computed(() => !loadingPlan.value && (isPurge.value || dataDeletable.value))

// A purge takes everything, what tenant:delete keeps included.
const purgeRows = computed(() => {
  const plan = deletionPlan.value
  if (!plan) return []
  return [
    ...Object.entries(plan.tables)
      .filter(([, count]) => count > 0)
      .sort(([, a], [, b]) => b - a)
      .map(([table, count]) => ({ label: tableLabels[table] ?? table, count })),
    ...(plan.files > 0 ? [{ label: 'Imágenes', count: plan.files }] : []),
  ]
})

const exportStatus = computed(() => {
  const plan = deletionPlan.value
  if (plan?.last_exported_at && plan.recent_export) return `Última copia: ${formatDateTime(plan.last_exported_at)}`
  if (plan?.last_exported_at) return `La última copia (${formatMomentDay(plan.last_exported_at)}) tiene más de 7 días.`
  if (plan?.recent_export) return 'Hay una copia reciente de tenant:export en el servidor.'
  return 'Aún no has descargado una copia.'
})

const waitHint = computed(() =>
  deletionPlan.value?.needs_wait_until
    ? `Sin esa solicitud, se puede eliminar desde el ${formatDay(deletionPlan.value.needs_wait_until)}.`
    : 'Su suscripción no tiene fecha de fin para contar los 90 días.',
)

const canDelete = computed(() => {
  const plan = deletionPlan.value
  if (isPurge.value) return deleteForm.value.confirm.trim() === deleteTarget.value?.slug
  return (
    !!plan &&
    !plan.refusal &&
    !plan.nothing_to_delete &&
    deleteForm.value.confirm.trim() === deleteTarget.value?.slug &&
    (plan.recent_export || deleteForm.value.withoutExport) &&
    (!plan.needs_wait || deleteForm.value.now)
  )
})

const loadDeletionPlan = async () => {
  if (!deleteTarget.value) return
  // Only the first load hides the plan; after a download it refreshes in place.
  loadingPlan.value = deletionPlan.value === null
  try {
    const first = deletionPlan.value === null
    deletionPlan.value = await platformService.getDeletionPlan(deleteTarget.value.id)
    // Nothing to keep: the purge is what she came for. A refresh after a download keeps her choice.
    if (first) deleteMode.value = deletionPlan.value.purge.refusal === null ? 'purge' : 'delete'
  } catch (error) {
    deleteError.value = errorMessage(error, 'No fue posible cargar lo que se eliminaría. Inténtalo de nuevo.')
  } finally {
    loadingPlan.value = false
  }
}

const openDeleteDialog = (company: PlatformCompany) => {
  deleteTarget.value = company
  deletionPlan.value = null
  deleteForm.value = { now: false, withoutExport: false, confirm: '' }
  deleteMode.value = 'delete'
  deleteError.value = ''
  deleteDialog.value = true
  loadDeletionPlan()
}

const downloadExport = async () => {
  if (!deleteTarget.value) return
  downloadingExport.value = true
  deleteError.value = ''
  try {
    await platformService.downloadCompanyExport(deleteTarget.value)
    await loadDeletionPlan()
  } catch (error) {
    deleteError.value = errorMessage(error, 'No fue posible descargar la copia. Inténtalo de nuevo.')
  } finally {
    downloadingExport.value = false
  }
}

const confirmDelete = async () => {
  if (!deleteTarget.value || !canDelete.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    const { summary, message } = await platformService.deleteCompany(
      deleteTarget.value.id,
      isPurge.value
        ? { confirm: deleteForm.value.confirm.trim(), purge: true }
        : {
            confirm: deleteForm.value.confirm.trim(),
            now: deleteForm.value.now,
            without_export: deleteForm.value.withoutExport,
          },
    )
    deleteDialog.value = false
    notify(message, summary.files_failed ? 'error' : 'success')
    await loadCompanies()
  } catch (error) {
    deleteError.value = errorMessage(error, 'No fue posible eliminar la empresa. Inténtalo de nuevo.')
  } finally {
    deleting.value = false
  }
}

// --- Secciones: viven en la barra lateral, la ruta decide cuál se ve ---
const route = useRoute()
const tab = computed(() => (route.meta.section as 'companies' | 'sellers' | 'stats' | 'security') ?? 'companies')

const sectionTitle = computed(() =>
  ({ companies: 'Empresas', sellers: 'Vendedores', stats: 'Ventas', security: 'Seguridad' })[tab.value],
)
const sectionSubtitle = computed(() =>
  ({
    companies: 'Administra las empresas del sistema y sus suscripciones',
    sellers: 'Quiénes venden el sistema; se asocian a cada suscripción',
    stats: 'Cada venta con quién la hizo y qué incluye, y cómo se reparte lo que pagan los clientes',
    security: 'Verificación en dos pasos de la cuenta de plataforma',
  })[tab.value],
)

// --- Novedades (Empresas): lo mismo que platform:report y su correo de cada mañana ---
const activityDays = ref(1)
const activity = ref<PlatformActivity | null>(null)
const loadingActivity = ref(false)

const loadActivity = async () => {
  loadingActivity.value = true
  try {
    activity.value = await platformService.activity(activityDays.value)
  } catch (error) {
    notify(errorMessage(error, 'No fue posible cargar las novedades. Inténtalo de nuevo.'), 'error')
  } finally {
    loadingActivity.value = false
  }
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

const NAMES_SHOWN = 3
const namesPreview = (names: string[]) =>
  names.slice(0, NAMES_SHOWN).join(', ') + (names.length > NAMES_SHOWN ? ` y ${names.length - NAMES_SHOWN} más` : '')

const activityCaption = computed(() => {
  if (!activity.value) return ''
  const { period, totals } = activity.value
  const when = period.from === period.to ? `Hoy, ${formatDay(period.to)}` : `Del ${formatDay(period.from)} al ${formatDay(period.to)}`
  return `${when}. ${plural(totals.companies, 'cliente activo', 'clientes activos')}: ${totals.active} pagando, `
    + `${totals.trial} en prueba, ${totals.grace} en gracia y ${totals.suspended} suspendidos. `
    + `Recurrente mensual: ${money(totals.monthly_recurring)}.`
    + (totals.test_accounts ? ` ${plural(totals.test_accounts, 'cuenta de prueba no cuenta', 'cuentas de prueba no cuentan')}.` : '')
})

const activityTiles = computed(() => {
  const report = activity.value
  if (!report) return []
  const companiesWithNewUsers = new Set(report.new_users.map(user => user.company.id)).size
  return [
    {
      title: 'Empresas nuevas',
      value: report.new_companies.length,
      caption: report.new_companies.length ? namesPreview(report.new_companies.map(company => company.name)) : 'Ninguna en el periodo',
    },
    {
      title: 'Usuarios nuevos',
      value: report.new_users.length,
      caption: report.new_users.length ? `En ${plural(companiesWithNewUsers, 'empresa', 'empresas')}` : 'Ninguno en el periodo',
    },
    { title: 'Pagos recibidos', value: money(report.collected), caption: plural(report.payments.length, 'pago', 'pagos') },
    { title: 'Entraron', value: `${report.signed_in} de ${report.totals.companies}`, caption: 'Empresas con algún ingreso' },
    { title: 'Pruebas por vencer', value: report.trials_ending.length, caption: 'En los próximos 7 días' },
    { title: 'Pagos vencidos', value: report.overdue.length, caption: 'En gracia o suspendidas' },
  ]
})

interface ActivityRow {
  id: number
  title: string
  lines: string[]
  status?: SubscriptionStatus | null
}

const monthly = (price: number | null) => (price !== null ? `${money(price)}/mes` : 'Sin valor acordado')

// One panel per list with something in it.
const activityPanels = computed(() => {
  const report = activity.value
  if (!report) return []
  const panels: { key: string; title: string; rows: ActivityRow[] }[] = [
    {
      key: 'new_companies',
      title: 'Empresas nuevas',
      rows: report.new_companies.map(company => ({
        id: company.id,
        title: company.name,
        lines: [
          [company.city, businessTypeLabel(company.business_type)].filter(Boolean).join(' · '),
          `${monthly(company.monthly_price)} · ${company.seller ? `Vendió ${company.seller}` : 'Sin vendedor'}`,
          company.admin ? `Admin: ${company.admin.name} · ${company.admin.email}` : 'Sin administrador',
        ],
        status: company.status,
      })),
    },
    {
      key: 'new_users',
      title: 'Usuarios nuevos',
      rows: report.new_users.map(user => ({
        id: user.id,
        title: `${user.name} · ${user.role === 'admin' ? 'Admin' : 'Empleado'}`,
        lines: [`${user.login} · ${user.company.name}`, `Creado ${formatDateTime(user.created_at)}`],
      })),
    },
    {
      key: 'trials_ending',
      title: 'Pruebas que vencen en los próximos 7 días',
      rows: report.trials_ending.map(trial => ({
        id: trial.id,
        title: trial.name,
        lines: [
          `Vence el ${formatDay(trial.ends_on)} (${daysLeftLabel(trial.days_left)})`,
          `${monthly(trial.monthly_price)} · ${trial.seller ?? 'Sin vendedor'}`,
        ],
      })),
    },
    {
      key: 'overdue',
      title: 'Pagos vencidos',
      rows: report.overdue.map(company => ({
        id: company.id,
        title: company.name,
        lines: [`Pagada hasta ${formatDay(company.period_end)} · ${monthly(company.monthly_price)}`],
        status: company.status,
      })),
    },
    {
      key: 'billing_overdue',
      title: `En mora con ${billerCompany.value?.name ?? 'la empresa que factura'}`,
      rows: (report.billing_overdue ?? []).map(company => ({
        id: company.id,
        title: company.name,
        lines: [`Vencido ${money(company.overdue_balance)} de ${money(company.balance)}`],
      })),
    },
    {
      key: 'expenses_due',
      title: 'Gastos de la plataforma por pagar en 7 días',
      rows: (report.expenses_due ?? []).map(expense => ({
        id: expense.id,
        title: expense.concept,
        lines: [`${expense.overdue ? 'Vencido desde el' : 'Vence el'} ${formatDay(expense.next_due_on)} · ${money(expense.estimated_amount)}`],
      })),
    },
    {
      key: 'idle',
      title: 'Sin entrar hace más de 7 días',
      rows: report.idle.map(company => ({
        id: company.id,
        title: company.name,
        lines: [company.last_login_at ? `Último ingreso ${formatMomentDay(company.last_login_at)}` : 'Nunca ha entrado'],
      })),
    },
  ]
  return panels.filter(panel => panel.rows.length > 0).map(panel => ({ ...panel, count: panel.rows.length }))
})

const daysLeftLabel = (days: number) => (days === 0 ? 'hoy' : `en ${plural(days, 'día', 'días')}`)

// --- Ventas ---
const saleKindLabels: Record<SaleKind, string> = { new: 'Nueva', upgrade: 'Ampliación' }
const saleKindIcons: Record<SaleKind, string> = { new: 'mdi-handshake-outline', upgrade: 'mdi-arrow-up-bold-circle-outline' }

const salesPeriod = ref({ from: `${todayIso().slice(0, 8)}01`, to: todayIso() })
const salesSeller = ref<number | null>(null)
const salesOverview = ref<SalesOverview | null>(null)
const loadingSales = ref(false)

const filteredSales = computed(() =>
  (salesOverview.value?.sales ?? []).filter(sale => salesSeller.value === null || sale.seller_id === salesSeller.value),
)

const salesStats = computed(() => {
  const summary = salesOverview.value?.summary
  return [
    {
      title: 'Ventas',
      value: summary ? summary.new_count + summary.upgrade_count : '—',
      subtitle: summary ? `${plural(summary.new_count, 'nueva', 'nuevas')} · ${plural(summary.upgrade_count, 'ampliación', 'ampliaciones')}` : '',
    },
    { title: 'Valor mensual vendido', value: money(summary?.added_monthly ?? 0), subtitle: 'Cuotas nuevas y aumentos de las ampliaciones' },
    { title: 'Recaudado', value: money(summary?.collected ?? 0), subtitle: 'Pagos de suscripción del periodo' },
    { title: 'Comisiones', value: money(summary?.commissions ?? 0), subtitle: 'Lo que les tocó a los vendedores' },
  ]
})

const saleHeaders = [
  { title: 'Fecha', key: 'sold_at' },
  { title: 'Empresa', key: 'company', sortable: false },
  { title: 'Tipo', key: 'kind' },
  { title: 'Vendedor', key: 'seller' },
  { title: 'Incluye', key: 'modules', sortable: false },
  { title: 'Valor mensual', key: 'monthly_price', align: 'end' as const },
  { title: '', key: 'actions', sortable: false },
]

const saleLimits = (sale: PlatformSale) =>
  [
    sale.max_tables ? plural(sale.max_tables, 'mesa', 'mesas') : null,
    sale.max_users ? plural(sale.max_users, 'empleado', 'empleados') : null,
    sale.plan ? `plan ${sale.plan}` : null,
  ].filter(Boolean).join(' · ')

const splitRole = (line: SplitLine) => {
  if (line.key.startsWith('seller')) return 'Vendedor'
  if (line.key === 'company') return 'La empresa'
  if (line.key === 'unsplit') return 'Pagos sin reparto'
  return line.key === 'maintenance' ? 'Mantenimiento del sistema' : 'Socio'
}

const sellerShare = (payment: PlatformPayment) => {
  const line = payment.split.find(share => share.key === 'seller')
  return line ? `${line.label} ${money(line.amount)}` : '—'
}

const loadSalesSection = async () => {
  const { from, to } = salesPeriod.value
  if (!from || !to || from > to) return
  loadingSales.value = true
  loadingStats.value = true
  try {
    const [overview, stats] = await Promise.all([
      platformService.listSales({ from, to }),
      platformService.sellerStats({ from, to }),
    ])
    salesOverview.value = overview
    sellerStats.value = stats
  } catch (error) {
    notify(errorMessage(error, 'No fue posible cargar las ventas. Inténtalo de nuevo.'), 'error')
  } finally {
    loadingSales.value = false
    loadingStats.value = false
  }
}

// Registrar ampliación: the companies come with their current agreement to start from.
const upgradeDialog = ref(false)
const upgradeFormRef = ref()
const emptyUpgradeData = () => ({
  company_id: null as number | null,
  sold_at: todayIso(),
  seller_id: null as number | null,
  plan: 'standard',
  modules: [] as Feature[],
  monthly_price: null as number | null,
  max_tables: 10,
  max_users: 5,
  notes: '',
})
const upgradeData = ref(emptyUpgradeData())

const upgradeCompanies = computed(() =>
  companies.value.filter(company => !company.is_template && !company.data_deleted_at && company.subscription),
)
const upgradeCompany = computed(() => companies.value.find(company => company.id === upgradeData.value.company_id) ?? null)

const openUpgradeDialog = () => {
  upgradeData.value = emptyUpgradeData()
  upgradeDialog.value = true
  if (!companies.value.length) loadCompanies()
}

const prefillUpgrade = () => {
  const company = upgradeCompany.value
  if (!company) return
  upgradeData.value = {
    ...upgradeData.value,
    plan: company.subscription?.plan ?? 'standard',
    modules: [...company.modules],
    monthly_price: company.subscription?.monthly_price ?? null,
    max_tables: company.subscription?.max_tables ?? 10,
    max_users: company.subscription?.max_users ?? 5,
  }
}

const saveUpgrade = async () => {
  const company = upgradeCompany.value
  const { valid } = await upgradeFormRef.value.validate()
  if (!valid || !company) return

  saving.value = true
  try {
    const message = await platformService.registerUpgrade(company.id, {
      sold_at: upgradeData.value.sold_at,
      seller_id: upgradeData.value.seller_id,
      plan: upgradeData.value.plan.trim(),
      modules: upgradeData.value.modules,
      monthly_price: upgradeData.value.monthly_price ?? 0,
      max_tables: upgradeData.value.max_tables,
      max_users: upgradeData.value.max_users,
      notes: upgradeData.value.notes.trim() || null,
    })
    upgradeDialog.value = false
    notify(message)
    await Promise.all([loadSalesSection(), loadCompanies()])
  } catch (error) {
    notify(errorMessage(error, 'No fue posible registrar la ampliación. Inténtalo de nuevo.'), 'error')
  } finally {
    saving.value = false
  }
}

// Editar venta: only when, who and the notes; what was sold stays as it was.
const saleDialog = ref(false)
const editingSale = ref<PlatformSale | null>(null)
const saleForm = ref({ sold_at: '', seller_id: null as number | null, notes: '' })

const openSaleDialog = (sale: PlatformSale) => {
  editingSale.value = sale
  saleForm.value = { sold_at: sale.sold_at, seller_id: sale.seller_id, notes: sale.notes ?? '' }
  saleDialog.value = true
}

const saveSale = async () => {
  if (!editingSale.value) return
  saving.value = true
  try {
    await platformService.updateSale(editingSale.value.id, {
      sold_at: saleForm.value.sold_at,
      seller_id: saleForm.value.seller_id,
      notes: saleForm.value.notes.trim() || null,
    })
    saleDialog.value = false
    notify('Venta actualizada')
    await loadSalesSection()
  } catch (error) {
    notify(errorMessage(error, 'No fue posible guardar la venta. Inténtalo de nuevo.'), 'error')
  } finally {
    saving.value = false
  }
}

const confirmDeleteSale = async (sale: PlatformSale) => {
  if (!window.confirm(`¿Seguro que quieres eliminar la ampliación de "${sale.company.name}"? La empresa conserva sus módulos, su valor mensual y sus límites actuales.`)) return
  try {
    notify(await platformService.deleteSale(sale.id))
    await loadSalesSection()
  } catch (error) {
    notify(errorMessage(error, 'No fue posible eliminar la ampliación. Inténtalo de nuevo.'), 'error')
  }
}
const sellers = ref<PlatformSeller[]>([])
const loadingSellers = ref(false)
const sellerStats = ref<SellerStats[]>([])
const loadingStats = ref(false)

const sellerHeaders = [
  { title: 'Nombre', key: 'name' },
  { title: 'Correo', key: 'email' },
  { title: 'Teléfono', key: 'phone' },
  { title: 'Estado', key: 'active' },
  { title: '', key: 'actions', sortable: false },
]

// What each seller is owed comes first: the rest scrolls on narrow screens.
const statsHeaders = [
  { title: 'Vendedor', key: 'name' },
  { title: 'Comisión del periodo', key: 'commission_period' },
  { title: 'Comisión total', key: 'commission_total' },
  { title: 'Empresas vendidas', key: 'companies_count' },
  { title: 'Ampliaciones', key: 'upgrades_count' },
  { title: 'Recurrente mensual', key: 'monthly_recurring' },
  { title: 'Total recaudado', key: 'total_collected' },
  { title: 'Activas', key: 'active_companies' },
  { title: 'Última venta', key: 'last_sale_at' },
]

const loadSellers = async () => {
  loadingSellers.value = true
  try {
    sellers.value = await platformService.listSellers()
  } catch (error) {
    notify(errorMessage(error, 'No fue posible cargar los vendedores. Inténtalo de nuevo.'), 'error')
  } finally {
    loadingSellers.value = false
  }
}

const sellerDialog = ref(false)
const editingSeller = ref<PlatformSeller | null>(null)
const sellerForm = ref({ name: '', email: '', phone: '', active: true })

const openSellerDialog = (seller?: PlatformSeller) => {
  editingSeller.value = seller ?? null
  sellerForm.value = seller
    ? { name: seller.name, email: seller.email || '', phone: seller.phone || '', active: seller.active }
    : { name: '', email: '', phone: '', active: true }
  sellerDialog.value = true
}

const saveSeller = async () => {
  if (!sellerForm.value.name.trim()) {
    notify('El nombre del vendedor es obligatorio', 'error')
    return
  }
  saving.value = true
  try {
    const payload = {
      name: sellerForm.value.name.trim(),
      email: sellerForm.value.email || null,
      phone: sellerForm.value.phone || null,
      active: sellerForm.value.active,
    }
    if (editingSeller.value) {
      await platformService.updateSeller(editingSeller.value.id, payload)
      notify('Vendedor actualizado')
    } else {
      await platformService.createSeller(payload)
      notify('Vendedor creado')
    }
    sellerDialog.value = false
    await loadSellers()
  } catch (error: any) {
    notify(errorMessage(error, 'No fue posible guardar el vendedor. Inténtalo de nuevo.'), 'error')
  } finally {
    saving.value = false
  }
}

// Cada navegación de la barra remonta la vista (router-view con :key),
// así que el montaje carga lo que la sección visible necesita. Los
// vendedores se cargan siempre: alimentan los selectores de los diálogos.
onMounted(() => {
  if (tab.value === 'security') return
  loadSellers()
  if (tab.value === 'companies') {
    loadCompanies()
    loadActivity()
  }
  if (tab.value === 'stats') loadSalesSection()
})
</script>
