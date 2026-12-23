import api from './api'
import type { PageQuery, PaginatedResponse } from '@/types/api'

/**
 * Taller (module `workshop`): vehicles by plate, work orders (OT) from the
 * reception to the delivery, and each vehicle's history. The parts and
 * labour of a work order are an ordinary order (`work_order_id`), charged
 * in Pedidos.
 */

export type WorkOrderStatus = 'received' | 'diagnosis' | 'waiting_approval' | 'in_progress' | 'ready' | 'delivered' | 'cancelled'
export type InspectionResult = 'ok' | 'check' | 'replace'

export const WORK_ORDER_STATUSES: WorkOrderStatus[] = ['received', 'diagnosis', 'waiting_approval', 'in_progress', 'ready', 'delivered', 'cancelled']
export const OPEN_STATUSES: WorkOrderStatus[] = ['received', 'diagnosis', 'waiting_approval', 'in_progress', 'ready']

export const WORK_ORDER_STATUS_LABELS: Record<WorkOrderStatus, string> = {
  received: 'Recibido',
  diagnosis: 'En diagnóstico',
  waiting_approval: 'Esperando aprobación',
  in_progress: 'En reparación',
  ready: 'Listo para entregar',
  delivered: 'Entregado',
  cancelled: 'Cancelada',
}

export const WORK_ORDER_STATUS_COLORS: Record<WorkOrderStatus, string> = {
  received: 'info',
  diagnosis: 'secondary',
  waiting_approval: 'warning',
  in_progress: 'primary',
  ready: 'success',
  delivered: 'grey',
  cancelled: 'error',
}

export const INSPECTION_LABELS: Record<InspectionResult, string> = { ok: 'Bien', check: 'Revisar', replace: 'Cambiar' }
export const INSPECTION_COLORS: Record<InspectionResult, string> = { ok: 'success', check: 'warning', replace: 'error' }

export const FUEL_LEVELS = ['E', '1/4', '1/2', '3/4', 'F'] as const
export const FUEL_LABELS: Record<string, string> = { E: 'Vacío', '1/4': '1/4', '1/2': '1/2', '3/4': '3/4', F: 'Lleno' }
export const FUELS = ['Gasolina', 'Diésel', 'Gas', 'Híbrido', 'Eléctrico']

export interface VehicleOwner {
  id: number
  name: string
  document_number?: string | null
  phone?: string | null
}

/** What to suggest to the owner; `overdue`: already past. */
export interface VehicleAlert {
  type: 'soat' | 'oil'
  overdue: boolean
  message: string
}

export interface Vehicle {
  id: number
  plate: string
  brand: string | null
  model: string | null
  year: number | null
  color: string | null
  vin: string | null
  engine: string | null
  fuel: string | null
  odometer: number | null
  /** yyyy-mm-dd */
  soat_expires_at: string | null
  /** The reading its next oil change is due at. */
  next_oil_change_km: number | null
  alerts: VehicleAlert[]
  notes: string | null
  /** "Mazda 3 2019" */
  description: string
  customer: VehicleOwner | null
}

export type VehicleFields = Pick<Vehicle, 'brand' | 'model' | 'year' | 'color' | 'vin' | 'engine' | 'fuel' | 'soat_expires_at' | 'next_oil_change_km' | 'notes'>

export interface ReceivedItem {
  label: string
  present: boolean
}

export interface InspectionPoint {
  label: string
  result: InspectionResult | null
  note?: string | null
}

export interface WorkOrderSummary {
  id: number
  number: number
  /** "OT-0007" */
  code: string
  status: WorkOrderStatus
  status_label: string
  plate: string | null
  vehicle: string | null
  vehicle_id: number
  customer: { id: number; name: string } | null
  odometer: number | null
  reported_problem: string
  mechanic: { id: number; name: string } | null
  promised_at: string | null
  delivered_at: string | null
  created_at: string | null
  /** Its accounts not cancelled: what they add up to and what came in. */
  total: number
  paid: number
}

export interface WorkOrderAccount {
  id: number
  number: number | null
  status: string
  payment_status: string
  total: number
  paid: number
  created_at: string | null
  items: { name: string; quantity: number; unit: string | null; total: number }[]
}

