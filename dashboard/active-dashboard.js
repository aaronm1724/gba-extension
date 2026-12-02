import { ACTIVE_DASHBOARD_LOCK, LOCATE_ACTIVE_DASHBOARD } from '../shared/dashboard-protocol.js';

export const DashboardRole = Object.freeze({
  ACTIVE: 'active',
  DUPLICATE: 'duplicate',
});

// The Web Lock is the safety guarantee for "at most one active dashboard": Chrome releases it only
// when the holding page is gone, and hands it to the oldest waiting duplicate, which then promotes.
export function claimDashboardRole({ locks, chromeApi, onRoleChange }) {
  let role = null;
  const setRole = (nextRole) => {
    role = nextRole;
    onRoleChange(nextRole);
  };

  chromeApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (role !== DashboardRole.ACTIVE || message?.type !== LOCATE_ACTIVE_DASHBOARD) {
      return false;
    }
    // Looked up per request: the user may have dragged this tab into another window.
    chromeApi.tabs.getCurrent().then(
      (tab) => sendResponse({ tabId: tab.id, windowId: tab.windowId }),
      () => sendResponse(null),
    );
    return true;
  });

  const holdForPageLifetime = () => {
    setRole(DashboardRole.ACTIVE);
    return new Promise(() => {});
  };

  locks.request(ACTIVE_DASHBOARD_LOCK, { ifAvailable: true }, (lock) => {
    if (lock) {
      return holdForPageLifetime();
    }
    setRole(DashboardRole.DUPLICATE);
    locks.request(ACTIVE_DASHBOARD_LOCK, holdForPageLifetime);
    return undefined;
  });

  return {
    getRole: () => role,
  };
}
