export const DASHBOARD_PATH = '/dashboard.html';
export const ACTIVE_DASHBOARD_LOCK = 'gba-extension-station:active-dashboard';
export const LOCATE_ACTIVE_DASHBOARD = 'dashboard:locate-active';

export function isDashboardUrl(url) {
  try {
    return new URL(url).pathname === DASHBOARD_PATH;
  } catch {
    return false;
  }
}

export async function locateActiveDashboard(chromeApi) {
  let reply;
  try {
    reply = await chromeApi.runtime.sendMessage({ type: LOCATE_ACTIVE_DASHBOARD });
  } catch {
    // Chrome rejects when no page responds: no dashboard is open, or every open one is an inert duplicate.
    return null;
  }
  if (Number.isInteger(reply?.tabId) && Number.isInteger(reply?.windowId)) {
    return { tabId: reply.tabId, windowId: reply.windowId };
  }
  return null;
}

export async function focusDashboardTab(chromeApi, { tabId, windowId }) {
  await chromeApi.tabs.update(tabId, { active: true });
  await chromeApi.windows.update(windowId, { focused: true });
}

export async function switchToActiveDashboard(chromeApi) {
  const activeDashboard = await locateActiveDashboard(chromeApi);
  if (!activeDashboard) {
    return false;
  }
  await focusDashboardTab(chromeApi, activeDashboard);
  return true;
}
