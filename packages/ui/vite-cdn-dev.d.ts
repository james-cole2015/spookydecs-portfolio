import type { Plugin } from 'vite';

export interface SpookyCdnDevOptions {
  /**
   * Absolute path to the configs-spookydecs `components/` dir. Defaults to the
   * sibling repo: `<repo>/../configs-spookydecs/components`.
   */
  componentsDir?: string;
  /**
   * URL that answers the local `/spooky-config` path. `SPOOKY_CONFIG_TARGET`
   * takes precedence; defaults to the dev stage config route.
   */
  configTarget?: string;
}

/** Classifies a request URL against the local `/spooky-config` path. */
export function matchConfigPath(url: string): { exact: boolean; query?: string } | null;

/**
 * Dev-only Vite plugin that serves the shared CDN components from the on-disk
 * configs-spookydecs repo instead of the deployed CDN (tracker #357). No-ops in
 * `vite build`. The component mirror also no-ops when unavailable or
 * `SPOOKY_CDN_LOCAL=0`; the `/spooky-config` proxy is disabled only by
 * `SPOOKY_CONFIG_PROXY=0`.
 */
export function spookyCdnDev(opts?: SpookyCdnDevOptions): Plugin;
export default spookyCdnDev;
