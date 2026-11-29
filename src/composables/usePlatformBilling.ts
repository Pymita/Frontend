import { computed } from 'vue'
import { useRoute } from 'vue-router'

/**
 * Plataforma › Facturación automática and › Cartera are the tenant's own
 * pages (DEVELOPMENT.md 12.1): on those routes the API runs as the
 * platform's billing company. The pages only adapt what a platform account
 * has no use for: links into a tenant's pages and the cash shift.
 */
export function usePlatformBilling() {
  const route = useRoute()
  const active = computed(() => route.meta.platformBilling === true)
  /** A page of the module, inside Plataforma when the page is. */
  const pathTo = (tenantPath: string): string => (active.value ? `/plataforma${tenantPath}` : tenantPath)
  return { active, pathTo }
}
