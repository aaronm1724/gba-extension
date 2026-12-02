import { test } from 'node:test';
import assert from 'node:assert/strict';

import { claimDashboardRole, DashboardRole } from '../dashboard/active-dashboard.js';
import { LOCATE_ACTIVE_DASHBOARD, switchToActiveDashboard } from '../shared/dashboard-protocol.js';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// Models one exclusive lock: held by another page, by this page, or free, with a FIFO wait queue.
function createFakeLocks({ heldByAnotherPage = false } = {}) {
  let holder = heldByAnotherPage ? 'another-page' : null;
  const waiting = [];
  return {
    request(name, optionsOrCallback, maybeCallback) {
      const callback = maybeCallback ?? optionsOrCallback;
      const options = maybeCallback ? optionsOrCallback : {};
      queueMicrotask(() => {
        if (holder === null) {
          holder = 'this-page';
          callback({ name, mode: 'exclusive' });
        } else if (options.ifAvailable) {
          callback(null);
        } else {
          waiting.push(() => callback({ name, mode: 'exclusive' }));
        }
      });
      return new Promise(() => {});
    },
    releaseAnotherPage() {
      holder = null;
      const next = waiting.shift();
      if (next) {
        holder = 'this-page';
        next();
      }
    },
  };
}

function createFakeDashboardChrome({ currentTab = { id: 7, windowId: 3 }, getCurrentError } = {}) {
  let messageListener = null;
  return {
    runtime: {
      onMessage: { addListener: (listener) => (messageListener = listener) },
    },
    tabs: {
      getCurrent: async () => {
        if (getCurrentError) {
          throw getCurrentError;
        }
        return currentTab;
      },
    },
    deliver(message) {
      return new Promise((resolve) => {
        const keepsChannelOpen = messageListener(message, {}, resolve);
        if (!keepsChannelOpen) {
          resolve('no-response');
        }
      });
    },
  };
}

function claim(options) {
  const roles = [];
  const chromeApi = createFakeDashboardChrome(options);
  const locks = createFakeLocks(options);
  const dashboard = claimDashboardRole({ locks, chromeApi, onRoleChange: (role) => roles.push(role) });
  return { roles, chromeApi, locks, dashboard };
}

test('a dashboard that obtains the free lock becomes active', async () => {
  const { roles, dashboard } = claim();
  await settle();
  assert.deepEqual(roles, [DashboardRole.ACTIVE]);
  assert.equal(dashboard.getRole(), DashboardRole.ACTIVE);
});

test('the active dashboard answers locate requests with its current tab and window', async () => {
  const { chromeApi } = claim({ currentTab: { id: 12, windowId: 4 } });
  await settle();
  assert.deepEqual(await chromeApi.deliver({ type: LOCATE_ACTIVE_DASHBOARD }), { tabId: 12, windowId: 4 });
});

test('the active dashboard ignores unrelated messages', async () => {
  const { chromeApi } = claim();
  await settle();
  assert.equal(await chromeApi.deliver({ type: 'something-else' }), 'no-response');
  assert.equal(await chromeApi.deliver(undefined), 'no-response');
});

test('the active dashboard answers null if it cannot identify its own tab', async () => {
  const { chromeApi } = claim({ getCurrentError: new Error('no tab') });
  await settle();
  assert.equal(await chromeApi.deliver({ type: LOCATE_ACTIVE_DASHBOARD }), null);
});

test('a dashboard opened while another holds the lock is an inert duplicate', async () => {
  const { roles, chromeApi, dashboard } = claim({ heldByAnotherPage: true });
  await settle();
  assert.deepEqual(roles, [DashboardRole.DUPLICATE]);
  assert.equal(dashboard.getRole(), DashboardRole.DUPLICATE);
  assert.equal(await chromeApi.deliver({ type: LOCATE_ACTIVE_DASHBOARD }), 'no-response');
});

test('a duplicate is promoted when the active dashboard releases the lock', async () => {
  const { roles, chromeApi, locks, dashboard } = claim({ heldByAnotherPage: true, currentTab: { id: 8, windowId: 2 } });
  await settle();
  locks.releaseAnotherPage();
  await settle();
  assert.deepEqual(roles, [DashboardRole.DUPLICATE, DashboardRole.ACTIVE]);
  assert.equal(dashboard.getRole(), DashboardRole.ACTIVE);
  assert.deepEqual(await chromeApi.deliver({ type: LOCATE_ACTIVE_DASHBOARD }), { tabId: 8, windowId: 2 });
});

function createSwitchChrome({ reply, error }) {
  const focused = [];
  return {
    focused,
    runtime: {
      sendMessage: async () => {
        if (error) {
          throw error;
        }
        return reply;
      },
    },
    tabs: { update: async (tabId, properties) => focused.push(['tab', tabId, properties]) },
    windows: { update: async (windowId, properties) => focused.push(['window', windowId, properties]) },
  };
}

test('switching from a duplicate focuses the tab and window the active dashboard reports', async () => {
  const chromeApi = createSwitchChrome({ reply: { tabId: 21, windowId: 6 } });
  assert.equal(await switchToActiveDashboard(chromeApi), true);
  assert.deepEqual(chromeApi.focused, [
    ['tab', 21, { active: true }],
    ['window', 6, { focused: true }],
  ]);
});

test('switching reports failure without focusing anything when no dashboard answers', async () => {
  const chromeApi = createSwitchChrome({ error: new Error('Receiving end does not exist.') });
  assert.equal(await switchToActiveDashboard(chromeApi), false);
  assert.deepEqual(chromeApi.focused, []);
});
