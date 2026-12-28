import api from './api'

/** Resolución de facturación DIAN de la empresa (rango autorizado). */
export interface InvoicingResolution {
  invoicing_resolution: string | null
  resolution_date: string | null
  invoice_prefix: string | null
  range_from: number | null
  range_to: number | null
  current_sequence: number | null
  valid_until: string | null
  validity_months: number | null
}

export interface ResolutionPayload {
  invoicing_resolution: string
  resolution_date?: string | null
  invoice_prefix?: string | null
  range_from: number
  range_to: number
  start_number?: number | null
  valid_until?: string | null
  validity_months?: number | null
}

/**
 * Estado del rango: la alerta se calcula en el backend según el ritmo de
 * ventas del local (umbral chico para un local chico, grande para uno grande).
 */
export interface ResolutionStatus {
  configured: boolean
  remaining?: number
  threshold?: number
  daily_average?: number
  expires_in_days?: number | null
  warning: boolean
  blocking?: boolean
  message?: string | null
}

export type ElectronicInvoicingMode = 'Test' | 'Habilitation' | 'Production'

/**
 * La organización de Aliaddo de la empresa (facturación electrónica). El token
 * solo se escribe: el API nunca lo devuelve, solo dice si hay uno guardado.
 */
export interface ElectronicInvoicingSettings {
  provider: 'aliaddo'
  mode: ElectronicInvoicingMode
  test_set_id: string | null
  has_token: boolean
  enabled: boolean
  /** Última prueba de conexión correcta con el token, ambiente y set guardados */
  checked_at: string | null
  portal_url: string
}

export interface ElectronicInvoicingPayload {
  mode: ElectronicInvoicingMode
  test_set_id?: string | null
  /** Vacío conserva el guardado */
  token?: string
  clear_token?: boolean
  enabled: boolean
}

export interface DianResolution {
  key: string
  prefix: string
  number: string
  range_from: number
  range_to: number
  valid_from: string | null
  valid_until: string | null
}

/**
 * Segundo emisor: a natural person not obligated to invoice who sells their
 * own products in this company, with a cuenta de cobro under their name.
 */
export interface SaleIssuer {
  id: number
  name: string
  document_type: 'CC' | 'CE'
  document_number: string
  address: string | null
  city: string | null
  phone: string | null
  /** Of their cuentas de cobro: "MR" numbers MR-1, MR-2… */
  prefix: string
  last_number: number
  active: boolean
  declared_at: string | null
  declared_by: string | null
  products: { id: number; name: string }[]
  /** What they sold here this year */
  year_sales: number
}

export interface SaleIssuerPayload {
  name: string
  document_type: 'CC' | 'CE'
  document_number: string
  address?: string | null
  city?: string | null
  phone?: string | null
  prefix: string
  active?: boolean
  /** Required to create one: the admin declares the person is not obligated to invoice */
  declared?: boolean
}

interface ApiEnvelope<T> {
  data: T
  message?: string
}

class InvoicingService {
  async resolution(): Promise<InvoicingResolution> {
    const response = await api.get<ApiEnvelope<InvoicingResolution>>('/invoicing/resolution')
    return response.data.data
  }

  async saveResolution(payload: ResolutionPayload): Promise<InvoicingResolution> {
    const response = await api.put<ApiEnvelope<InvoicingResolution>>('/invoicing/resolution', payload)
    return response.data.data
  }

  async electronic(): Promise<ElectronicInvoicingSettings> {
    const response = await api.get<ApiEnvelope<ElectronicInvoicingSettings>>('/invoicing/electronic')
    return response.data.data
  }

  async saveElectronic(payload: ElectronicInvoicingPayload): Promise<{ settings: ElectronicInvoicingSettings; message: string }> {
    const response = await api.put<ApiEnvelope<ElectronicInvoicingSettings>>('/invoicing/electronic', payload)
    return { settings: response.data.data, message: response.data.message ?? '' }
  }

  /** Prueba el token guardado: Aliaddo responde con las resoluciones de la organización. */
  async checkElectronic(): Promise<{ settings: ElectronicInvoicingSettings & { resolutions: DianResolution[] }; message: string }> {
    const response = await api.post<ApiEnvelope<ElectronicInvoicingSettings & { resolutions: DianResolution[] }>>('/invoicing/electronic/check')
    return { settings: response.data.data, message: response.data.message ?? '' }
  }

  async issuers(): Promise<SaleIssuer[]> {
    const response = await api.get<ApiEnvelope<SaleIssuer[]>>('/invoicing/issuers')
    return response.data.data
  }

  async saveIssuer(id: number | null, payload: SaleIssuerPayload): Promise<{ issuers: SaleIssuer[]; message: string }> {
    const response = id
      ? await api.put<ApiEnvelope<SaleIssuer[]>>(`/invoicing/issuers/${id}`, payload)
      : await api.post<ApiEnvelope<SaleIssuer[]>>('/invoicing/issuers', payload)
    return { issuers: response.data.data, message: response.data.message ?? '' }
  }

  /** Leaves the issuer with exactly these products. */
  async saveIssuerProducts(id: number, productIds: number[]): Promise<{ issuers: SaleIssuer[]; message: string }> {
    const response = await api.put<ApiEnvelope<SaleIssuer[]>>(`/invoicing/issuers/${id}/products`, { product_ids: productIds })
    return { issuers: response.data.data, message: response.data.message ?? '' }
  }

  async status(): Promise<ResolutionStatus> {
    const response = await api.get<ApiEnvelope<ResolutionStatus>>('/invoicing/resolution-status')
    return response.data.data
  }
}

export default new InvoicingService()
