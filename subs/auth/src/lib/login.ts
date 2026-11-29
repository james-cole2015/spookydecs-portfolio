/** Login request + cookie write. Framework-agnostic (no React). */

export class LoginError extends Error {}

interface TokenBody {
  idToken?: string;
  expiresIn?: number;
}

export async function login(apiEndpoint: string, username: string, password: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${apiEndpoint}/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
  } catch {
    throw new LoginError('Unable to reach the server');
  }

  let body: Record<string, unknown> = {};
  try {
    body = await res.json();
  } catch {
    /* non-JSON body: handled below */
  }

  if (!res.ok) {
    const msg = typeof body.error === 'string' && body.error ? body.error : 'Login failed';
    throw new LoginError(msg);
  }

  // Tolerate both the current top-level shape and the #311 `{ data: {...} }` envelope.
  const t = ((body.data as TokenBody | undefined) ?? body) as TokenBody;
  if (!t.idToken) throw new LoginError('Login failed');

  const expires = new Date(Date.now() + (t.expiresIn || 3600) * 1000);
  // Cookie contract (unchanged): domain=.spookydecs.com is rejected on localhost,
  // so omit it there; every other host gets the byte-identical original string.
  const domain = location.hostname === 'localhost' ? '' : 'domain=.spookydecs.com; ';
  document.cookie = `spookydecs_auth=${t.idToken}; ${domain}path=/; expires=${expires.toUTCString()}; secure; samesite=lax`;
}
