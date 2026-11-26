import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { test } from 'node:test';

const root = resolve(import.meta.dirname, '..');
const frontendFiles = ['public/app.js', 'public/office.js', 'public/theme.js'];

for (const file of frontendFiles) {
  test(`${file} parses as JavaScript`, () => {
    const result = spawnSync(process.execPath, ['--check', resolve(root, file)], {
      encoding: 'utf8'
    });

    assert.equal(result.status, 0, result.stderr || result.stdout);
  });
}
