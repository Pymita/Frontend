import api from './api'

/** A space a business lends (Reservas): mirrors ReservationSpace::publicPayload() / adminPayload(). */
export interface ReservationSpace {
  id: number
  name: string
  kind: string | null
  zone: string | null
  capacity: number | null
  description: string | null
  rules: string | null
  booking_unit: 'hour' | 'day'
  opens_at: string
  closes_at: string
  min_hours: number
  max_hours: number
  max_days: number
  lead_days: number
  horizon_days: number
  /** Staff only. */
  public?: boolean
  active?: boolean
}

export type ReservationStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

/** What the public calendar shows: the times and "ocupado" / "solicitado", never who. */
export interface BusySlot {
  starts_at: string
  ends_at: string
  state: 'ocupado' | 'solicitado'
}

/** What a requester reads with the code (Reservation::requesterPayload()). */
export interface RequesterReservation {
  code: string
  status: ReservationStatus
  space: string | null
  starts_at: string
  ends_at: string
  name: string | null
  guests: number | null
  event: string | null
  decision_note: string | null
  can_cancel: boolean
}

/** The staff's view of a booking or a block (Reservation::adminPayload()). */
export interface Reservation {
  id: number
  code: string
  kind: 'booking' | 'block'
  status: ReservationStatus
  source: 'public' | 'staff'
  space: { id: number; name: string; zone: string | null } | null
  starts_at: string
  ends_at: string
  name: string | null
  document_number: string | null
  phone: string | null
  email: string | null
  guests: number | null
  event: string | null
  notes: string | null
  customer: { id: number; name: string } | null
  hold_until: string | null
  decided_by: string | null
  decided_at: string | null
  decision_note: string | null
  created_at: string | null
}

/** A request or a booking: by the hour a day and two times, by the day a first and a last day. */
export interface ReservationWindow {
  space_id: number
  date: string
  end_date?: string | null
  start_time?: string | null
  end_time?: string | null
}

export interface ReservationRequest extends ReservationWindow {
  name: string
  document_number: string
  phone: string
  email?: string | null
  guests: number | null
  event: string
  notes?: string | null
  accept_privacy: boolean
}

export interface StaffReservation extends ReservationWindow {
  kind?: 'booking' | 'block'
  all_day?: boolean
  name?: string | null
  document_number?: string | null
  phone?: string | null
  email?: string | null
  guests?: number | null
  event?: string | null
  notes?: string | null
}

export type SpaceForm = Partial<Omit<ReservationSpace, 'id'>> & { name: string }

const publicBase = (code: string) => `/public/reservations/${encodeURIComponent(code)}`

export const reservationsService = {
  // --- The public page (no session) ---
  async publicPlace(code: string): Promise<{ company: { name: string }; spaces: ReservationSpace[] }> {
    return (await api.get(publicBase(code))).data.data
  },
  async availability(code: string, spaceId: number, from: string, to: string): Promise<BusySlot[]> {
    return (await api.get(`${publicBase(code)}/availability`, { params: { space_id: spaceId, from, to } })).data.data
  },
  async request(code: string, payload: ReservationRequest): Promise<{ data: RequesterReservation; message: string }> {
    return (await api.post(publicBase(code), payload)).data
  },
  async status(code: string, reservationCode: string): Promise<RequesterReservation> {
    return (await api.get(`${publicBase(code)}/requests/${encodeURIComponent(reservationCode)}`)).data.data
  },
  async cancelOwn(code: string, reservationCode: string): Promise<{ data: RequesterReservation; message: string }> {
    return (await api.post(`${publicBase(code)}/requests/${encodeURIComponent(reservationCode)}/cancel`)).data
  },

  // --- Staff ---
  async spaces(withInactive = false): Promise<ReservationSpace[]> {
    return (await api.get('/reservation-spaces', { params: withInactive ? { with_inactive: 1 } : {} })).data.data
  },
  async saveSpace(form: SpaceForm, id?: number): Promise<{ data: ReservationSpace; message: string }> {
    return (id ? await api.put(`/reservation-spaces/${id}`, form) : await api.post('/reservation-spaces', form)).data
  },
  async deleteSpace(id: number): Promise<string> {
    return (await api.delete(`/reservation-spaces/${id}`)).data.message
  },
  async list(params: { from?: string; to?: string; space_id?: number | null; status?: ReservationStatus }): Promise<{ data: Reservation[]; pending: number }> {
    const query = Object.fromEntries(Object.entries(params).filter(([, value]) => value !== null && value !== undefined && value !== ''))
    return (await api.get('/reservations', { params: query })).data
  },
  async create(payload: StaffReservation): Promise<{ data: Reservation; message: string }> {
    return (await api.post('/reservations', payload)).data
  },
  async decide(id: number, action: 'approve' | 'reject' | 'cancel', note?: string | null): Promise<{ data: Reservation; message: string }> {
    return (await api.post(`/reservations/${id}/${action}`, note ? { note } : {})).data
  },
  async removeBlock(id: number): Promise<string> {
    return (await api.delete(`/reservations/${id}`)).data.message
  },
}

/** The marker Reservas and the Inicio card poll to reload when something changed. */
export const RESERVATIONS_CHANGES = '/reservations/changes'

export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
  pending: 'Pendiente',
  approved: 'Aprobada',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
}

/** Theme roles per status: the calendar's colors and the chips. */
export const RESERVATION_STATUS_COLORS: Record<ReservationStatus, string> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'error',
  cancelled: 'secondary',
}

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** "sábado 20 de diciembre" from "2026-12-20". */
export const spokenDay = (iso: string): string => {
  const [year = 0, month = 0, day = 0] = iso.slice(0, 10).split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return `${WEEKDAYS[date.getDay()]} ${day} de ${MONTHS[month - 1]}`
}

/** "diciembre de 2026" from "2026-12". */
export const spokenMonth = (month: string): string => {
  const [year = 0, number = 0] = month.split('-').map(Number)
  return `${MONTHS[number - 1]} de ${year}`
}

/** "Sábado 20 de diciembre": a sentence's first letter. */
export const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** "2:00 p. m." from "14:00", as the app writes hours. */
export const spokenTime = (time: string): string => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  const suffix = hours < 12 ? 'a. m.' : 'p. m.'
  const twelve = hours % 12 === 0 ? 12 : hours % 12
  return `${twelve}:${String(minutes).padStart(2, '0')} ${suffix}`
}

/**
 * When a booking or block happens, in words: "sábado 20 de diciembre, 2:00 p. m. a 6:00 p. m.",
 * or by whole days "del 24 al 25 de diciembre" (ends_at is the next midnight).
 */
export const spokenWindow = (startsAt: string, endsAt: string): string => {
  const startDay = startsAt.slice(0, 10)
  const startTime = startsAt.slice(11, 16)
  const endTime = endsAt.slice(11, 16)
  if (startTime === '00:00' && endTime === '00:00') {
    const last = new Date(`${endsAt.slice(0, 10)}T00:00:00`)
    last.setDate(last.getDate() - 1)
    const lastIso = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`
    return lastIso === startDay ? `${spokenDay(startDay)}, todo el día` : `del ${spokenDay(startDay)} al ${spokenDay(lastIso)}`
  }
  return `${spokenDay(startDay)}, ${spokenTime(startTime)} a ${spokenTime(endTime)}`
}
