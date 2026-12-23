<template>
  <v-app>
    <v-navigation-drawer
      v-if="showShell"
      v-model="drawer"
      app
      :permanent="!smAndDown"
      :temporary="smAndDown"
      width="264"
      color="chrome"
      border="0"
    >
      <div class="d-flex align-center ga-3 px-4 pt-4 pb-1">
        <img :src="APP_ICON" :alt="APP_NAME" width="36" height="36" class="flex-shrink-0" />
        <div class="text-truncate">
          <div class="text-h6 font-weight-bold text-truncate">{{ companyName }}</div>
          <div class="text-overline text-chrome-overline">{{ APP_NAME }}</div>
        </div>
      </div>

      <!-- "multiple": the default strategy closes every section when a page
           outside it becomes active, so Administración would fold by itself. -->
      <v-list
        v-model:opened="openedGroups"
        open-strategy="multiple"
        nav
        density="compact"
        base-color="chrome-text"
        color="on-chrome-active"
        class="pb-0"
      >
        <template v-for="group in menuGroups" :key="group.title">
          <v-list-group v-if="isCollapsible(group.title)" :value="group.title" fluid>
            <template #activator="{ props: activator, isOpen }">
              <v-list-item v-bind="activator" :aria-expanded="isOpen" min-height="30" class="py-0">
                <v-list-item-title class="text-overline text-chrome-overline">{{ group.title }}</v-list-item-title>
              </v-list-item>
            </template>
            <v-list-item
              v-for="item in group.items"
              :key="item.title"
              :to="item.route"
              :exact="item.exact"
              :prepend-icon="item.icon"
              :title="item.title"
              active-class="bg-chrome-active"
              min-height="30"
              class="py-0"
            />
          </v-list-group>

          <template v-else>
            <v-list-subheader v-if="menuGroups.length > 1" class="text-overline text-chrome-overline">
              {{ group.title }}
            </v-list-subheader>
            <v-list-item
              v-for="item in group.items"
              :key="item.title"
              :to="item.route"
              :exact="item.exact"
              :prepend-icon="item.icon"
              :title="item.title"
              active-class="bg-chrome-active"
              min-height="30"
              class="py-0"
            />
          </template>
        </template>
      </v-list>

      <template v-slot:append>
        <v-divider></v-divider>
        <v-list nav density="compact" base-color="chrome-text">
          <v-list-item
            :prepend-icon="loading ? 'mdi-loading' : 'mdi-logout'"
            :title="loading ? 'Cerrando sesión...' : 'Cerrar sesión'"
            min-height="30"
            class="py-0"
            @click="logout"
            :disabled="loading"
          >
            <template v-slot:prepend>
              <v-icon 
                :class="{ 'rotating': loading }"
                :icon="loading ? 'mdi-loading' : 'mdi-logout'"
              />
            </template>
          </v-list-item>
        </v-list>
      </template>
    </v-navigation-drawer>

    <!-- App Bar -->
    <v-app-bar v-if="showShell" app color="surface" flat border="b">
      <v-app-bar-nav-icon v-if="smAndDown" aria-label="Abrir menú" @click="drawer = !drawer" />
      <v-app-bar-title>{{ pageTitle }}</v-app-bar-title>
      <PrinterSettingsButton />
      <div class="d-flex align-center ga-2 mr-4">
        <v-avatar color="primary-container" size="32">
          <span class="text-caption font-weight-bold">{{ userInitials }}</span>
        </v-avatar>
        <span v-if="!smAndDown" class="text-body-2 font-weight-medium">{{ currentUser?.name || 'Usuario' }}</span>
        <v-chip v-if="roleLabel" size="small" color="secondary" variant="tonal">{{ roleLabel }}</v-chip>
      </div>
    </v-app-bar>

    <!-- Main Content -->
    <v-main>
      <!-- Outside the shell too: the login and a first load that failed have no shell. -->
      <v-alert v-if="pageLoadFailed" type="error" variant="tonal" density="compact" class="ma-3 mb-0">
        <div class="d-flex align-center flex-wrap ga-3">
          <span>No pudimos cargar esta parte de la app. Revisa tu conexión a internet y recarga la página.</span>
          <v-spacer />
          <v-btn variant="text" @click="reloadPage">Recargar</v-btn>
        </div>
      </v-alert>

      <!-- Aviso de suscripción: prueba por vencer, pago vencido o cuenta bloqueada -->
      <v-alert
        v-if="showShell && subscriptionNotice"
        :type="subscriptionAlertType"
        variant="tonal"
        density="compact"
        class="ma-3 mb-0"
      >
        {{ subscriptionNotice }}
      </v-alert>

      <!-- Alerta de la resolución de facturación: rango por agotarse o
           vencer. El umbral lo calcula el backend según el ritmo del local. -->
      <v-alert
        v-if="showShell && resolutionNotice"
        :type="resolutionBlocking ? 'error' : 'warning'"
        variant="tonal"
        density="compact"
        class="ma-3 mb-0"
        closable
      >
        {{ resolutionNotice }}
      </v-alert>

      <router-view :key="route.fullPath" />
    </v-main>

    <!-- Ley 1581: prior, express and informed authorization. Nothing behind
         it can be used until the user accepts or signs out. -->
    <v-dialog :model-value="showPrivacyDialog" persistent max-width="520" scrollable>
      <v-card>
        <v-card-title class="pt-5 px-6">Política de privacidad</v-card-title>
        <v-card-text class="px-6">
          <p class="mb-3">
            Para seguir usando {{ APP_NAME }} necesitamos tu autorización para tratar tus datos personales: tu nombre,
            correo o usuario, teléfono y los datos de tus sesiones. Los usamos para darte acceso, proteger tu cuenta y
            prestarle el servicio a tu negocio, nunca para publicidad.
          </p>
          <p class="mb-4">
            En la política está qué datos tratamos, con quién los compartimos y cómo puedes consultarlos, corregirlos o
            pedir que los eliminemos.
          </p>
          <a :href="privacyHref" target="_blank" rel="noopener" class="text-primary">
            Leer la política de privacidad{{ privacyVersion ? ` (versión ${privacyVersion})` : '' }}
          </a>
          <v-checkbox
            v-model="privacyChecked"
            label="Leí y acepto la política de privacidad y tratamiento de datos personales"
            color="primary"
            hide-details
            class="mt-4"
          />
          <v-alert v-if="privacyError" type="error" variant="tonal" density="compact" class="mt-3" :text="privacyError" />
        </v-card-text>
        <v-card-actions class="flex-wrap ga-2 px-6 pb-5">
          <v-btn variant="text" :disabled="acceptingPrivacy" @click="logout">Cerrar sesión</v-btn>
          <v-spacer />
          <v-btn
            color="primary"
            variant="flat"
            :disabled="!privacyChecked"
            :loading="acceptingPrivacy"
            @click="acceptPrivacy"
          >
            Aceptar y continuar
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Loading overlay -->
    <v-overlay v-model="loading" persistent class="align-center justify-center">
      <div class="text-center">
        <v-progress-circular color="primary" indeterminate size="64" />
        <p class="text-body-2 text-white mt-3">Cerrando sesión...</p>
      </div>
    </v-overlay>
    <TicketSendPrompt />
  </v-app>
