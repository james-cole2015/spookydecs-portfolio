import { describe, expect, it } from 'vitest';
import { enterDemoUrl } from '../../src/config/landingConfig';

describe('enterDemoUrl', () => {
  it('is byte-identical to the previous constant with demo config', () => {
    expect(enterDemoUrl({ AUTH_URL: 'https://auth.spookydecs.com', ADMIN_URL: 'https://demo-admin.spookydecs.com' })).toBe(
      'https://auth.spookydecs.com/?redirect=https%3A%2F%2Fdemo-admin.spookydecs.com',
    );
  });

  it('follows a different login host and tolerates a trailing slash', () => {
    expect(enterDemoUrl({ AUTH_URL: 'https://dev-auth.example.com/', ADMIN_URL: 'https://dev-admin.example.com' })).toBe(
      'https://dev-auth.example.com/?redirect=https%3A%2F%2Fdev-admin.example.com',
    );
  });

  it('falls back to the demo admin URL when ADMIN_URL is absent', () => {
    expect(enterDemoUrl({ AUTH_URL: 'https://auth.spookydecs.com' })).toBe(
      'https://auth.spookydecs.com/?redirect=https%3A%2F%2Fdemo-admin.spookydecs.com',
    );
  });
});
