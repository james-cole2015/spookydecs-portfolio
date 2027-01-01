/**
 * The environment, as told by the loaded config's ENV (CD6). ConfigProvider
 * records it at boot; nothing here looks at the hostname.
 */
let loadedEnv: string | null = null;

export function setLoadedConfig(config: { ENV?: unknown }): void {
  loadedEnv = typeof config.ENV === 'string' && config.ENV ? config.ENV : null;
}

/** ENV of the loaded config, or null before it resolves. */
export function getLoadedEnv(): string | null {
  return loadedEnv;
}

/** True in demo: the config says so, or (post-login fall-through) the JWT `custom:env` claim does. */
export function isDemoEnv(): boolean {
  if (getLoadedEnv() === 'demo') return true;
  try {
    return window.SpookyAuth?.getTokenClaims?.()?.['custom:env'] === 'demo';
  } catch {
    return false;
  }
}