</template>

<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import PrinterSettingsButton from './components/PrinterSettingsButton.vue'
import TicketSendPrompt from './components/TicketSendPrompt.vue'
import invoicingService from './services/invoicingService'
import { useAuthStore } from './stores/auth'
import { effectiveFeatures, type Feature } from './types/auth'
import { APP_ICON, APP_NAME } from './utils/branding'
import { errorMessage } from './utils/errors'
import { PASSWORD_CHANGE_REQUIRED_EVENT, SUBSCRIPTION_BLOCKED_EVENT, TWO_FACTOR_REQUIRED_EVENT } from './services/api'
import { PAGE_LOAD_FAILED_EVENT } from './router'
import type { MenuItem } from './types'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const loading = ref<boolean>(false)

// On phones and small tablets a fixed 280px menu leaves no room for the
// page: it becomes a drawer opened from the app bar.
const { smAndDown } = useDisplay()
const drawer = ref(!smAndDown.value)
watch(smAndDown, small => { drawer.value = !small })
watch(() => route.fullPath, () => {
  if (smAndDown.value) drawer.value = false
})

// Usar computed del store directamente
const isAuthenticated = computed(() => authStore.isAuthenticated)
const currentUser = computed(() => authStore.user)
// Public pages (login, reset password, the privacy policy, the terms) render bare.
const showShell = computed(() => isAuthenticated.value && route.meta.requiresAuth === true)
const isAdmin = computed(() => authStore.isAdmin)
const isSuperAdmin = computed(() => currentUser.value?.role === 'super_admin')
// Company of the logged-in session (multi-tenant backend).
const companyName = computed(() =>
  isSuperAdmin.value ? 'Plataforma' : (currentUser.value?.company?.name || APP_NAME)
)

