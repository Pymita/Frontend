import api from './api';
import type { PageQuery, PaginatedResponse } from '@/types/api';
import type { PaymentLine, PaymentMethod, PaymentMethodDetail, SaleMethod } from './salesService';

export type PaymentStatus = 'pending' | 'paid' | 'partial';
export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'delivered' | 'cancelled';
/** What "Cambiar estado de pedidos" sets (`orderStatusFlow` in utils/labels): cancelling is `cancel()`. */
export type OrderFlowStatus = Exclude<OrderStatus, 'cancelled'>;
export type OrderItemStatus = 'pending' | 'preparing' | 'ready' | 'delivered';

export type OrderPaymentMethod = PaymentMethod;

/**
 * Un pago es una VENTA (factura sus ítems, cuenta como ingreso), un ABONO (anticipo en efectivo)
 * o una PARTE: otra forma de pago del mismo cobro que una venta (su misma `invoice_sequence`).
 */
export type OrderPaymentKind = 'sale' | 'abono' | 'part';

export interface OrderPayment {
  id: number;
  /** 'sale' = factura parcial #pedido-n; 'abono' = recibo de anticipo (no factura); 'part' = dinero de otra forma de pago de esa venta */
  kind: OrderPaymentKind;
  amount: number;
  /** Propina de este pago (no es venta) */
  tip: number;
  /** Ingreso reconocido por este pago, sin propina (0 en abonos) */
  sale_amount: number;
  /** 'credit' for the sale that closed the order on credit (nothing came in). */
  payment_method: SaleMethod;
  items: { order_item_id: number; quantity: number }[] | null;
  /** Consecutivo DIAN de esta venta; null en abonos o sin resolución */
  invoice_number?: string | null;
  /** Segundo emisor: el número de su cuenta de cobro ("MR-12") */
  issuer_document?: string | null;
  /** Secuencia del pago dentro del pedido (la n en #pedido-n) */
  invoice_sequence?: number | null;
  /** Etiqueta amigable #<número del pedido>-n; null en un abono antes del primer cobro */
  reference?: string | null;
  /** Por persona: who paid, and the shares of a table time billed by person it took (and their value). */
  guest_number?: number | null;
  time_shares?: number | null;
  time_amount?: number | null;
  created_at: string;
}

export interface PartialPaymentPayload {
  amount?: number;
  items?: { order_item_id: number; quantity: number }[];
  /** Por persona: the person charged; with the time billed by person, their share goes with it. */
  guest_number?: number | null;
  payment_method?: OrderPaymentMethod;
  /** Propina de este pago (cuentas separadas: cada persona deja la suya) */
  tip?: number;
}

export interface OrderItem {
  id: number;
  menu_item_id?: number | null;
  variant_id?: number | null;
  product_name: string;
  /** Whole units, or kilos (1.375) of a line sold by fraction. */
  quantity: number;
  /** The unit a line sold by fraction is in ("kg"); null for whole units. */
  unit?: string | null;
  paid_quantity: number;
  unpaid_quantity: number;
  unit_price: number;
  /** The price it had before someone typed another (the price list's, or the base price). */
  original_price?: number | null;
  /** Someone with "Cambiar precio en pedidos" typed `unit_price`. */
  price_changed?: boolean;
  /** The list that priced the line (null: the base price), and its name as it was then. */
  price_list_id?: number | null;
  price_list_name?: string | null;
  /** The seller picked that list among the product's prices. */
  price_picked?: boolean;
  discount: number;
  total_price: number;
  special_instructions?: string;
  applied_modifiers?: any[] | null;
  item_status: OrderItemStatus;
  variant?: string | null;
  /** Cuentas separadas: persona de la mesa (null = compartido) */
  guest_number?: number | null;
  /** Segundo emisor: who sells this line under their own name; null for the company */
  issuer?: string | null;
}

