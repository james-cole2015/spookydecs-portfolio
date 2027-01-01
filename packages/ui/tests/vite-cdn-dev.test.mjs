import test from 'node:test';
import assert from 'node:assert/strict';
import { matchConfigPath } from '../vite-cdn-dev.js';

test('the exact config path matches', () => {
  assert.deepEqual(matchConfigPath('/spooky-config'), { exact: true, query: '' });
});

test('the query string is kept for forwarding', () => {
  assert.deepEqual(matchConfigPath('/spooky-config?x=1'), { exact: true, query: 'x=1' });
  assert.deepEqual(matchConfigPath('/spooky-config?x=a?b'), { exact: true, query: 'x=a?b' });
});

test('other paths with the prefix are matched as not served', () => {
  assert.deepEqual(matchConfigPath('/spooky-config/x'), { exact: false });
  assert.deepEqual(matchConfigPath('/spooky-configuration'), { exact: false });
});

test('unrelated paths are ignored', () => {
  assert.equal(matchConfigPath('/other'), null);
  assert.equal(matchConfigPath('/other?next=/spooky-config'), null);
});
