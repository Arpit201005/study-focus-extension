// ── Timer state lives here permanently ──
let timerInterval = null;
let timerState = {
  isRunning: false,
  remainingSeconds: 25 * 60,
  totalSeconds: 25 * 60,
  mode: 'focus',
  startedAt: null
};

// Save state to storage so popup can read it anytime
function saveTimerState() {
  chrome.storage.local.set({ timerState });
}

function startTimer() {
  if (timerInterval) clearInterval(timerInterval);
  timerState.isRunning = true;
  timerState.startedAt = Date.now();
  saveTimerState();

  timerInterval = setInterval(() => {
    timerState.remainingSeconds--;
    saveTimerState();

    // Notify popup if it's open
    chrome.runtime.sendMessage({
      action: 'timerTick',
      state: timerState
    }).catch(() => {});

    if (timerState.remainingSeconds <= 0) {
      clearInterval(timerInterval);
      timerInterval = null;
      timerState.isRunning = false;
      timerState.remainingSeconds = 0;
      saveTimerState();
      onTimerComplete();
    }
  }, 1000);
}

function pauseTimer() {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = null;
  timerState.isRunning = false;
  saveTimerState();
  chrome.runtime.sendMessage({ action: 'timerPaused', state: timerState }).catch(() => {});
}

function resetTimer() {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = null;
  timerState.isRunning = false;
  timerState.remainingSeconds = timerState.totalSeconds;
  saveTimerState();
  chrome.runtime.sendMessage({ action: 'timerReset', state: timerState }).catch(() => {});
}

function setDuration(seconds, mode) {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = null;
  timerState.isRunning = false;
  timerState.totalSeconds = seconds;
  timerState.remainingSeconds = seconds;
  timerState.mode = mode || 'focus';
  saveTimerState();
  chrome.runtime.sendMessage({ action: 'timerReset', state: timerState }).catch(() => {});
}

// ── Timer Complete ──
function onTimerComplete() {
  // Show notification with action buttons
  chrome.notifications.create('timer-complete', {
    type: 'basic',
    iconUrl: 'icons/icon48.png',
    title: timerState.mode === 'focus'
      ? '⏰ Focus Session Complete!'
      : '☕ Break Over!',
    message: timerState.mode === 'focus'
      ? 'Great work! Did you finish your task or need more time?'
      : 'Break is over. Ready to get back to work?',
    buttons: [
      { title: '✓ Task Done!' },
      { title: '+ Need More Time' }
    ],
    requireInteraction: true  // stays on screen until user responds
  });

  // Save session stats if focus mode
  if (timerState.mode === 'focus') {
  chrome.storage.local.get(['sessions', 'minutes', 'streak', 'lastDate'], (data) => {
    const today = new Date().toDateString();
    const isNewDay = data.lastDate !== today;
    let streak = data.streak || 0;

    if (isNewDay) {
      // New day — reset sessions and minutes, update streak
      streak = data.lastDate === new Date(Date.now() - 86400000).toDateString()
        ? streak + 1 : 1;
      chrome.storage.local.set({
        sessions: 1,          // reset to 1 for today's first session
        minutes: Math.round(timerState.totalSeconds / 60),
        streak,
        lastDate: today,
        timerJustCompleted: true
      });
    } else {
      // Same day — just add
      chrome.storage.local.set({
        sessions: (data.sessions || 0) + 1,
        minutes: (data.minutes || 0) + Math.round(timerState.totalSeconds / 60),
        streak,
        lastDate: today,
        timerJustCompleted: true
      });
    }
  });
}

  timerState.isRunning = false;
  timerState.remainingSeconds = 0;
  saveTimerState();

  // Tell popup if it's open
  chrome.runtime.sendMessage({ action: 'timerComplete', state: timerState }).catch(() => {});
}

// ── Notification button clicks ──
chrome.notifications.onButtonClicked.addListener((notifId, btnIndex) => {
  if (notifId !== 'timer-complete') return;
  chrome.notifications.clear('timer-complete');

  if (btnIndex === 0) {
    // "Task Done" clicked from notification
    chrome.storage.local.set({ pendingAction: 'markDone' });
  } else if (btnIndex === 1) {
    // "Need More Time" clicked from notification
    chrome.storage.local.set({ pendingAction: 'extend' });
  }

  // Open popup so user sees congrats or extend modal
  chrome.action.openPopup().catch(() => {
    // openPopup may fail if Chrome isn't focused — that's ok
    // flags are stored, will be picked up when user opens popup manually
  });
});

// ── Notification body click — just open popup ──
chrome.notifications.onClicked.addListener((notifId) => {
  if (notifId !== 'timer-complete') return;
  chrome.notifications.clear('timer-complete');
  chrome.action.openPopup().catch(() => {});
});

// ── Listen to messages from popup ──
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {

  if (message.action === 'startTimer') {
    startTimer();
    sendResponse({ success: true, state: timerState });
  }

  if (message.action === 'pauseTimer') {
    pauseTimer();
    sendResponse({ success: true, state: timerState });
  }

  if (message.action === 'resetTimer') {
    resetTimer();
    sendResponse({ success: true, state: timerState });
  }

  if (message.action === 'setDuration') {
    setDuration(message.seconds, message.mode);
    sendResponse({ success: true, state: timerState });
  }

  if (message.action === 'getTimerState') {
    sendResponse({ state: timerState });
  }

  if (message.action === 'extendTimer') {
    timerState.totalSeconds = message.seconds;
    timerState.remainingSeconds = message.seconds;
    saveTimerState();
    startTimer();
    sendResponse({ success: true });
  }

  if (message.action === 'updateBlocklist') {
    updateBlockingRules(message.sites);
    sendResponse({ success: true });
  }

  return true; // keep channel open for async responses
});

// ── Site Blocker ──
function updateBlockingRules(sites) {
  chrome.declarativeNetRequest.getDynamicRules((existingRules) => {
    const existingIds = existingRules.map(r => r.id);
    const newRules = sites.map((domain, index) => ({
      id: index + 1,
      priority: 1,
      action: {
        type: 'redirect',
        redirect: { extensionPath: `/blocked.html?site=${encodeURIComponent(domain)}` }
      },
      condition: {
        urlFilter: `*${domain}*`,
        resourceTypes: ['main_frame']
      }
    }));
    chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: existingIds,
      addRules: newRules
    });
  });
}

// ── Restore state on startup ──
chrome.runtime.onStartup.addListener(() => {
  chrome.storage.local.get(['blockedSites', 'timerState'], (data) => {
    if (data.blockedSites?.length) updateBlockingRules(data.blockedSites);
    // Restore timer state but don't auto-resume (user should manually start)
    if (data.timerState) {
      timerState = { ...data.timerState, isRunning: false };
      saveTimerState();
    }
  });
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['blockedSites'], (data) => {
    if (data.blockedSites?.length) updateBlockingRules(data.blockedSites);
  });
});