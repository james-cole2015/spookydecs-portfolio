import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { ErrorBoundary } from '../../src/components/ErrorBoundary';

// Root vitest runs in node (no DOM), so exercise the boundary's lifecycle directly.
function make(resetKey: string, children: unknown = 'child') {
  return new ErrorBoundary({ resetKey, children: children as never });
}

describe('ErrorBoundary', () => {
  it('renders children when no error', () => {
    expect(make('/a', 'ok').render()).toBe('ok');
  });

  it('shows the fallback with the error message after a render error', () => {
    const b = make('/a');
    b.state = { ...b.state, ...ErrorBoundary.getDerivedStateFromError(new Error('boom')) };
    const out = b.render() as ReturnType<typeof createElement>;
    expect(out).not.toBe('child');
    expect(JSON.stringify(out)).toContain('This page could not be displayed');
    expect(JSON.stringify(out)).toContain('boom');
  });

  it('wraps non-Error throwables', () => {
    expect(ErrorBoundary.getDerivedStateFromError('bad').error?.message).toBe('bad');
  });

  it('clears the error when resetKey changes, keeps it otherwise', () => {
    const errored = { error: new Error('x'), resetKey: '/a' };
    expect(ErrorBoundary.getDerivedStateFromProps({ resetKey: '/a', children: null }, errored)).toBeNull();
    expect(ErrorBoundary.getDerivedStateFromProps({ resetKey: '/b', children: null }, errored)).toEqual({
      error: null,
      resetKey: '/b',
    });
    const b = make('/a');
    b.state = { ...errored };
    b.state = { ...b.state, ...ErrorBoundary.getDerivedStateFromProps({ resetKey: '/b', children: 'child' }, b.state) };
    expect(b.render()).toBe('child');
  });

  it('logs via console.error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    make('/a').componentDidCatch(new Error('boom'), { componentStack: 'stack' });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
