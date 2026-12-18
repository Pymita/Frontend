import { onMounted, onUnmounted } from 'vue'
import api from '@/services/api'

interface Marker {
  version: string
}

/**
 * Live refresh without websockets: asks `endpoint` for a cheap change
 * marker every few seconds and calls `onChange` only when its `version`
 * moved. Pauses while the tab is hidden and checks again the moment it
 * comes back.
 */
export function useChangeMarker<T extends Marker>(
  endpoint: string,
  onChange: (next: T, previous: T) => void,
  intervalMs = 4000,
) {
  let last: T | null = null
  let timer: ReturnType<typeof setInterval> | null = null
  let checking = false

  const check = async () => {
    if (checking || document.visibilityState !== 'visible') return
    checking = true
    try {
      const response = await api.get<{ data: T }>(endpoint)
      const next = response.data.data
      const previous = last
      last = next
      if (previous && next.version !== previous.version) onChange(next, previous)
    } catch {
      // Sin red o backend caído: se vuelve a intentar en el siguiente ciclo.
    } finally {
      checking = false
    }
  }

  const onVisibility = () => {
    if (document.visibilityState === 'visible') check()
  }

  onMounted(() => {
    check()
    timer = setInterval(check, intervalMs)
    document.addEventListener('visibilitychange', onVisibility)
  })

  onUnmounted(() => {
    if (timer) clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisibility)
  })

  return { check }
}

interface OrdersMarker extends Marker {
  latest_id: number
  orders_count: number
}

/**
 * The waiter app creates and edits orders on the same backend; this is
 * how the cashier's screen picks them up within seconds.
 */
export function useLiveRefresh(
  onChange: (info: { newOrders: number }) => void,
  intervalMs = 4000,
) {
  return useChangeMarker<OrdersMarker>(
    '/orders/changes',
    // Ids are shared by every company: only the company's own count says how many arrived.
    (next, previous) => onChange({ newOrders: Math.max(0, next.orders_count - previous.orders_count) }),
    intervalMs,
  )
}
