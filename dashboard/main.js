import { claimDashboardRole, DashboardRole } from './active-dashboard.js';
import { switchToActiveDashboard } from '../shared/dashboard-protocol.js';

const BASE_TITLE = 'GBA Extension Station';

const activeView = document.getElementById('active-view');
const duplicateNotice = document.getElementById('duplicate-notice');
const switchButton = document.getElementById('switch-to-active');
const switchStatus = document.getElementById('switch-status');

function renderRole(role) {
  const isActive = role === DashboardRole.ACTIVE;
  activeView.hidden = !isActive;
  duplicateNotice.hidden = isActive;
  document.title = isActive ? BASE_TITLE : `${BASE_TITLE} (inactive)`;
  switchStatus.textContent = '';
}

async function handleSwitchClick() {
  switchStatus.textContent = '';
  let switched = false;
  try {
    switched = await switchToActiveDashboard(chrome);
  } catch {
    switched = false;
  }
  if (!switched) {
    switchStatus.textContent =
      'The active dashboard could not be found. This tab will take over if no other dashboard is active.';
  }
}

switchButton.addEventListener('click', handleSwitchClick);

claimDashboardRole({ locks: navigator.locks, chromeApi: chrome, onRoleChange: renderRole });
