/**
 * Base URL of the items admin sub, from config ITEMS_ADMIN (no trailing slash).
 * '' when the key is absent: the caller hides the link rather than guessing. (#333, #988)
 */
export function itemsAdminUrl(configured: unknown): string {
  return typeof configured === 'string' ? configured.replace(/\/$/, '') : '';
}
