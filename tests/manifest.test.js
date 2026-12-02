import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { findManifestViolations, REQUIRED_CSP } from './support/manifest-checks.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));

const withChanges = (changes) => ({ ...structuredClone(manifest), ...changes });

test('the extension manifest satisfies every invariant', () => {
  assert.deepEqual(findManifestViolations(manifest, { rootDirectory: ROOT }), []);
});

test('the dashboard page exists', () => {
  assert.ok(readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8').length > 0);
});

const deliberateViolations = [
  ['manifest_version 2', withChanges({ manifest_version: 2 }), /manifest_version/],
  [
    'a broadened CSP',
    withChanges({ content_security_policy: { extension_pages: `${REQUIRED_CSP} script-src 'unsafe-eval';` } }),
    /extension_pages must be exactly/,
  ],
  [
    'a sandbox CSP',
    withChanges({ content_security_policy: { extension_pages: REQUIRED_CSP, sandbox: "script-src 'self';" } }),
    /only define extension_pages/,
  ],
  ['the tabs permission', withChanges({ permissions: ['tabs'] }), /outside the allowlist: tabs/],
  ['an optional permission', withChanges({ optional_permissions: ['downloads'] }), /optional_permissions/],
  ['host permissions', withChanges({ host_permissions: ['<all_urls>'] }), /host_permissions must not/],
  ['optional host permissions', withChanges({ optional_host_permissions: ['https://*/*'] }), /optional_host_permissions/],
  ['content scripts', withChanges({ content_scripts: [{ matches: ['<all_urls>'], js: ['x.js'] }] }), /content_scripts/],
  ['web accessible resources', withChanges({ web_accessible_resources: [] }), /web_accessible_resources/],
  ['externally connectable', withChanges({ externally_connectable: { ids: ['*'] } }), /externally_connectable/],
  ['a default popup', withChanges({ action: { ...manifest.action, default_popup: 'popup.html' } }), /default_popup/],
  ['a missing action', withChanges({ action: undefined }), /action must be declared/],
  [
    'a classic service worker',
    withChanges({ background: { service_worker: 'background.js' } }),
    /module service_worker/,
  ],
  ['a too-old minimum Chrome version', withChanges({ minimum_chrome_version: '110' }), /minimum_chrome_version/],
  ['a missing icon file', withChanges({ icons: { 16: 'icons/missing.png' } }), /does not exist: icons\/missing.png/],
];

for (const [description, brokenManifest, expectedMessage] of deliberateViolations) {
  test(`the manifest check rejects ${description}`, () => {
    const violations = findManifestViolations(brokenManifest, { rootDirectory: ROOT });
    assert.ok(
      violations.some((message) => expectedMessage.test(message)),
      `expected a violation matching ${expectedMessage}, got ${JSON.stringify(violations)}`,
    );
  });
}