/** Resumen por persona cuando la mesa separó la cuenta (prorrateado como el cobro por ítems). */
export interface OrderGuest {
  number: number | null;
  label: string;
  items_count: number;
  subtotal: number;
  amount: number;
  pending_amount: number;
  paid: boolean;
  item_ids: number[];
  /** Only in `guest_bills`: the share of the table time this person still owes, and whether they paid it. */
  time_amount?: number;
  time_paid?: boolean;
}

/** Who pays the time of a table that bills by time: the table (rate × time) or each player (× players). */
export type TimeBilling = 'table' | 'person';

export interface OrderTime {
  started_at: string;
  ended_at: string | null;
  running: boolean;
  /** Minutos acordados; null = el reloj cuenta hacia adelante */
  planned_minutes: number | null;
  /** Minutos restantes (negativo si se pasaron del acordado) */
  remaining_minutes: number | null;
  rate: number;
  increment_minutes: number;
  minutes_billed: number | null;
  amount: number;
  current_amount: number;
  billing: TimeBilling;
  /** Players, when each one pays the time; null by table. */
  players: number | null;
  /** One player's part right now (by table, the whole time). */
  share_amount: number;
  /** Shares already charged by person, and what they were charged. */
  shares_paid: number;
  charged_amount: number;
}

/** The figures of a printed time line: minutes × players × rate/h (players null when the table pays). */
export interface ReceiptTimeDetail {
  minutes: number;
  rate: number;
  players: number | null;
}

/** One tax of a document: its name, how its rate reads ("19%", "$68 c/u"), its base and its amount. */
export interface TaxBreakdownLine {
  tax_id: number | null
  name: string
  kind: string
  calculation: 'percentage' | 'per_unit'
  rate: number
  unit_amount: number
  rate_label: string
  base: number
  amount: number
  /** The amount in whole pesos as documents print it: the rows add up to the printed total of taxes. */
  printed_amount?: number
}

/** Datos de la factura sencilla (tirilla POS), no la e-factura DIAN. */
export interface OrderReceipt {
  /** Cuenta de una sola persona de la mesa (cuentas separadas) */
  guest: { number: number; label: string } | null
  business: {
    name: string | null
    legal_name: string | null
    /** Without its verification digit; the ticket prints it with `printedDocument('NIT', nit)`. */
    nit: string | null
    verification_digit?: string | null
    address: string | null
    city: string | null
    phone: string | null
    /** common | simplified | large_taxpayer (ver taxRegimeLabels) */
    tax_regime: string | null
    /** Relative to the API host or the bucket's URL (`resolveImageUrl`). */
    logo_url?: string | null
  }
  /** The resolution this order's number was taken from, never the current one; null without it. */
  resolution: {
    number: string
    date: string | null
    prefix: string | null
    range_from: number | null
    range_to: number | null
    valid_from: string | null
    valid_until: string | null
  } | null
  invoice_number: string | null
  /** Segundo emisor: this sale is theirs, so `business` carries their data and it is their cuenta de cobro. */
  issuer?: { name: string; document_type: string; document_number: string; address: string | null; city: string | null; phone: string | null } | null
  issuer_document?: string | null
  /** What other sellers have on a bill still to be separated. */
  other_sellers?: { name: string; total: number }[]
  /** Número del pedido; null mientras no se ha cobrado nada */
  number?: number | null
  paid_at: string | null
  created_at: string
  is_paid: boolean
  dining_table: string | null
  waiter: string | null
  /** Without a customer, the consumidor final (`FINAL_CONSUMER` in utils/labels). */
  customer: {
    name: string | null
    document: string | null
    document_type?: string | null
    /** Only on the receipt of one sale (?payment=). */
    address?: string | null
    city?: string | null
    phone?: string | null
  }
  /**
   * `unit`: the unit of a line sold by fraction ("kg"), null for whole units.
   * `tax_rate` is the sum of the line's percentages; `tax_label` every tax of it ("IVA 19% + IBUA $68 c/u").
   */
  items: { quantity: number; unit?: string | null; name: string; unit_price: number; total: number; tax_rate: number; tax_label?: string; price_list?: string | null }[]
  /** Each tax the total includes; their amounts add up to `included_vat`. */
  taxes?: TaxBreakdownLine[]
  /** Lines + table time, tax included. Printed documents show `subtotal_before_tax`. */
  subtotal: number
  /** What the documents print as SUBTOTAL, in whole pesos: − discount_before_tax + included_vat + delivery_fee + tip = total. */
  subtotal_before_tax: number
  /** The order's discount as Pedidos applied it, on prices with tax. */
  discount: number
  /** What the documents print as DESCUENTO: the discount before tax, since the tax is computed after it. */
  discount_before_tax: number
  delivery_fee: number
  tip: number
  included_vat: number
  total: number
  payment_methods: string[]
  /** Each method of `payment_methods` with its current name and bank account, for the "FORMA DE PAGO" line. */
  payment_methods_detail?: PaymentMethodDetail[]
  /** What each method brought, tips included (none on one person's bill): with two or more, FORMA DE PAGO prints the amounts. */
  payment_lines?: PaymentLine[]
  time_amount: number | null
  /** How the time line reads; null when its amount is not one product (a slice prorated by products). */
  time_detail?: ReceiptTimeDetail | null
  /** The sale this receipt is about (?payment=); absent on the whole order's ticket. */
  sale?: { id: number; reference: string; sale_amount: number } | null
}

