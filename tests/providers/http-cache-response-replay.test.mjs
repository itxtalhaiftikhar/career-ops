// tests/providers/http-cache-response-replay.test.mjs — a cache hit must not
// pretend to be a live 200 with no headers.
//
// providers/_http-cache.mjs answered every cache hit with a fabricated
// `{status: 200, headers: {get() { return null; }}}` through `onResponse`, while
// the live path passes the real status and headers. A consumer that reads a
// header-only marker (themuse's `cf-mitigated`, branded-successfactors' SF
// header probe) therefore saw "no header" on the second and later fetches of a
// cached board. The stored status and headers are now replayed, and the
// response is marked `fromCache: true` so a consumer can tell the two apart.
//
// Run: node --test tests/providers/http-cache-response-replay.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withHttpCache, cachedText } from '../../providers/_http-cache.mjs';

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'co-http-cache-'));
}

test('a cache hit replays the stored status and headers', async () => {
  const dir = tempDir();
  try {
    const seen = [];
    const load = async () => ({
      body: 'board',
      etag: '"v1"',
      status: 207,
      headers: { 'cf-mitigated': 'challenge' },
    });
    await withHttpCache({ dir, ttlMs: 60_000, now: () => 1000 }, async () => {
      assert.equal(await cachedText('https://example.test/board', { onResponse: r => seen.push(r) }, load), 'board');
      assert.equal(await cachedText('https://example.test/board', { onResponse: r => seen.push(r) }, load), 'board');
    });
    assert.equal(seen.length, 1, 'the miss is live; only the hit replays through onResponse');
    assert.equal(seen[0].status, 207);
    assert.equal(seen[0].headers.get('cf-mitigated'), 'challenge');
    assert.equal(seen[0].fromCache, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a cached response keeps its stored status across a process restart', async () => {
  const dir = tempDir();
  try {
    const load = async () => ({ body: 'board', status: 401, headers: { 'x-probe': 'yes' } });
    await withHttpCache({ dir, ttlMs: 60_000, now: () => 1000 }, () =>
      cachedText('https://example.test/restart', {}, load));
    const seen = [];
    await withHttpCache({ dir, ttlMs: 60_000, now: () => 2000 }, () =>
      cachedText('https://example.test/restart', { onResponse: r => seen.push(r) }, load));
    assert.equal(seen.length, 1);
    assert.equal(seen[0].status, 401);
    assert.equal(seen[0].headers.get('x-probe'), 'yes');
    assert.equal(seen[0].fromCache, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a coalesced inflight request is marked as reused', async () => {
  const dir = tempDir();
  try {
    const seen = [];
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const load = async () => { await gate; return { body: 'board', status: 200, headers: {} }; };
    await withHttpCache({ dir, ttlMs: 60_000, now: () => 1000 }, async () => {
      const first = cachedText('https://example.test/inflight', { onResponse: r => seen.push(r) }, load);
      const second = cachedText('https://example.test/inflight', { onResponse: r => seen.push(r) }, load);
      release();
      await Promise.all([first, second]);
    });
    assert.equal(seen.length, 1);
    assert.equal(seen[0].fromCache, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});