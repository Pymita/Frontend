import axios from 'axios'
import type { ApiRequestConfig } from '../types'

// Crear instancia de Axios con configuración base
const config: ApiRequestConfig = {
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8001/api',
  // Holgado a propósito: el backend de staging (Render gratuito) se duerme
  // y su arranque en frío tarda 30-50s; 10s mataba la primera petición.
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
}

const api = axios.create(config)

/**
 * Plataforma's Facturación automática and Cartera call the tenant's endpoints
 * as the platform's billing company: the router turns this on for their
 * routes only, and the API accepts the header only from a platform account
 * and only on those modules' endpoints (DEVELOPMENT.md 12.1, 6).
 */
export const PLATFORM_BILLING_HEADER = 'X-Platform-Billing'
let platformBilling = false
export const setPlatformBilling = (on: boolean): void => {
  platformBilling = on
}

// Interceptor para agregar token de autenticación
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('auth_token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    // The panel's own endpoints (/platform/*) never run as a company.
    if (platformBilling && !config.url?.startsWith('/platform/')) {
      config.headers[PLATFORM_BILLING_HEADER] = '1'
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// Interceptor para manejar respuestas y errores
// Evento global para que la app muestre el bloqueo por suscripción.
export const SUBSCRIPTION_BLOCKED_EVENT = 'subscription-blocked'
export const TWO_FACTOR_REQUIRED_EVENT = 'two-factor-required'
export const PASSWORD_CHANGE_REQUIRED_EVENT = 'password-change-required'

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    // A download (responseType 'blob') gets its error as a Blob too: read it
    // back so errorMessage() shows the API's message.
    const data = error.response?.data
    if (data instanceof Blob && data.type.includes('json')) {
      try {
        error.response.data = JSON.parse(await data.text())
      } catch {
        // Not JSON after all: the caller's fallback message applies.
      }
    }

    // 402: suscripción suspendida, la cuenta quedó en solo lectura.
    if (error.response?.status === 402) {
      window.dispatchEvent(
        new CustomEvent(SUBSCRIPTION_BLOCKED_EVENT, {
          detail: error.response.data?.message,
        }),
      )
    }

    if (error.response?.status === 401) {
      // Token inválido o expirado
      localStorage.removeItem('auth_token')
      localStorage.removeItem('user_data')
      // BASE_URL: en GitHub Pages la app vive bajo /Frontend/, no en la raíz.
      const loginPath = `${import.meta.env.BASE_URL}login`
      if (window.location.pathname !== loginPath) {
        window.location.href = loginPath
      }
    }

    // La cuenta de plataforma sin segundo factor: solo puede configurarlo.
    if (error.response?.status === 403 && error.response.data?.two_factor_setup_required) {
      window.dispatchEvent(new CustomEvent(TWO_FACTOR_REQUIRED_EVENT))
    }

    // La sesión entró con una contraseña temporal que la plataforma dictó.
    if (error.response?.status === 403 && error.response.data?.password_change_required) {
      window.dispatchEvent(new CustomEvent(PASSWORD_CHANGE_REQUIRED_EVENT))
    }
    return Promise.reject(error)
  }
)

export default api