// --- Aviso de suscripción ---
const subscriptionStatus = computed(() => currentUser.value?.company?.subscription?.status)

const subscriptionNotice = computed(() => {
  if (isSuperAdmin.value) return null
  if (authStore.readOnlyMessage) return authStore.readOnlyMessage

  const subscription = currentUser.value?.company?.subscription
  if (!subscription || subscription.status === 'active') return null

  return subscription.notice
})

const subscriptionAlertType = computed(() => {
  if (authStore.isReadOnly) return 'error'
  if (subscriptionStatus.value === 'grace') return 'warning'
  return 'info'
})

// El backend responde 402 cuando la cuenta quedó en solo lectura: se marca
// en el store para que además desaparezcan las acciones que escriben.
const onSubscriptionBlocked = (event: Event) => {
  authStore.markBlocked((event as CustomEvent).detail)
}

// The page's code did not load even after reloading on its own (router):
// the alert stays until a navigation succeeds.
const pageLoadFailed = ref(false)
const onPageLoadFailed = () => { pageLoadFailed.value = true }
watch(() => route.fullPath, () => { pageLoadFailed.value = false })
const reloadPage = () => window.location.reload()

// El backend cerró el panel porque la cuenta de plataforma no tiene su
// segundo factor (p. ej. se activó la exigencia con la sesión abierta).
const onTwoFactorRequired = async () => {
  await authStore.getCurrentUser()
  router.push('/plataforma/seguridad')
}

// A session whose stored user predates the temporary password: /auth/me
// brings the flag, and the router keeps it on the step that changes it.
const onPasswordChangeRequired = async () => {
  await authStore.getCurrentUser()
  router.push('/cambiar-contrasena')
}

const MENU_GROUPS = ['Operación', 'Catálogo', 'Administración', 'Plataforma']

const allMenuItems: MenuItem[] = [
  { title: 'Inicio', icon: 'mdi-view-dashboard', route: '/dashboard', feature: 'reports', group: 'Operación' },
  { title: 'Pedidos', icon: 'mdi-receipt-text', route: '/pedidos', feature: 'orders', group: 'Operación' },
  { title: 'Taller', icon: 'mdi-car-wrench', route: '/taller', feature: 'workshop', group: 'Operación' },
  { title: 'Ventas', icon: 'mdi-cash-register', route: '/ventas', feature: 'reports', group: 'Operación' },
  { title: 'Mesas', icon: 'mdi-table-chair', route: '/mesas', feature: 'orders', group: 'Operación', tables: true },
  { title: 'Plano del salón', icon: 'mdi-floor-plan', route: '/plano', feature: 'orders', group: 'Operación', tables: true },
  { title: 'Menú', icon: 'mdi-book-open-variant', route: '/menu', feature: 'menu', group: 'Catálogo' },
  { title: 'Categorías', icon: 'mdi-shape', route: '/categorias', feature: 'menu', group: 'Catálogo' },
  { title: 'Productos', icon: 'mdi-package-variant', route: '/productos-base', feature: 'inventory', group: 'Catálogo' },
  { title: 'Recetas', icon: 'mdi-food-variant', route: '/recetas', feature: 'recipes', group: 'Catálogo' },
  { title: 'Kardex', icon: 'mdi-clipboard-text-clock', route: '/kardex', feature: 'inventory', group: 'Catálogo' },
  { title: 'Consignación', icon: 'mdi-handshake-outline', route: '/consignacion', feature: 'consignment', group: 'Catálogo' },
  { title: 'Variantes', icon: 'mdi-tag-multiple', route: '/tipos-producto', requiresAdmin: true, feature: 'menu', group: 'Catálogo' },
  { title: 'Facturación automática', icon: 'mdi-calendar-sync', route: '/facturacion-automatica', feature: 'recurring_billing', group: 'Operación' },
  { title: 'Cartera', icon: 'mdi-wallet', route: '/cartera', feature: ['customers', 'recurring_billing'], group: 'Operación' },
  // Informes on its movement, in a section that never folds: inside Administración nobody found it.
  {
    title: 'Contabilidad',
    icon: 'mdi-calculator-variant',
    route: '/informes?informe=movimiento-contable',
    exact: true,
    feature: 'reports',
    requiresAccounting: true,
    group: 'Operación',
  },
  { title: 'Clientes', icon: 'mdi-account-multiple', route: '/clientes', feature: 'customers', group: 'Administración' },
  // In the section that folds: with every module the fixed ones must fit at 700 px, and Inicio links to it.
  { title: 'Reservas', icon: 'mdi-calendar-check', route: '/reservas', feature: 'reservations', group: 'Administración' },
  { title: 'Gastos', icon: 'mdi-cash-multiple', route: '/gastos', feature: 'expenses', group: 'Administración' },
  { title: 'Informes', icon: 'mdi-file-chart-outline', route: '/informes', exact: true, feature: 'reports', group: 'Administración' },
  { title: 'Finanzas', icon: 'mdi-finance', route: '/finanzas', requiresAdmin: true, group: 'Administración' },
  { title: 'Empleados', icon: 'mdi-account-cog', route: '/empleados', requiresAdmin: true, group: 'Administración' },
  { title: 'Configuración', icon: 'mdi-cog', route: '/configuracion', requiresAdmin: true, group: 'Administración' },
  { title: 'Empresas', icon: 'mdi-domain', route: '/plataforma', exact: true, superAdminOnly: true, group: 'Plataforma' },
  { title: 'Cobros', icon: 'mdi-cash-clock', route: '/plataforma/cobros', superAdminOnly: true, group: 'Plataforma' },
  // The tenant's two modules, in the tenant's order, with the detail of those charges (12.1).
  { title: 'Facturación automática', icon: 'mdi-calendar-sync', route: '/plataforma/facturacion-automatica', superAdminOnly: true, group: 'Plataforma' },
  { title: 'Cartera', icon: 'mdi-wallet', route: '/plataforma/cartera', superAdminOnly: true, group: 'Plataforma' },
  { title: 'Vendedores', icon: 'mdi-account-tie', route: '/plataforma/vendedores', superAdminOnly: true, group: 'Plataforma' },
  { title: 'Ventas', icon: 'mdi-chart-line', route: '/plataforma/ventas', superAdminOnly: true, group: 'Plataforma' },
  { title: 'Seguridad', icon: 'mdi-shield-key', route: '/plataforma/seguridad', superAdminOnly: true, group: 'Plataforma' },
]