/**
 * The seller's list for a whole order ("Cambiar precio en pedidos"): null
 * follows the customer's list, 'base' sells at the base prices, a number at
 * that list. Same type in mobile/src/types.
 */
export type PriceListOverride = number | 'base' | null;

export interface Order {
  /** Clave interna: nunca se muestra. */
  id: number;
  /** Número del pedido en la empresa ("Pedido #12"): lo toma al primer cobro; null antes. */
  number?: number | null;
  customer_id?: number | null;
  /** The list chosen for the whole order (absent from an older API: the customer's). */
  price_list_override?: PriceListOverride;
  /** That list's name (null for the customer's or the base prices). */
  price_list_override_name?: string | null;
  dining_table: {
    id: number;
    number: number;
    display_name: string;
  } | null;
  dining_table_id?: number | null;
  /** The work order (Taller) this order is the account of: "OT-0007 · ABC123". */
  work_order?: { id: number; code: string; plate: string | null } | null;
  customer_name: string;
  /** Mesero que tomó el pedido (null en pedidos antiguos o del sistema) */
  waiter?: string | null;
  status: OrderStatus;
  payment_status: PaymentStatus;
  subtotal: number;
  discount_percentage: number;
  discount_amount: number;
  discount_reason?: string;
  delivery_fee?: number;
  /** Propina ya registrada en el pedido (entra en `total`) */
  tip?: number;
  /** Parte de esa propina que ya entró con pagos anteriores */
  tip_paid?: number;
  /** Falso cuando es una cuenta de otro día: no se le agregan productos */
  is_current?: boolean;
  /** Consecutivo de la resolución DIAN; null hasta que se cobra o sin resolución */
  invoice_number?: string | null;
  total: number;
  amount_paid: number;
  pending_balance: number;
  notes?: string;
  /** Nombres puestos a las personas (número→nombre); sin nombre se usa "Persona N" */
  guest_names?: Record<number, string>;
  time?: OrderTime | null;
  items: OrderItem[];
  /** Vacío cuando nadie separó la cuenta */
  guests?: OrderGuest[];
  /** Por persona as it is charged: `guests` plus, with the time billed by person, every player and their share. */
  guest_bills?: OrderGuest[];
  payments?: OrderPayment[] | null;
  created_at: string;
  paid_at?: string;
  /** The taxes the total includes, one per tax (prices include them) */
  taxes?: TaxBreakdownLine[];
  /** It has products of more than one seller (segundo emisor): charged, it becomes one sale for each */
  mixed_sellers?: boolean;
}