export interface WorkOrder extends WorkOrderSummary {
  vehicle_data: Vehicle | null
  fuel_level: string | null
  condition_notes: string | null
  received_items: ReceivedItem[]
  inspection: InspectionPoint[]
  diagnosis: string | null
  notes: string | null
  created_by: string | null
  customer_data: {
    id: number
    name: string
    document_type: string | null
    document_number: string | null
    phone: string | null
    email: string | null
  } | null
  accounts: WorkOrderAccount[]
}

export interface VehicleHistory extends Vehicle {
  work_orders: WorkOrder[]
}

export interface Reception {
  plate: string
  customer_id: number | null
  vehicle: Partial<VehicleFields>
  odometer: number | null
  fuel_level: string | null
  reported_problem: string
  condition_notes: string | null
  received_items: ReceivedItem[]
  promised_at: string | null
  mechanic_id: number | null
  notes: string | null
  confirm_odometer?: boolean
}

export type WorkOrderChanges = Partial<Pick<WorkOrder, 'fuel_level' | 'reported_problem' | 'condition_notes' | 'received_items' | 'inspection' | 'diagnosis' | 'notes' | 'promised_at'>> & {
  odometer?: number | null
  mechanic_id?: number | null
  customer_id?: number
  confirm_odometer?: boolean
}

export interface Checklists {
  received: string[]
  inspection: string[]
}

export interface WorkOrderFilters {
  open?: boolean
  status?: WorkOrderStatus | null
  q?: string
  vehicle_id?: number
  customer_id?: number
  mechanic_id?: number | null
}

// Laravel's `boolean` rule takes 1, not the "true" a query string would carry.
const clean = (params: object) =>
  Object.fromEntries(
    Object.entries(params)
      .filter(([, value]) => value !== null && value !== undefined && value !== '' && value !== false)
      .map(([key, value]) => [key, value === true ? 1 : value]),
  )

export const workshopService = {
  async workOrders(query: PageQuery & WorkOrderFilters): Promise<PaginatedResponse<WorkOrderSummary>> {
    return (await api.get('/work-orders', { params: clean(query) })).data
  },
  async workOrder(id: number): Promise<WorkOrder> {
    return (await api.get(`/work-orders/${id}`)).data.data
  },
  async receive(reception: Reception): Promise<{ data: WorkOrder; message: string }> {
    return (await api.post('/work-orders', reception)).data
  },
  async update(id: number, changes: WorkOrderChanges): Promise<{ data: WorkOrder; message: string }> {
    return (await api.put(`/work-orders/${id}`, changes)).data
  },
  /** Delivering takes the reading of the next oil change, when it was done. */
  async setStatus(id: number, status: WorkOrderStatus, nextOilChangeKm: number | null = null): Promise<{ data: WorkOrder; message: string }> {
    return (await api.post(`/work-orders/${id}/status`, { status, ...(nextOilChangeKm ? { next_oil_change_km: nextOilChangeKm } : {}) })).data
  },

  async vehicles(query: PageQuery & { q?: string; customer_id?: number; alerts?: boolean }): Promise<PaginatedResponse<Vehicle>> {
    return (await api.get('/vehicles', { params: clean(query) })).data
  },
  /** The vehicle with that plate ("abc-123" finds ABC123), or null. */
  async byPlate(plate: string): Promise<Vehicle | null> {
    const data: Vehicle[] = (await api.get('/vehicles', { params: { plate } })).data.data
    return data[0] ?? null
  },
  async vehicle(id: number): Promise<VehicleHistory> {
    return (await api.get(`/vehicles/${id}`)).data.data
  },
  async saveVehicle(id: number, fields: Partial<VehicleFields> & { plate: string; customer_id: number | null }): Promise<{ data: Vehicle; message: string }> {
    return (await api.put(`/vehicles/${id}`, fields)).data
  },

  async mechanics(): Promise<{ id: number; name: string }[]> {
    return (await api.get('/workshop/mechanics')).data.data
  },
  async checklists(): Promise<Checklists> {
    return (await api.get('/workshop/checklists')).data.data
  },
  async saveChecklists(lists: Checklists): Promise<{ data: Checklists; message: string }> {
    return (await api.put('/workshop/checklists', lists)).data
  },
}

/** "ABC123": how the API stores a plate. */
export const normalizePlate = (plate: string): string => plate.replace(/[^A-Za-z0-9]/g, '').toUpperCase()

/** 42500 → "42.500 km" */
export const kilometres = (value: number | null | undefined): string =>
  value === null || value === undefined ? '—' : `${value.toLocaleString('es-CO')} km`
