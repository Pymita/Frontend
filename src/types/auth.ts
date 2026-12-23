/**
 * Tipos relacionados con autenticación y usuarios
 */

export type UserRole = 'super_admin' | 'admin' | 'employee'

/** Funciones que se pueden habilitar por empleado (espejo de User::FEATURES del backend) */
export type Feature =
  | 'orders'
  | 'menu'
  | 'inventory'
  | 'recipes'
  | 'time_billing'
  | 'customers'
  | 'expenses'
  | 'reports'
  | 'recurring_billing'
  | 'reservations'
  | 'workshop'
  | 'consignment'

export const ALL_FEATURES: Feature[] = [
  'orders',
  'menu',
  'inventory',
  'recipes',
  'time_billing',
  'customers',
  'expenses',
  'reports',
  'recurring_billing',
  'reservations',
  'workshop',
  'consignment',
]

/** Acceso por defecto de un empleado sin permisos explícitos (espejo del backend) */
export const DEFAULT_EMPLOYEE_FEATURES: Feature[] = [
  'orders',
  'time_billing',
  'menu',
  'inventory',
  'recipes',
  'customers',
  'reports',
  'recurring_billing',
]

/** Tipo de negocio: solo siembra los módulos, no se usa para decidir en runtime */
export type BusinessType = 'restaurant' | 'billiard' | 'store' | 'recurring' | 'workshop' | 'other'

/**
 * How the company takes orders (Company::ORDER_MODES): what the screens offer,
 * never what the API accepts. Same values in mobile/src/types.
 */
export type OrderMode = 'tables' | 'customers' | 'both'

export interface CompanySubscriptionInfo {
  status: SubscriptionStatus
  /** Días que faltan para el próximo corte (0 = hoy o ya bloqueada) */
  days_until_block: number
  /** Mensaje listo para mostrar en el banner */
  notice: string | null
}

export interface CompanySummary {
  id: number
  name: string
  slug: string
  business_type?: BusinessType
  /** Módulos activos de la empresa (el backend ya los intersecta en features) */
  modules?: Feature[]
  /** Tables, customers or both (missing in sessions stored before the field: tables). */
  order_mode?: OrderMode
  /** Decimals a weighed quantity takes and shows on the screens: 2 or 3 (missing in older sessions: 2). */
  quantity_decimals?: number
  subscription?: CompanySubscriptionInfo | null
  subscription_status?: SubscriptionStatus | null
}

export type SubscriptionStatus = 'trial' | 'active' | 'grace' | 'suspended'

export interface User {
  id: number
  name: string
  /** Null for staff accounts that sign in with a username */
  email: string | null
  /** Business-owned username, unique per company (employees) */
  username?: string | null
  role: UserRole
  active: boolean
  phone?: string
  last_login_at?: string
  email_verified_at?: string
  created_at?: string
  updated_at?: string
  company?: CompanySummary | null
  features?: Feature[]
  /** "Cobrar pedidos" (missing in sessions stored before the field: the API decides). A new employee starts without it. */
  can_charge_orders?: boolean
  /** "Cambiar estado de pedidos": Pendiente → En preparación → Listo → Entregado. A new employee starts with it. */
  can_change_order_status?: boolean
  /** "Editar el kardex": corrects purchases (FC) and adjustments (AJ) registered by hand. */
  can_edit_kardex?: boolean
  /** "Contabilidad" inside Informes: configures the accounts and downloads the accounting movement (admin always). */
  can_use_accounting?: boolean
  /** "Cambiar precio en pedidos": types another price on an order's product, web and app (admin always). */
  can_change_order_prices?: boolean
  /** "Crear clientes en pedidos": "Nuevo cliente" in the waiter app's customer list (admin always). */
  can_create_customers?: boolean
  /** Verificación en dos pasos (solo la cuenta de plataforma la usa). */
  two_factor?: { enabled: boolean; setup_required: boolean }
  /** Signed in with a temporary password the platform dictated: the API answers 403 until it is changed. */
  must_change_password?: boolean
  /** Privacy policy in force and whether this user accepted it (missing in sessions older than the field). */
  privacy?: PrivacyStatus
}

export interface PrivacyStatus {
  version: string
  accepted: boolean
  accepted_at: string | null
}

/** Acceso efectivo: usa features del backend o cae al comportamiento por rol */
export function effectiveFeatures(user: Pick<User, 'role' | 'features'> | null): Feature[] {
  if (!user) return []
  if (user.features) return user.features
  return user.role === 'employee' ? DEFAULT_EMPLOYEE_FEATURES : ALL_FEATURES
}

export interface LoginCredentials {
  /** Email (admins) or business username (employees) */
  login: string
  password: string
  /** Company slug, required by the API for username logins */
  company?: string
}

export interface LoginResponse {
  message: string
  user: User
  token: string
}

/** Contraseña correcta, falta el código: el ticket se canjea con él. */
export interface TwoFactorChallenge {
  message: string
  two_factor_required: true
  challenge: string
}

export interface TwoFactorSetup {
  secret: string
  uri: string
}

export interface AuthApiResponse<T = any> {
  data: T
  message?: string
}

export interface ChangePasswordData {
  current_password: string
  password: string
  password_confirmation: string
}

export interface UpdateProfileData {
  name?: string
  email?: string
  phone?: string
}

export interface ValidationErrors {
  [field: string]: string[]
}

export interface AuthState {
  user: User | null
  token: string | null
  isAuthenticated: boolean
  isLoading: boolean
}
