import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createActionClickHandler } from '../background/open-or-focus.js';

const EXTENSION_ORIGIN = 'chrome-extension://test-extension-id';
const dashboardContext = (tabId, windowId) => ({
  contextType: 'TAB',
  tabId,
  windowId,
  documentUrl: `${EXTENSION_ORIGIN}/dashboard.html`,
});

function createEvent() {
  const listeners = new Set();
  return {
    addListener: (listener) => listeners.add(listener),
    removeListener: (listener) => listeners.delete(listener),
    dispatch: (...args) => [...listeners].forEach((listener) => listener(...args)),
    get size() {
      return listeners.size;
    },
  };
}

// `loadDelayMs` models the gap between tabs.create resolving and the new page's context existing.
function createFakeChrome({ contexts = [], locateReply, locateError, loadDelayMs = 5, completeLoad = true } = {}) {
  const calls = { created: [], focusedTabs: [], focusedWindows: [] };
  const onUpdated = createEvent();
  const onRemoved = createEvent();
  let nextTabId = 100;

  const chromeApi = {
    runtime: {
      getURL: (path) => `${EXTENSION_ORIGIN}${path}`,
      getContexts: async () => contexts.slice(),
      sendMessage: async () => {
        if (locateError) {
          throw locateError;
        }
        return locateReply;
      },
    },
    tabs: {
      create: async ({ url }) => {
        const tab = { id: nextTabId++, windowId: 1, status: 'loading' };
        calls.created.push(url);
        if (completeLoad) {
          setTimeout(() => {
            contexts.push(dashboardContext(tab.id, tab.windowId));
            onUpdated.dispatch(tab.id, { status: 'complete' });
          }, loadDelayMs);
        }
        return tab;
      },
      get: async (id) => ({ id, status: 'loading' }),
      update: async (tabId, properties) => calls.focusedTabs.push({ tabId, properties }),
      onUpdated,
      onRemoved,
    },
    windows: {
      update: async (windowId, properties) => calls.focusedWindows.push({ windowId, properties }),
    },
  };
  return { chromeApi, calls, onUpdated, onRemoved };
}

test('with no dashboard open, a click creates exactly one dashboard tab', async () => {
  const { chromeApi, calls } = createFakeChrome();
  await createActionClickHandler(chromeApi)();
  assert.deepEqual(calls.created, [`${EXTENSION_ORIGIN}/dashboard.html`]);
  assert.equal(calls.focusedTabs.length, 0);
});

test('ten rapid clicks create exactly one tab and focus it for the rest', async () => {
  const { chromeApi, calls } = createFakeChrome();
  const handleClick = createActionClickHandler(chromeApi);
  const clicks = Array.from({ length: 10 }, () => handleClick());
  await Promise.all(clicks);
  assert.equal(calls.created.length, 1);
  assert.equal(calls.focusedTabs.length, 9);
  assert.ok(calls.focusedTabs.every(({ tabId }) => tabId === 100));
});

test('an active dashboard that answers is focused in its own tab and window', async () => {
  const { chromeApi, calls } = createFakeChrome({
    contexts: [dashboardContext(5, 1), dashboardContext(9, 2)],
    locateReply: { tabId: 9, windowId: 2 },
  });
  await createActionClickHandler(chromeApi)();
  assert.equal(calls.created.length, 0);
  assert.deepEqual(calls.focusedTabs, [{ tabId: 9, properties: { active: true } }]);
  assert.deepEqual(calls.focusedWindows, [{ windowId: 2, properties: { focused: true } }]);
});

test('when no dashboard answers, the first existing dashboard tab is focused instead of opening another', async () => {
  const { chromeApi, calls } = createFakeChrome({
    contexts: [dashboardContext(5, 3)],
    locateError: new Error('Could not establish connection. Receiving end does not exist.'),
  });
  await createActionClickHandler(chromeApi)();
  assert.equal(calls.created.length, 0);
  assert.deepEqual(calls.focusedTabs, [{ tabId: 5, properties: { active: true } }]);
  assert.deepEqual(calls.focusedWindows, [{ windowId: 3, properties: { focused: true } }]);
});

test('a malformed reply is treated as no answer', async () => {
  const { chromeApi, calls } = createFakeChrome({
    contexts: [dashboardContext(5, 3)],
    locateReply: { tabId: 'not-a-tab' },
  });
  await createActionClickHandler(chromeApi)();
  assert.deepEqual(calls.focusedTabs, [{ tabId: 5, properties: { active: true } }]);
});

test('contexts that are not the dashboard are ignored', async () => {
  const { chromeApi, calls } = createFakeChrome({
    contexts: [
      { contextType: 'TAB', tabId: 4, windowId: 1, documentUrl: `${EXTENSION_ORIGIN}/other.html` },
      { contextType: 'TAB', tabId: -1, windowId: -1, documentUrl: `${EXTENSION_ORIGIN}/dashboard.html` },
    ],
  });
  await createActionClickHandler(chromeApi)();
  assert.equal(calls.created.length, 1);
});

test('the wait for a new tab to load gives up after its time limit', async () => {
  const { chromeApi, calls, onUpdated, onRemoved } = createFakeChrome({ completeLoad: false });
  const started = Date.now();
  await createActionClickHandler(chromeApi, { tabLoadTimeoutMs: 20 })();
  assert.equal(calls.created.length, 1);
  assert.ok(Date.now() - started < 1000);
  assert.equal(onUpdated.size, 0, 'onUpdated listener must be removed');
  assert.equal(onRemoved.size, 0, 'onRemoved listener must be removed');
});

test('the wait ends early if the new tab is closed before loading', async () => {
  const { chromeApi, onRemoved } = createFakeChrome({ completeLoad: false });
  const click = createActionClickHandler(chromeApi, { tabLoadTimeoutMs: 60_000 })();
  await new Promise((resolve) => setTimeout(resolve, 5));
  onRemoved.dispatch(100);
  await click;
});

test('a failed click is reported and does not block later clicks', async (t) => {
  const reportedErrors = [];
  t.mock.method(console, 'error', (...args) => reportedErrors.push(args));
  const { chromeApi, calls } = createFakeChrome();
  const getContexts = chromeApi.runtime.getContexts;
  chromeApi.runtime.getContexts = async () => {
    chromeApi.runtime.getContexts = getContexts;
    throw new Error('simulated failure');
  };
  const handleClick = createActionClickHandler(chromeApi);
  await handleClick();
  await handleClick();
  assert.equal(reportedErrors.length, 1);
  assert.equal(calls.created.length, 1);
});
