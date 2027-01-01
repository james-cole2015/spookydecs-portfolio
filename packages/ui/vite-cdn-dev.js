/**
 * Dev-only Vite plugin that serves the shared CDN components from the on-disk
 * configs-spookydecs repo instead of the deployed CDN — so `npm run dev:<sub>`
 * loads your *working copy* of a component and live-reloads on edit, with no
 * push → CodeBuild → CloudFront-invalidation round-trip (tracker #357).
 *
 *   import { spookyCdnDev } from '@spookydecs/ui/vite-cdn-dev';
 *   export default defineConfig(({ command }) => ({
 *     plugins: [react(), spookyCdnDev()],
 *     ...
 *   }));
 *
 * Why this is needed even after the Paxin @spookydecs/ui conversion: a handful of
 * CDN components are kept CDN-served *by design* (#373) because the un-migrated
 * vanilla subs still consume them framework-agnostically — api-config.js,
 * auth-helpers.js (the window.SpookyConfig/SpookyAuth bootstrap globals) and
 * photo-upload-modal.js / photo-upload-service.js (wrapped, not replaced, by
 * usePhotoUpload #380). Those are exactly the surfaces that otherwise need a
 * deploy to test a local edit.
 *
 * How it works (two halves, both `apply: 'serve'` only — the production build is
 * never touched, so deployed index.html keeps the real CDN URLs):
 *   1. transformIndexHtml — rewrite `https://assets.spookydecs.com/components/`
 *      script srcs to a local dev prefix (`/@spooky-components/`).
 *   2. configureServer middleware — serve `/@spooky-components/<file>` from the
 *      sibling configs repo's components/ dir. A *renamed/removed* single file
 *      gets a clean 404 (so the developer notices the rename — not a silent SPA
 *      fallback).
 *
 * Graceful degradation: if the local components dir is absent (configs repo not
 * cloned) the plugin no-ops entirely — no rewrite, so index.html keeps the real
 * CDN URLs and dev still works against the deployed CDN. Same escape hatch via
 * SPOOKY_CDN_LOCAL=0 (offline, or to deliberately test against the deployed CDN).
 *
 * Config path (#989): every module-built distribution serves the environment's
 * config at the same-origin path `/spooky-config`. The plugin answers it locally
 * the same way, independent of the components mirror: GET/HEAD on the exact path
 * is fetched from SPOOKY_CONFIG_TARGET (or opts.configTarget, default: the dev
 * stage config route), passing status, content-type and body through; a target
 * failure is 502 text/plain; any other `/spooky-config*` path is 404; other
 * methods are 403. SPOOKY_CONFIG_PROXY=0 disables it.
 *
 * Plain .js (not built through Vite), package-root, mirroring tailwind-preset.js:
 * it's a build-time toolchain helper, not part of the React surface, and runs
 * directly under Node.
 */
import { createReadStream, existsSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)); // packages/ui
// packages/ui → repo root (Portfolio) → sibling configs-spookydecs/components
const DEFAULT_COMPONENTS_DIR = resolve(here, '../../../configs-spookydecs/components');

const CDN_PREFIX = 'https://assets.spookydecs.com/components/';
const LOCAL_PREFIX = '/@spooky-components/';

const MIME = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
};

const CONFIG_PATH = '/spooky-config';
const DEFAULT_CONFIG_TARGET =
  'https://miinu7boec.execute-api.us-east-2.amazonaws.com/dev/admin/config';

/**
 * Classify a request URL against the config path.
 * null: unrelated. exact: false: a `/spooky-config*` path that is not served.
 */
export function matchConfigPath(url) {
  const cut = url.indexOf('?');
  const path = cut === -1 ? url : url.slice(0, cut);
  if (path === CONFIG_PATH) return { exact: true, query: cut === -1 ? '' : url.slice(cut + 1) };
  if (path.startsWith(CONFIG_PATH)) return { exact: false };
  return null;
}

function sendText(res, status, message) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain');
  res.end(message);
}

