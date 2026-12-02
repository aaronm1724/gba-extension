import { createActionClickHandler } from './background/open-or-focus.js';

// Registered synchronously at top level so Chrome can deliver the click that woke the worker.
chrome.action.onClicked.addListener(createActionClickHandler(chrome));
