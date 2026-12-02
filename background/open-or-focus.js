import {
  DASHBOARD_PATH,
  focusDashboardTab,
  isDashboardUrl,
  locateActiveDashboard,
} from '../shared/dashboard-protocol.js';

export const TAB_LOAD_TIMEOUT_MS = 5000;

// Clicks are serialized so a burst cannot race the context lookup. This is a UX guard only:
// the chain is lost if the worker restarts, and the dashboard's Web Lock remains the safety guarantee.
export function createActionClickHandler(chromeApi, { tabLoadTimeoutMs = TAB_LOAD_TIMEOUT_MS } = {}) {
  let pendingClick = Promise.resolve();
  return function handleActionClick() {
    pendingClick = pendingClick
      .then(() => openOrFocusDashboard(chromeApi, tabLoadTimeoutMs))
      .catch((error) => console.error('Could not open or focus the dashboard.', error));
    return pendingClick;
  };
}

async function openOrFocusDashboard(chromeApi, tabLoadTimeoutMs) {
  const contexts = await chromeApi.runtime.getContexts({ contextTypes: ['TAB'] });
  const dashboards = contexts.filter(
    (context) => context.tabId >= 0 && isDashboardUrl(context.documentUrl),
  );

  if (dashboards.length === 0) {
    const tab = await chromeApi.tabs.create({ url: chromeApi.runtime.getURL(DASHBOARD_PATH) });
    await waitForTabLoad(chromeApi, tab.id, tabLoadTimeoutMs);
    return;
  }

  // With no responder (a page still claiming its role, or a duplicate mid-promotion), focusing an
  // existing dashboard tab is always preferable to opening another one.
  const target = (await locateActiveDashboard(chromeApi)) ?? dashboards[0];
  await focusDashboardTab(chromeApi, target);
}

// A new tab's extension context is not registered until its document commits, so the next queued
// click waits for the load; otherwise it would see no dashboard and open a second tab.
function waitForTabLoad(chromeApi, tabId, timeoutMs) {
  return new Promise((resolve) => {
    let timer;
    const finish = () => {
      clearTimeout(timer);
      chromeApi.tabs.onUpdated.removeListener(onUpdated);
      chromeApi.tabs.onRemoved.removeListener(onRemoved);
      resolve();
    };
    const onUpdated = (updatedTabId, changeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === 'complete') {
        finish();
      }
    };
    const onRemoved = (removedTabId) => {
      if (removedTabId === tabId) {
        finish();
      }
    };

    timer = setTimeout(finish, timeoutMs);
    chromeApi.tabs.onUpdated.addListener(onUpdated);
    chromeApi.tabs.onRemoved.addListener(onRemoved);
    chromeApi.tabs.get(tabId).then(
      (tab) => {
        if (tab.status === 'complete') {
          finish();
        }
      },
      finish,
    );
  });
}
