/** True only for pre-#638 deployments that actually recorded sessions. Post-#638 records carry 0 or nothing. */
export function hasLegacySessions(stats: { total_sessions?: number } | undefined | null): boolean {
  return Number(stats?.total_sessions ?? 0) > 0;
}
