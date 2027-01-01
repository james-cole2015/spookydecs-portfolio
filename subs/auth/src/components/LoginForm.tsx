import { useState, type FormEvent } from 'react';
import { Button, Input } from '@heroui/react';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { authCookieSettings, useConfig, Wordmark } from '@spookydecs/ui';
import { login } from '../lib/login';
import { DEFAULT_REDIRECT, safeRedirect } from '../lib/redirect';

export function LoginForm() {
  const config = useConfig();
  const { API_ENDPOINT } = config;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const uMissing = touched && !username.trim();
  const pMissing = touched && !password;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setTouched(true);
      return;
    }
    setLoading(true);
    try {
      await login(API_ENDPOINT, username.trim(), password, authCookieSettings(config));
      // Validate again immediately before navigating.
      window.location.assign(
        safeRedirect(new URLSearchParams(location.search).get('redirect'), location.hostname, config.ADMIN_URL || DEFAULT_REDIRECT),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-[360px]">
      <div className="mb-7 lg:hidden">
        <Wordmark />
      </div>
      <h1 className="mb-1.5 text-2xl font-bold tracking-tight">Sign in</h1>
      <p className="mb-6 text-sm text-default-500">Use your SpookyDecs account to continue.</p>

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <div role="alert" aria-live="assertive">
          {error && (
            <div className="flex items-start gap-2 rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger">
              <AlertCircle size={16} className="mt-0.5 flex-none" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>
        <Input
          label="Username"
          labelPlacement="outside"
          placeholder=" "
          name="username"
          type="text"
          autoComplete="username"
          variant="bordered"
          radius="md"
          value={username}
          onValueChange={setUsername}
          isInvalid={uMissing}
          errorMessage="Enter your username."
        />
        <Input
          label="Password"
          labelPlacement="outside"
          placeholder=" "
          name="password"
          type={showPw ? 'text' : 'password'}
          autoComplete="current-password"
          variant="bordered"
          radius="md"
          value={password}
          onValueChange={setPassword}
          isInvalid={pMissing}
          errorMessage="Enter your password."
          endContent={
            <button
              type="button"
              className="text-default-500 hover:text-foreground focus:outline-none"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? 'Hide password' : 'Show password'}
            >
              {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          }
        />
        <Button type="submit" color="primary" radius="md" fullWidth isLoading={loading} className="mt-1 font-semibold">
          {loading ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <p className="mt-5 border-t border-divider pt-4 text-sm text-default-500">
        Forgot your password? Contact your administrator.
      </p>
    </div>
  );
}