const availableMenuItems = computed((): MenuItem[] => {
  // Platform staff only sees the platform panel.
  if (isSuperAdmin.value) {
    return allMenuItems.filter((item: MenuItem) => item.superAdminOnly)
  }

  const features = effectiveFeatures(currentUser.value)

  return allMenuItems.filter((item: MenuItem) => {
    if (item.superAdminOnly) {
      return false
    }
    if (item.requiresAdmin && !isAdmin.value) {
      return false
    }
    if (item.requiresAccounting && !authStore.canUseAccounting) {
      return false
    }
    // Presentation: a shop that takes orders by customer has no floor to show.
    if (item.tables && authStore.orderMode === 'customers') {
      return false
    }
    // La verificación aplica también al admin: sus funciones ya vienen
    // limitadas a los módulos que su empresa tiene contratados.
    if (item.feature) {
      return [item.feature].flat().some(feature => features.includes(feature as Feature))
    }
    return true
  })
})

// A single visible section needs no heading (employees with one area, platform staff).
const menuGroups = computed(() =>
  MENU_GROUPS
    .map(title => ({ title, items: availableMenuItems.value.filter(item => item.group === title) }))
    .filter(group => group.items.length > 0)
)

// Operación and Catálogo (orders, kardex) are the daily work and never hide.
// Only the management section folds, so the fixed ones fit at 700px of height.
const COLLAPSIBLE_GROUP = 'Administración'
const isCollapsible = (group: string): boolean =>
  menuGroups.value.length > 1 && group === COLLAPSIBLE_GROUP

const openedGroups = ref<string[]>([])

// Contabilidad is Informes with a query: the full path names the item first.
const currentItem = (items: MenuItem[]): MenuItem | undefined =>
  items.find(item => item.route === route.fullPath) ?? items.find(item => item.route === route.path)

// La sección de la página actual se abre sola (al entrar por URL o al
// navegar), así el ítem activo nunca queda escondido.
watch(
  [() => route.fullPath, menuGroups],
  () => {
    const current = currentItem(availableMenuItems.value)
    if (current?.group && isCollapsible(current.group)) {
      openedGroups.value = [current.group]
    }
  },
  { immediate: true },
)

const userInitials = computed((): string => {
  const words = (currentUser.value?.name || 'Usuario').trim().split(/\s+/)
  return words.slice(0, 2).map(word => word.charAt(0).toUpperCase()).join('')
})

const roleLabel = computed((): string | null => {
  if (isSuperAdmin.value) return 'Plataforma'
  if (currentUser.value?.role === 'admin') return 'Admin'
  return null
})

