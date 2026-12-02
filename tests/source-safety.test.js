import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { findViolations, listFirstPartySourceFiles, sourceKindForPath } from './support/static-checks.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const sourceFiles = listFirstPartySourceFiles(ROOT);

test('the scan covers the extension entry points', () => {
  for (const expected of ['background.js', 'dashboard.html', 'dashboard/main.js', 'dashboard/dashboard.css']) {
    assert.ok(sourceFiles.includes(expected), `${expected} was not scanned`);
  }
  assert.ok(!sourceFiles.some((file) => file.startsWith('tests/')), 'tests must not be scanned');
});

for (const file of sourceFiles) {
  test(`${file} contains no prohibited patterns`, () => {
    const source = readFileSync(join(ROOT, file), 'utf8');
    assert.deepEqual(findViolations(source, sourceKindForPath(file)), []);
  });
}