function configProxy(target) {
  return async (req, res, next) => {
    const match = matchConfigPath(req.url || '');
    if (!match) return next();
    if (!match.exact) return sendText(res, 404, '[cdn-dev] not found');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendText(res, 403, '[cdn-dev] method not allowed');
    }
    try {
      const url = match.query ? `${target}?${match.query}` : target;
      const upstream = await fetch(url, { method: req.method });
      const body = Buffer.from(await upstream.arrayBuffer());
      res.statusCode = upstream.status;
      const type = upstream.headers.get('content-type');
      if (type) res.setHeader('Content-Type', type);
      res.end(body);
    } catch (e) {
      console.warn(`[cdn-dev] ${CONFIG_PATH} target failed: ${e.cause?.message || e.message}`);
      sendText(res, 502, '[cdn-dev] config target unreachable');
    }
  };
}

/**
 * @param {object} [opts]
 * @param {string} [opts.componentsDir] Absolute path to the components/ dir.
 *   Defaults to the sibling configs-spookydecs/components.
 * @param {string} [opts.configTarget] URL that answers `/spooky-config`.
 *   SPOOKY_CONFIG_TARGET takes precedence.
 */
export function spookyCdnDev(opts = {}) {
  const componentsDir = opts.componentsDir || DEFAULT_COMPONENTS_DIR;
  // Active only when explicitly enabled AND the local mirror actually exists —
  // otherwise no-op so index.html keeps the real CDN URLs (graceful degradation).
  const optedOut = process.env.SPOOKY_CDN_LOCAL === '0';
  const active = !optedOut && existsSync(componentsDir);
  const configProxyOn = process.env.SPOOKY_CONFIG_PROXY !== '0';
  const configTarget =
    process.env.SPOOKY_CONFIG_TARGET || opts.configTarget || DEFAULT_CONFIG_TARGET;

  return {
    name: 'spooky-cdn-dev',
    apply: 'serve',

    configResolved() {
      console.log(
        configProxyOn
          ? `[cdn-dev] ${CONFIG_PATH} -> ${configTarget}`
          : `[cdn-dev] SPOOKY_CONFIG_PROXY=0 — ${CONFIG_PATH} not proxied.`,
      );
      if (optedOut) {
        console.log('[cdn-dev] SPOOKY_CDN_LOCAL=0 — using the deployed CDN (plugin disabled).');
      } else if (active) {
        console.log(`[cdn-dev] Serving CDN components from local mirror: ${componentsDir}`);
      } else {
        console.warn(
          `[cdn-dev] Local components dir not found (${componentsDir}); ` +
            'falling back to the deployed CDN. Clone configs-spookydecs alongside ' +
            'Portfolio to edit shared components without a deploy round-trip.',
        );
      }
    },

    transformIndexHtml(html) {
      if (!active) return html;
      return html.split(CDN_PREFIX).join(LOCAL_PREFIX);
    },

    configureServer(server) {
      // Independent of the components mirror, so it registers before the guard.
      if (configProxyOn) server.middlewares.use(configProxy(configTarget));

      if (!active) return;
      server.middlewares.use((req, res, next) => {
        if (!req.url || !req.url.startsWith(LOCAL_PREFIX)) return next();

        // Strip the prefix + any query string; guard against path traversal.
        const rel = req.url.slice(LOCAL_PREFIX.length).split('?')[0];
        if (rel.includes('..')) return next();

        const filePath = resolve(componentsDir, rel);
        if (!filePath.startsWith(componentsDir) || !existsSync(filePath)) {
          // Clean 404 (not an SPA-fallback 200) so a renamed/removed component
          // surfaces loudly instead of being masked by index.html.
          res.statusCode = 404;
          res.setHeader('Content-Type', 'text/plain');
          res.end(`[cdn-dev] no local component '${rel}' in ${componentsDir}`);
          return;
        }

        res.setHeader('Content-Type', MIME[extname(filePath)] || 'application/octet-stream');
        // No-cache so an edit to the component shows on the next reload.
        res.setHeader('Cache-Control', 'no-cache');
        createReadStream(filePath).pipe(res);
      });
    },
  };
}

export default spookyCdnDev;
