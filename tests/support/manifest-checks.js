import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const REQUIRED_CSP = "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';";
export const MINIMUM_CHROME_VERSION = 116;

// Extended deliberately, one approved permission at a time (for example `storage` in Phase 6).
export const PERMISSION_ALLOWLIST = Object.freeze([]);

const FORBIDDEN_KEYS = [
  'host_permissions',
  'optional_host_permissions',
  'content_scripts',
  'web_accessible_resources',
  'externally_connectable',
];

export function findManifestViolations(manifest, { rootDirectory } = {}) {
  const violations = [];
  const fail = (message) => violations.push(message);

  if (manifest.manifest_version !== 3) {
    fail('manifest_version must be 3');
  }

  const csp = manifest.content_security_policy;
  if (csp?.extension_pages !== REQUIRED_CSP) {
    fail('content_security_policy.extension_pages must be exactly the approved policy');
  }
  if (csp && Object.keys(csp).some((key) => key !== 'extension_pages')) {
    fail('content_security_policy must only define extension_pages');
  }

  for (const key of ['permissions', 'optional_permissions']) {
    for (const permission of manifest[key] ?? []) {
      if (!PERMISSION_ALLOWLIST.includes(permission)) {
        fail(`${key} contains a permission outside the allowlist: ${permission}`);
      }
    }
  }

  for (const key of FORBIDDEN_KEYS) {
    if (key in manifest) {
      fail(`${key} must not be declared`);
    }
  }

  if (!manifest.action) {
    fail('action must be declared');
  } else if ('default_popup' in manifest.action) {
    fail('action.default_popup must not be declared; it suppresses action.onClicked');
  }

  const background = manifest.background;
  if (!background?.service_worker || background.type !== 'module') {
    fail('background must declare a module service_worker');
  }
  if (background && ('scripts' in background || 'page' in background)) {
    fail('background must not declare scripts or page');
  }

  if (!(Number.parseInt(manifest.minimum_chrome_version, 10) >= MINIMUM_CHROME_VERSION)) {
    fail(`minimum_chrome_version must be at least ${MINIMUM_CHROME_VERSION}`);
  }

  if (rootDirectory) {
    const referencedFiles = [
      background?.service_worker,
      ...Object.values(manifest.icons ?? {}),
      ...Object.values(manifest.action?.default_icon ?? {}),
    ].filter(Boolean);
    for (const file of referencedFiles) {
      if (!existsSync(join(rootDirectory, file))) {
        fail(`referenced file does not exist: ${file}`);
      }
    }
  }

  return violations;
}