// Among the user's own items first: without the grant, Informes with the movement's query is still Informes.
const pageTitle = computed((): string => (currentItem(availableMenuItems.value) ?? currentItem(allMenuItems))?.title || APP_NAME)

const logout = async (): Promise<void> => {
  loading.value = true
  try {
    await authStore.logout()
    
    // Redirigir
    await router.push('/login')
    
  } catch (error) {
    console.error('Error during logout:', error)
    // El store ya maneja la limpieza en caso de error
    await router.push('/login')
  } finally {
    loading.value = false
  }
}

// --- Privacy policy acceptance ---
const showPrivacyDialog = computed(() => showShell.value && authStore.mustAcceptPrivacy)
const privacyVersion = computed(() => currentUser.value?.privacy?.version)
const privacyHref = router.resolve('/privacidad').href
const privacyChecked = ref(false)
const acceptingPrivacy = ref(false)
const privacyError = ref('')

// Another user may sign in on the same tab: the box always starts unchecked.
watch(showPrivacyDialog, visible => {
  if (visible) {
    privacyChecked.value = false
    privacyError.value = ''
  }
})

const acceptPrivacy = async (): Promise<void> => {
  acceptingPrivacy.value = true
  privacyError.value = ''
  try {
    await authStore.acceptPrivacy()
  } catch (error) {
    privacyError.value = errorMessage(error, 'No fue posible guardar tu aceptación. Inténtalo de nuevo.')
  } finally {
    acceptingPrivacy.value = false
  }
}

// Alerta del rango de la resolución de facturación (calculada en el backend).
const resolutionNotice = ref<string | null>(null)
const resolutionBlocking = ref(false)
let resolutionCheckedAt = 0
const RESOLUTION_CHECK_INTERVAL_MS = 10 * 60 * 1000

const checkResolutionStatus = async (force = false) => {
  if (!authStore.isAuthenticated || authStore.user?.role === 'super_admin' || authStore.mustChangePassword) return
  if (!force && Date.now() - resolutionCheckedAt < RESOLUTION_CHECK_INTERVAL_MS) return
  resolutionCheckedAt = Date.now()
  try {
    const status = await invoicingService.status()
    resolutionNotice.value = status.warning ? status.message ?? null : null
    resolutionBlocking.value = !!status.blocking
  } catch {
    // Sin permisos o sin red: la alerta simplemente no se muestra.
  }
}

// Al navegar se re-verifica como máximo cada 10 minutos: quien pasa el día
// en la web se entera el mismo día en que el rango entra en zona de alerta.
watch(() => route.fullPath, () => checkResolutionStatus())

onMounted(() => {
  // Inicializar el store con datos del localStorage
  authStore.initializeAuth()
  // Then what was granted since that session was stored, without waiting for it.
  authStore.refreshUser()
  window.addEventListener(SUBSCRIPTION_BLOCKED_EVENT, onSubscriptionBlocked)
  window.addEventListener(TWO_FACTOR_REQUIRED_EVENT, onTwoFactorRequired)
  window.addEventListener(PASSWORD_CHANGE_REQUIRED_EVENT, onPasswordChangeRequired)
  window.addEventListener(PAGE_LOAD_FAILED_EVENT, onPageLoadFailed)
  checkResolutionStatus()
})

onUnmounted(() => {
  window.removeEventListener(SUBSCRIPTION_BLOCKED_EVENT, onSubscriptionBlocked)
  window.removeEventListener(TWO_FACTOR_REQUIRED_EVENT, onTwoFactorRequired)
  window.removeEventListener(PASSWORD_CHANGE_REQUIRED_EVENT, onPasswordChangeRequired)
  window.removeEventListener(PAGE_LOAD_FAILED_EVENT, onPageLoadFailed)
})
</script>

<style scoped>
/* Vuetify's nav list leaves 4px between items: with every module (Reservas,
   Taller and Consignación included) the whole menu must still fit at 900px,
   and each item keeps its 30px. The section titles (one overline line) take
   24px, not 32, and the lists add no space of their own on top. */
.v-navigation-drawer .v-list--nav .v-list-item:not(:only-child) {
  margin-bottom: 1px;
}
.v-navigation-drawer .v-list--nav {
  padding-top: 0;
}
.v-navigation-drawer .v-list--nav .v-list-subheader {
  min-height: 24px;
}
.v-list-item--active::before {
  content: '';
  position: absolute;
  inset-block: 8px;
  inset-inline-start: 0;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: rgb(var(--v-theme-chrome-indicator));
}

.rotating {
  animation: rotate 1s linear infinite;
}

@keyframes rotate {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>