import api from './api'

/**
 * Consignación (module `consignment`): suppliers' merchandise the business
 * sells and pays for only once sold. Mirrors ConsignmentController.
 */

export type SettlementStatus = 'pending' | 'paid' | 'cancelled'

export const SETTLEMENT_STATUS_LABELS: Record<SettlementStatus, string> = {
  pending: 'Por pagar',
  paid: 'Pagada',
  cancelled: 'Anulada',
}

export const SETTLEMENT_STATUS_COLORS: Record<SettlementStatus, string> = {
  pending: 'warning',
  paid: 'success',
  cancelled: 'grey',
}

export interface SettlementSummary {
  id: number
  number: number
  /** LQ-n */
  label: string
  cut_off: string
  total: number
  status: SettlementStatus
  paid_at: string | null
  created_at: string | null
}

/** A product's figures in a liquidación (or in what is pending): what left, what came back, and what is owed. */
export interface SettlementLine {
  product_id: number
  product: string
  unit: string | null
  out_quantity: number
  back_quantity: number
  quantity: number
  value: number
}

export interface ConsignorParty {
  id: number
  name: string
  document_type?: string | null
  document_number: string | null
  verification_digit: string | null
  phone: string | null
  email?: string | null
  address?: string | null
}

export interface Settlement extends SettlementSummary {
  supplier: ConsignorParty | null
  lines: SettlementLine[]
  notes: string | null
  payment_note: string | null
  user: string | null
  paid_by: string | null
  cancelled_at: string | null
}

/** A supplier with merchandise in consignment (Consignación's list). */
export interface Consignor {
  id: number
  name: string
  document_number: string | null
  verification_digit: string | null
  phone: string | null
  products_count: number
  units: number
  stock_value: number
  pending_value: number
  pending_since: string | null
  unpaid_total: number
  last_settlement: SettlementSummary | null
}

export interface ConsignedProduct {
  id: number
  name: string
  sku: string | null
  unit: string | null
  active: boolean
  stock: number
  /** The agreed price: the average its units came in at. */
  unit_cost: number
  stock_value: number
  sale_price: number
  pending_quantity: number
  pending_value: number
  consigned_at: string | null
}

/** An ECS (entrada) or DCS (devolución) with its lines. */
export interface ConsignmentDocument {
  batch: string | null
  code: 'ECS' | 'DCS'
  name: string
  moved_at: string
  reference: string | null
  notes: string | null
  user: string | null
  quantity: number
  value: number
  lines: { product: string; quantity: number; unit_cost: number; value: number }[]
}

export interface ConsignorDetail {
  supplier: ConsignorParty
  products: ConsignedProduct[]
  pending: SettlementLine[]
  pending_value: number
  documents: ConsignmentDocument[]
  settlements: SettlementSummary[]
}

export interface ConsignmentLine {
  product_id: number
  quantity: number
  /** Only an entry: the price agreed with the supplier for each unit. */
  unit_cost?: number
}

export interface ConsignmentDocumentPayload {
  supplier_id: number
  reference?: string | null
  moved_at?: string | null
  notes?: string | null
  items: ConsignmentLine[]
}

/** A product an entry or a return can name, with whose it is. */
export interface ConsignableProduct {
  id: number
  name: string
  sku: string | null
  unit: string | null
  stock: number
  unit_cost: number
  consignor_id: number | null
}

export const consignmentService = {
  async consignors(): Promise<Consignor[]> {
    return (await api.get('/consignment')).data.data
  },

  async products(): Promise<ConsignableProduct[]> {
    return (await api.get('/consignment/products')).data.data
  },

  async consignor(supplierId: number): Promise<ConsignorDetail> {
    return (await api.get(`/consignment/suppliers/${supplierId}`)).data.data
  },

  async preview(supplierId: number, cutOff: string): Promise<{ lines: SettlementLine[]; total: number }> {
    return (await api.get(`/consignment/suppliers/${supplierId}/preview`, { params: { cut_off: cutOff } })).data.data
  },

  async receive(payload: ConsignmentDocumentPayload): Promise<string> {
    return (await api.post('/consignment/receipts', payload)).data.message
  },

  async giveBack(payload: ConsignmentDocumentPayload): Promise<string> {
    return (await api.post('/consignment/returns', payload)).data.message
  },

  async release(productId: number): Promise<string> {
    return (await api.delete(`/consignment/products/${productId}`)).data.message
  },

  async settle(supplierId: number, cutOff: string, notes: string | null): Promise<{ data: Settlement; message: string }> {
    return (await api.post('/consignment/settlements', { supplier_id: supplierId, cut_off: cutOff, notes })).data
  },

  async settlement(id: number): Promise<Settlement> {
    return (await api.get(`/consignment/settlements/${id}`)).data.data
  },

  async pay(id: number, paidAt: string, paymentNote: string | null): Promise<{ data: Settlement; message: string }> {
    return (await api.post(`/consignment/settlements/${id}/pay`, { paid_at: paidAt, payment_note: paymentNote })).data
  },

  async cancel(id: number): Promise<{ data: Settlement; message: string }> {
    return (await api.post(`/consignment/settlements/${id}/cancel`)).data
  },
}
