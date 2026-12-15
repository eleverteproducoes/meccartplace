import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('review route can load after the operator route initializes the module graph', () => {
  const source = `
    await import('./lib/operator-queue.js');
    const { onRequestGet } = await import('./functions/admin/team-data.js');
    if (typeof onRequestGet !== 'function') throw new Error('Review route did not initialize.');
  `;
  // A fresh process matters: earlier test imports can mask initialization-order bugs.
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', source], {
    cwd: new URL('../', import.meta.url),
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
});