interface ApiResponse<T> {
  data: T;
  message: string;
}

/** `separated`: the orders of other sellers that left this one, each with its own document */
interface SeparableResponse extends ApiResponse<Order> {
  separated?: Order[];
}

interface OrderFilters {
  active?: boolean;
  pending_payment?: boolean;
  /** Por cobrar: pendiente o parcial y no cancelado. */
  open?: boolean;
  today?: boolean;
  dining_table_id?: number;
  /** The accounts of one work order (Taller). */
  work_order_id?: number;
  /** Creado desde / hasta (AAAA-MM-DD) */
  from?: string;
  to?: string;
  status?: string;
  payment_status?: string;
}

export const ordersService = {
  async getAll(filters?: OrderFilters): Promise<Order[]> {
    const response = await api.get<ApiResponse<Order[]>>('/orders', { params: filters });
    return response.data.data;
  },

  /** Una página de la lista (búsqueda por mesa o número de pedido en `q`). */
  async getPage(query: PageQuery & OrderFilters): Promise<PaginatedResponse<Order>> {
    const response = await api.get<PaginatedResponse<Order>>('/orders', { params: query });
    return response.data;
  },

  async getById(id: number): Promise<Order> {
    const response = await api.get<ApiResponse<Order>>(`/orders/${id}`);
    return response.data.data;
  },

  async create(data: any): Promise<Order> {
    const response = await api.post<ApiResponse<Order>>('/orders', data);
    return response.data.data;
  },

  async update(
    id: number,
    data: Partial<Omit<Order, 'time'>> & { time_billing?: TimeBilling; time_players?: number | null },
  ): Promise<Order> {
    const response = await api.put<ApiResponse<Order>>(`/orders/${id}`, data);
    return response.data.data;
  },

  async applyDiscount(id: number, type: 'percentage' | 'amount', value: number, reason?: string): Promise<Order> {
    const response = await api.post<ApiResponse<Order>>(`/orders/${id}/discount`, {
      type,
      value,
      reason,
    });
    return response.data.data;
  },

  async markPaid(
    id: number,
    payload: {
      /** 'credit': the customer owes it in Cartera; needs customer_id. */
      payment_method?: SaleMethod;
      /**
       * Several methods for this one charge, the first one the sale's: they add up to the balance
       * plus `tip`, which rides on the first. Never with 'credit'.
       */
      payments?: { payment_method: PaymentMethod; amount: number }[];
      tip?: number;
      customer_id?: number | null;
      /** Due date of a credit sale (AAAA-MM-DD); without it the API uses the customer's next cutoff. */
      due_date?: string | null;
    } = {},
  ): Promise<{ order: Order; separated: Order[]; message: string }> {
    const response = await api.post<SeparableResponse>(`/orders/${id}/pay`, {
      ...(payload.payments?.length ? { payments: payload.payments } : payload.payment_method ? { payment_method: payload.payment_method } : {}),
      // Se manda también el 0: si el pedido traía propina, "sin propina" la quita.
      ...(payload.tip !== undefined ? { tip: payload.tip } : {}),
      ...(payload.customer_id ? { customer_id: payload.customer_id } : {}),
      ...(payload.due_date ? { due_date: payload.due_date } : {}),
    });
    return { order: response.data.data, separated: response.data.separated ?? [], message: response.data.message };
  },

  /** «Separar la cuenta»: what a segundo emisor sells goes to an order of its own, to charge each as wanted. */
  async separateSellers(id: number): Promise<{ order: Order; message: string }> {
    const response = await api.post<SeparableResponse>(`/orders/${id}/separate-sellers`);
    return { order: response.data.data, message: response.data.message };
  },

  /**
   * Agregar propina a un pedido YA pagado: el mesero cerró la cuenta y luego
   * el cliente decide dejar propina. Se registra aparte de la venta (no toca
   * inventario ni el consecutivo de factura).
   */
  async addTip(
    id: number,
    payload: { tip: number; payment_method?: OrderPaymentMethod },
  ): Promise<Order> {
    const response = await api.post<ApiResponse<Order>>(`/orders/${id}/tip`, {
      tip: payload.tip,
      ...(payload.payment_method ? { payment_method: payload.payment_method } : {}),
    });
    return response.data.data;
  },

  /** Factura sencilla (tirilla POS) del pedido, o la cuenta de una persona. */
  async receipt(id: number, guest?: number | null): Promise<OrderReceipt> {
    const response = await api.get<ApiResponse<OrderReceipt>>(`/orders/${id}/receipt`, {
      params: guest ? { guest } : undefined,
    });
    return response.data.data;
  },

  /** One sale of the order (its lines, number, resolution and method): the data of its letter factura. */
  async saleReceipt(orderId: number, paymentId: number): Promise<OrderReceipt> {
    const response = await api.get<ApiResponse<OrderReceipt>>(`/orders/${orderId}/receipt`, {
      params: { payment: paymentId },
    });
    return response.data.data;
  },

  async recordPartialPayment(id: number, payload: PartialPaymentPayload): Promise<{ order: Order; separated: Order[] }> {
    const response = await api.post<SeparableResponse>(`/orders/${id}/partial-payment`, payload);
    return { order: response.data.data, separated: response.data.separated ?? [] };
  },

  /** Pendiente, En preparación, Listo o Entregado: needs "Cambiar estado de pedidos". */
  async changeStatus(id: number, status: OrderFlowStatus): Promise<Order> {
    const response = await api.post<ApiResponse<Order>>(`/orders/${id}/status`, { status });
    return response.data.data;
  },

  async cancel(id: number): Promise<Order> {
    const response = await api.post<ApiResponse<Order>>(`/orders/${id}/cancel`);
    return response.data.data;
  },

  /** Revertir un cobro (solo admin): exige motivo y queda en las notas */
  async revertPayment(id: number, reason: string): Promise<Order> {
    const response = await api.post<ApiResponse<Order>>(`/orders/${id}/revert-payment`, { reason });
    return response.data.data;
  },

  /** Billar: detener el tiempo sin cerrar el pedido */
  async stopTime(id: number): Promise<Order> {
    const response = await api.post<ApiResponse<Order>>(`/orders/${id}/stop-time`);
    return response.data.data;
  },

  /** Billar: corregir las horas (solo admin) */
  async updateTime(id: number, payload: { time_started_at: string; time_ended_at?: string | null }): Promise<Order> {
    const response = await api.put<ApiResponse<Order>>(`/orders/${id}/time`, payload);
    return response.data.data;
  },

  /** Agregar un producto a un pedido ya abierto (mesa que sigue pidiendo) */
  async addItem(orderId: number, data: {
    menu_item_id: number;
    quantity: number;
    variant_id?: number | null;
    special_instructions?: string;
    guest_number?: number | null;
    /** Only a typed price; it needs "Cambiar precio en pedidos". */
    unit_price?: number;
    /** Only a list price the seller picked (null: the base price). */
    price_list_id?: number | null;
  }): Promise<Order> {
    const response = await api.post<ApiResponse<Order>>(`/orders/${orderId}/items`, data);
    return response.data.data;
  },

  async updateItem(orderId: number, itemId: number, data: {
    quantity?: number;
    unit_price?: number;
    /** Another of the product's list prices (null: its base price); no grant needed. */
    price_list_id?: number | null;
    discount?: number;
    guest_number?: number | null;
  }): Promise<Order> {
    const response = await api.put<ApiResponse<Order>>(`/orders/${orderId}/items/${itemId}`, data);
    return response.data.data;
  },

  async removeItem(orderId: number, itemId: number): Promise<Order> {
    const response = await api.delete<ApiResponse<Order>>(`/orders/${orderId}/items/${itemId}`);
    return response.data.data;
  },
};
