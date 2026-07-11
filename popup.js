// ── API Setup ──
const GROQ_API_KEY = CONFIG.GROQ_API_KEY;
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
// ── Firebase Auth State ──
let currentUser = null;

onAuthStateChanged(async (user) => {
  currentUser = user;
  if (user) {
    // User signed in — update UI
    document.getElementById('userName').textContent = user.displayName || user.email;
    const avatar = document.getElementById('userAvatar');
    if (user.photoURL) {
      avatar.src = user.photoURL;
      avatar.style.display = 'block';
    }
    document.getElementById('authBtn').textContent = 'Sign out';
    document.getElementById('authBtn').style.background = '#2a2a3a';

    // Load data from cloud
    showSyncStatus('Loading your data from cloud...');
    const cloudTodos = await loadTodosFromCloud();
    const cloudStats = await loadStatsFromCloud();
    const cloudSites = await loadBlockedSitesFromCloud();

    if (cloudTodos) {
      await chrome.storage.local.set({ todos: cloudTodos });
      renderTodos();
    }
    if (cloudStats) {
      await chrome.storage.local.set({
        sessions: cloudStats.sessions,
        minutes: cloudStats.minutes,
        streak: cloudStats.streak,
        lastDate: cloudStats.lastDate
      });
      loadStats();
    }
    if (cloudSites) {
      await chrome.storage.local.set({ blockedSites: cloudSites });
      renderBlockedSites();
      chrome.runtime.sendMessage({ action: 'updateBlocklist', sites: cloudSites });
    }
    hideSyncStatus();

  } else {
    // Signed out
    currentUser = null;
    document.getElementById('userName').textContent = 'Not signed in';
    document.getElementById('userAvatar').style.display = 'none';
    document.getElementById('authBtn').textContent = 'Sign in with Google';
    document.getElementById('authBtn').style.background = '#7c3aed';
  }
});

// ── Auth button ──
document.getElementById('authBtn').addEventListener('click', async () => {
  if (currentUser) {
    await signOut();
  } else {
    await signInWithGoogle();
  }
});

function showSyncStatus(msg) {
  const el = document.getElementById('syncStatus');
  el.textContent = '✦ ' + msg;
  el.style.display = 'block';
}

function hideSyncStatus() {
  setTimeout(() => {
    document.getElementById('syncStatus').style.display = 'none';
  }, 2000);
}
async function callGemini(prompt) {
  const res = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${GROQ_API_KEY}`
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 1000
    })
  });
  const data = await res.json();
  return data.choices?.[0]?.message?.content || 'Could not get a response.';
}

// ── Timer State (driven by background) ──
let totalSeconds = 25 * 60;
let currentMode = 'focus';

// Load timer state from background when popup opens
function syncTimerFromBackground() {
  chrome.runtime.sendMessage({ action: 'getTimerState' }, (res) => {
    if (res?.state) applyTimerState(res.state);
  });

  // Check if timer just completed while popup was closed
  chrome.storage.local.get(['timerJustCompleted', 'pendingAction'], (data) => {
    if (data.timerJustCompleted) {
      chrome.storage.local.remove(['timerJustCompleted']);

      if (data.pendingAction === 'markDone') {
        chrome.storage.local.remove(['pendingAction']);
        // Small delay so popup renders first
        setTimeout(() => markCurrentTaskDone(true), 300);

      } else if (data.pendingAction === 'extend') {
        chrome.storage.local.remove(['pendingAction']);
        setTimeout(() => showExtendModal(), 300);

      } else {
        // No action from notification — show modal in popup
        setTimeout(() => showExtendModal(), 300);
      }
    }
  });
}

function applyTimerState(state) {
  totalSeconds = state.totalSeconds;
  currentMode = state.mode;
  const m = String(Math.floor(state.remainingSeconds / 60)).padStart(2, '0');
  const s = String(state.remainingSeconds % 60).padStart(2, '0');
  document.getElementById('timerDisplay').textContent = `${m}:${s}`;
  const pct = (state.remainingSeconds / state.totalSeconds) * 100;
  document.getElementById('progressBar').style.width = pct + '%';
  document.getElementById('startBtn').textContent = state.isRunning ? 'Stop' : 'Start';
  document.getElementById('timerLabel').textContent = state.isRunning
    ? (state.mode === 'focus' ? 'Stay focused...' : 'Take a break!')
    : (state.remainingSeconds === state.totalSeconds ? 'Ready to focus' : 'Paused');
}

// Listen for live ticks from background
chrome.runtime.onMessage.addListener((message) => {
  if (message.action === 'timerTick') applyTimerState(message.state);
  if (message.action === 'timerReset') applyTimerState(message.state);
  if (message.action === 'timerPaused') applyTimerState(message.state);
  if (message.action === 'timerComplete') {
    applyTimerState(message.state);
    document.getElementById('timerLabel').textContent = '✅ Done!';
    showExtendModal();
  }
});

// ── Duration buttons ──
document.querySelectorAll('.duration-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const min = parseInt(btn.dataset.min);
    chrome.runtime.sendMessage({ action: 'setDuration', seconds: min * 60, mode: 'focus' });
    document.querySelectorAll('.duration-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('timerLabel').textContent = `${min} min session ready`;
  });
});

document.getElementById('setCustomBtn').addEventListener('click', () => {
  const val = parseInt(document.getElementById('customMinutes').value);
  if (val && val > 0 && val <= 300) {
    chrome.runtime.sendMessage({ action: 'setDuration', seconds: val * 60, mode: 'focus' });
    document.querySelectorAll('.duration-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('timerLabel').textContent = `${val} min session ready`;
  }
});

// ── Mode buttons ──
document.getElementById('btn-focus').addEventListener('click', () => {
  currentMode = 'focus';
  chrome.runtime.sendMessage({ action: 'setDuration', seconds: 25 * 60, mode: 'focus' });
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('btn-focus').classList.add('active');
});
document.getElementById('btn-short').addEventListener('click', () => {
  currentMode = 'short';
  chrome.runtime.sendMessage({ action: 'setDuration', seconds: 5 * 60, mode: 'short' });
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('btn-short').classList.add('active');
});
document.getElementById('btn-long').addEventListener('click', () => {
  currentMode = 'long';
  chrome.runtime.sendMessage({ action: 'setDuration', seconds: 15 * 60, mode: 'long' });
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('btn-long').classList.add('active');
});

// ── Timer controls ──
document.getElementById('startBtn').addEventListener('click', toggleTimer);
document.getElementById('resetBtn').addEventListener('click', () => {
  chrome.runtime.sendMessage({ action: 'resetTimer' });
});
document.getElementById('skipBtn').addEventListener('click', () => {
  chrome.runtime.sendMessage({ action: 'setDuration', seconds: 0, mode: currentMode });
  showExtendModal();
});

function toggleTimer() {
  chrome.runtime.sendMessage({ action: 'getTimerState' }, (res) => {
    if (res?.state?.isRunning) {
      chrome.runtime.sendMessage({ action: 'pauseTimer' });
      showEarlyModal();
    } else {
      chrome.runtime.sendMessage({ action: 'startTimer' });
      document.getElementById('startBtn').textContent = 'Stop';
      document.getElementById('timerLabel').textContent =
        currentMode === 'focus' ? 'Stay focused...' : 'Take a break!';
    }
  });
}
// ── Extend Time Modal ──
function showExtendModal() {
  const modal = document.getElementById('extendModal');
  const msg = document.getElementById('extendModalMsg');

  // Get current task name if any
  chrome.storage.local.get(['todos'], (data) => {
    const next = (data.todos || []).find(t => !t.done);
    msg.textContent = next
      ? `Did you finish "${next.text.substring(0, 40)}..."? Need more time?`
      : 'Need more time to finish your task?';
  });

  modal.style.display = 'flex';
}

// Extend time buttons
document.querySelectorAll('[data-extend]').forEach(btn => {
  btn.addEventListener('click', () => {
    const val = btn.dataset.extend;
    if (val === 'custom') {
      const mins = prompt('Add how many minutes?');
      const m = parseInt(mins);
      if (m && m > 0) extendTimer(m);
    } else {
      extendTimer(parseInt(val));
    }
    document.getElementById('extendModal').style.display = 'none';
  });
});

document.getElementById('markDoneFromExtend').addEventListener('click', () => {
  document.getElementById('extendModal').style.display = 'none';
  markCurrentTaskDone(true);
});

function extendTimer(minutes) {
  chrome.runtime.sendMessage({
    action: 'extendTimer',
    seconds: minutes * 60
  });
  document.getElementById('timerLabel').textContent = `Extended by ${minutes} min`;
  document.getElementById('startBtn').textContent = 'Stop';
}

// ── Early Stop Modal ──
function showEarlyModal() {
  document.getElementById('earlyModal').style.display = 'flex';
}

document.getElementById('earlyDoneBtn').addEventListener('click', () => {
  document.getElementById('earlyModal').style.display = 'none';
  markCurrentTaskDone(true, true); // true = early finish
});

document.getElementById('earlyResumeBtn').addEventListener('click', () => {
  document.getElementById('earlyModal').style.display = 'none';
  chrome.runtime.sendMessage({ action: 'startTimer' });
  document.getElementById('startBtn').textContent = 'Stop';
  document.getElementById('timerLabel').textContent = 'Stay focused...';
});

document.getElementById('earlyBreakBtn').addEventListener('click', () => {
  document.getElementById('earlyModal').style.display = 'none';
  chrome.runtime.sendMessage({ action: 'setDuration', seconds: 5 * 60, mode: 'short' });
document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
document.getElementById('btn-short').classList.add('active');
  document.getElementById('timerLabel').textContent = 'Break time!';
});

// ── Mark task done + Congrats ──
function markCurrentTaskDone(showCongrats = false, early = false) {
  chrome.storage.local.get(['todos', 'earlyFinishes'], (data) => {
    const todos = data.todos || [];
    const nextIdx = todos.findIndex(t => !t.done);
    if (nextIdx === -1) {
      if (showCongrats) showCongratsModal(null, early);
      fetchAITip();
      return;
    }
    const task = todos[nextIdx];
    todos[nextIdx].done = true;

    const earlyFinishes = (data.earlyFinishes || 0) + (early ? 1 : 0);
    chrome.storage.local.set({ todos, earlyFinishes }, async () => {
  renderTodos();
  if (showCongrats) showCongratsModal(task, early);
  fetchAITip();
  if (currentUser) {
    showSyncStatus('Syncing tasks...');
    await saveTodosToCloud(todos);
    hideSyncStatus();
  }
});
  });
}

function showCongratsModal(task, early = false) {
  const modal = document.getElementById('congratsModal');
  const title = document.getElementById('congratsTitle');
  const msg = document.getElementById('congratsMsg');

  if (early) {
    title.textContent = '🚀 Finished Early!';
    msg.textContent = task
      ? `You completed "${task.text.substring(0, 50)}" ahead of schedule! You're on fire!`
      : "You finished early — that's incredible focus!";
  } else {
    title.textContent = '✅ Task Complete!';
    msg.textContent = task
      ? `"${task.text.substring(0, 50)}" is done. Great discipline!`
      : 'Session complete. Keep up the amazing work!';
  }
  modal.style.display = 'flex';
}

document.getElementById('congratsOkBtn').addEventListener('click', () => {
  document.getElementById('congratsModal').style.display = 'none';
});

// ── AI Coach tip ──
async function fetchAITip() {
  document.getElementById('aiTipText').textContent = '✦ Getting your personalized tip...';
  chrome.storage.local.get(['sessions', 'minutes', 'streak', 'todos', 'earlyFinishes'], async (data) => {
    const pending = (data.todos || []).filter(t => !t.done).map(t => t.text).join(', ') || 'none';
    const early = data.earlyFinishes || 0;
    const prompt = `You are a productivity coach. Student stats: session #${data.sessions || 1}, ${data.minutes || 25} mins focused today, ${data.streak || 1} day streak, ${early} tasks finished early. Pending: ${pending}. Give ONE specific 2-sentence tip based on their data. Be encouraging and personal.`;
    try {
      const tip = await callGemini(prompt);
      document.getElementById('aiTipText').textContent = tip;
    } catch(e) {
      document.getElementById('aiTipText').textContent = 'Great session! Keep the momentum going.';
    }
  });
}

function loadStats() {
  chrome.storage.local.get(['sessions', 'minutes', 'streak', 'lastDate', 'blockedSites'], (data) => {
    const today = new Date().toDateString();

    // Reset daily stats if it's a new day
    if (data.lastDate && data.lastDate !== today) {
      chrome.storage.local.set({
        sessions: 0,
        minutes: 0
      });
      document.getElementById('statSessions').textContent = '0';
      document.getElementById('statMinutes').textContent = '0';
    } else {
      document.getElementById('statSessions').textContent = data.sessions || 0;
      document.getElementById('statMinutes').textContent = data.minutes || 0;
    }

    document.getElementById('statBlocked').textContent = (data.blockedSites || []).length;
    document.getElementById('streakBadge').textContent = `🔥 ${data.streak || 0} day streak`;
  });
  // Show error logs if any exist
// Show error logs
chrome.storage.local.get(['errorLogs'], (data) => {
  const logs = data.errorLogs || [];
  const section = document.getElementById('errorLogSection');
  const noError = document.getElementById('noErrorState');
  const list = document.getElementById('errorLogList');

  if (logs.length === 0) {
    section.style.display = 'none';
    noError.style.display = 'block';
    return;
  }

  noError.style.display = 'none';
  section.style.display = 'block';

  list.innerHTML = logs.map(log => `
    <div style="padding:8px 10px; background:#0f0a0a; border:1px solid #ef444422;
      border-left:3px solid #ef4444; border-radius:8px;">
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:4px;">
        <span style="font-size:11px; color:#ef4444; font-weight:600;">${log.source}</span>
        <span style="font-size:10px; color:#444;">${new Date(log.timestamp).toLocaleTimeString()}</span>
      </div>
      <div style="font-size:11px; color:#888; line-height:1.5;">${log.message}</div>
    </div>
  `).join('');
});
}

// ── Tabs ──
document.getElementById('tab-todo').addEventListener('click', () => switchTab('todo'));
document.getElementById('tab-blocker').addEventListener('click', () => switchTab('blocker'));
document.getElementById('tab-chat').addEventListener('click', () => switchTab('chat'));
document.getElementById('tab-stats').addEventListener('click', () => switchTab('stats'));

function switchTab(tab) {
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.getElementById('panel-' + tab).classList.add('active');
  document.getElementById('tab-' + tab).classList.add('active');
}

// ── AI Study Planner ──
document.getElementById('breakdownBtn').addEventListener('click', breakdownTask);
let currentPlan = [];

async function breakdownTask() {
  const input = document.getElementById('breakdownInput');
  const goal = input.value.trim();
  if (!goal) return;

  const btn = document.getElementById('breakdownBtn');
  const loading = document.getElementById('aiLoading');
  const preview = document.getElementById('planPreview');

  btn.disabled = true;
  btn.textContent = '✦ Planning...';
  loading.style.display = 'block';
  preview.style.display = 'none';

  const prompt = `You are a study planner. The student wants to: "${goal}"

Respond with ONLY this JSON, absolutely nothing else, no text before or after:
{"summary":"2-3 sentence plan overview","tasks":[{"task":"specific task","duration":25,"phase":"Phase 1"},{"task":"specific task","duration":50,"phase":"Phase 1"}]}

Rules:
- Maximum 8 tasks
- duration must be 25, 50, or 75 only
- tasks must be specific to: ${goal}
- NO markdown, NO backticks, NO explanation, ONLY the raw JSON object`;

  try {
    const response = await callGemini(prompt);
    const cleaned = response.replace(/```json|```/g, '').trim();
    const plan = JSON.parse(cleaned);
    currentPlan = plan.tasks;

    document.getElementById('planSummary').textContent = plan.summary;
    document.getElementById('planTasks').innerHTML = plan.tasks.map(t => `
      <div style="display:flex; align-items:center; gap:8px; padding:6px 8px;
        background:#1a1a24; border-radius:7px; margin-bottom:5px; border:1px solid #2a2a3a;">
        <span style="font-size:10px; background:#a78bfa22; color:#a78bfa;
          padding:2px 6px; border-radius:4px; white-space:nowrap;">${t.duration} min</span>
        <span style="font-size:12px; color:#ccc; flex:1;">${t.task}</span>
        <span style="font-size:10px; color:#555;">${t.phase || ''}</span>
      </div>
    `).join('');
    preview.style.display = 'block';

  } catch(e) {
    document.getElementById('planSummary').textContent = 'Could not generate plan. Try again with more detail.';
    document.getElementById('planTasks').innerHTML = '';
    preview.style.display = 'block';
    currentPlan = [];
  } finally {
    btn.disabled = false;
    btn.textContent = '✦ Generate Study Plan';
    loading.style.display = 'none';
  }
}

document.getElementById('confirmPlanBtn').addEventListener('click', () => {
  if (!currentPlan.length) return;
  chrome.storage.local.get(['todos'], (data) => {
    const todos = data.todos || [];
    currentPlan.forEach(t => {
      todos.push({
        id: Date.now() + Math.random(),
        text: `${t.task}`,
        duration: t.duration,
        phase: t.phase || '',
        done: false
      });
    });
   chrome.storage.local.set({ todos }, async () => {
  renderTodos();
  document.getElementById('planPreview').style.display = 'none';
  document.getElementById('breakdownInput').value = '';
  currentPlan = [];
  if (currentUser) {
    showSyncStatus('Syncing plan to cloud...');
    await saveTodosToCloud(todos);
    hideSyncStatus();
  }
});
  });
});

document.getElementById('rejectPlanBtn').addEventListener('click', () => {
  document.getElementById('planPreview').style.display = 'none';
  currentPlan = [];
  document.getElementById('breakdownInput').focus();
});

// ── To-do ──
document.getElementById('addTodoBtn').addEventListener('click', addTodo);
document.getElementById('todoInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addTodo();
});

function addTodo() {
  const input = document.getElementById('todoInput');
  const text = input.value.trim();
  if (!text) return;
  chrome.storage.local.get(['todos'], (data) => {
    const todos = data.todos || [];
    todos.push({ id: Date.now(), text, duration: 25, done: false });
    chrome.storage.local.set({ todos }, async () => {
  renderTodos();
  if (currentUser) {
    showSyncStatus('Syncing tasks...');
    await saveTodosToCloud(todos);
    hideSyncStatus();
  }
});
  });
  input.value = '';
}

function renderTodos() {
  chrome.storage.local.get(['todos'], (data) => {
    const todos = data.todos || [];
    const list = document.getElementById('todoList');
    if (todos.length === 0) {
      list.innerHTML = '<div class="empty-state">No tasks yet. Use AI planner or add manually!</div>';
      return;
    }
    list.innerHTML = todos.map(t => `
      <li class="todo-item" style="${t.done ? 'opacity:0.5' : ''}">
        <input type="checkbox" class="todo-check" data-id="${t.id}" ${t.done ? 'checked' : ''} />
        <div style="flex:1;">
          <span class="todo-text ${t.done ? 'done' : ''}">${t.text}</span>
          ${t.phase ? `<div style="font-size:10px; color:#555; margin-top:2px;">${t.phase}</div>` : ''}
        </div>
        <div style="display:flex; align-items:center; gap:3px; margin-right:4px;">
          <input 
            type="number" 
            class="duration-edit" 
            data-id="${t.id}"
            value="${t.duration || 25}" 
            min="5" max="300"
            style="width:36px; background:#1e1b2e; border:1px solid #2a2a3a; color:#a78bfa;
            padding:2px 4px; border-radius:4px; font-size:10px; text-align:center; outline:none;"
          />
          <span style="font-size:10px; color:#555;">min</span>
        </div>
        <button class="todo-del" data-id="${t.id}">✕</button>
      </li>
    `).join('');

    // Checkbox listeners
    document.querySelectorAll('.todo-check').forEach(cb => {
      cb.addEventListener('change', () => toggleTodo(Number(cb.dataset.id)));
    });

    // Delete listeners
    document.querySelectorAll('.todo-del').forEach(btn => {
      btn.addEventListener('click', () => deleteTodo(Number(btn.dataset.id)));
    });

    // Duration edit listeners — save on change
    document.querySelectorAll('.duration-edit').forEach(input => {
      input.addEventListener('change', () => {
        const id = Number(input.dataset.id);
        const newDuration = parseInt(input.value);
        if (!newDuration || newDuration < 1) return;
        chrome.storage.local.get(['todos'], (data) => {
          const todos = (data.todos || []).map(t =>
            t.id === id ? { ...t, duration: newDuration } : t
          );
          chrome.storage.local.set({ todos }, () => {
            // If this is the next undone task, update timer duration too
            const next = todos.find(t => !t.done);
            if (next?.id === id) {
              chrome.runtime.sendMessage({
                action: 'setDuration',
                seconds: newDuration * 60,
                mode: 'focus'
              });
            }
          });
        });
      });

      // Highlight on focus
      input.addEventListener('focus', () => input.style.borderColor = '#a78bfa');
      input.addEventListener('blur', () => input.style.borderColor = '#2a2a3a');
    });
  });
}

function toggleTodo(id) {
  chrome.storage.local.get(['todos'], (data) => {
    const todos = (data.todos || []).map(t => t.id === id ? { ...t, done: !t.done } : t);
    chrome.storage.local.set({ todos }, async () => {
  renderTodos();
  if (currentUser) {
    showSyncStatus('Syncing tasks...');
    await saveTodosToCloud(todos);
    hideSyncStatus();
  }
});
  });
}

function deleteTodo(id) {
  chrome.storage.local.get(['todos'], (data) => {
    const todos = (data.todos || []).filter(t => t.id !== id);
    chrome.storage.local.set({ todos }, async () => {
  renderTodos();
  if (currentUser) {
    showSyncStatus('Syncing tasks...');
    await saveTodosToCloud(todos);
    hideSyncStatus();
  }
});
  });
}

// ── AI Smart Blocklist ──
document.getElementById('smartBlockBtn').addEventListener('click', suggestBlocklist);
document.getElementById('smartBlockInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') suggestBlocklist();
});

async function suggestBlocklist() {
  const input = document.getElementById('smartBlockInput');
  const context = input.value.trim();
  if (!context) return;
  const btn = document.getElementById('smartBlockBtn');
  btn.textContent = '...';
  btn.disabled = true;
  const prompt = `Student says: "${context}". Suggest 6 websites to block. Reply ONLY with JSON array: ["youtube.com","instagram.com"]. No markdown, no explanation.`;
  try {
    const response = await callGemini(prompt);
    const cleaned = response.replace(/```json|```/g, '').trim();
    const sites = JSON.parse(cleaned);
    const chipsContainer = document.getElementById('suggestionChips');
    chipsContainer.innerHTML = sites.map(s => `<span class="chip" data-site="${s}">${s}</span>`).join('');
    document.querySelectorAll('.chip').forEach(chip => {
      chip.addEventListener('click', () => {
        chip.classList.toggle('selected');
        const any = document.querySelectorAll('.chip.selected').length > 0;
        document.getElementById('confirmBlockBtn').style.display = any ? 'block' : 'none';
      });
    });
    document.getElementById('smartSuggestions').style.display = 'block';
    document.getElementById('confirmBlockBtn').style.display = 'none';
  } catch(e) {}
  finally {
    btn.textContent = 'Suggest';
    btn.disabled = false;
  }
}

document.getElementById('confirmBlockBtn').addEventListener('click', () => {
  const selected = [...document.querySelectorAll('.chip.selected')].map(c => c.dataset.site);
  chrome.storage.local.get(['blockedSites'], (data) => {
    const merged = [...new Set([...(data.blockedSites || []), ...selected])];
    chrome.storage.local.set({ blockedSites: merged, blockedCount: merged.length }, async () => {
  renderBlockedSites();
  chrome.runtime.sendMessage({ action: 'updateBlocklist', sites: merged });
  document.getElementById('smartSuggestions').style.display = 'none';
  document.getElementById('smartBlockInput').value = '';
  if (currentUser) {
    showSyncStatus('Syncing blocklist...');
    await saveBlockedSitesToCloud(merged);
    hideSyncStatus();
  }
});
  });
});

// ── Manual Blocker ──
document.getElementById('addSiteBtn').addEventListener('click', addSite);
document.getElementById('blockerInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addSite();
});

function addSite() {
  const input = document.getElementById('blockerInput');
  let domain = input.value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (!domain) return;
  chrome.storage.local.get(['blockedSites'], (data) => {
    const sites = data.blockedSites || [];
    if (sites.includes(domain)) return;
    sites.push(domain);
    chrome.storage.local.set({ blockedSites: sites, blockedCount: sites.length }, async () => {
  renderBlockedSites();
  loadStats();
  chrome.runtime.sendMessage({ action: 'updateBlocklist', sites });
  if (currentUser) {
    showSyncStatus('Syncing blocklist...');
    await saveBlockedSitesToCloud(sites);
    hideSyncStatus();
  }
});
  });
  input.value = '';
}

function removeSite(domain) {
  chrome.storage.local.get(['blockedSites'], (data) => {
    const sites = (data.blockedSites || []).filter(s => s !== domain);
    chrome.storage.local.set({ blockedSites: sites, blockedCount: sites.length }, async () => {
  renderBlockedSites();
  loadStats();
  chrome.runtime.sendMessage({ action: 'updateBlocklist', sites });
  if (currentUser) {
    showSyncStatus('Syncing blocklist...');
    await saveBlockedSitesToCloud(sites);
    hideSyncStatus();
  }
});
  });
}

function renderBlockedSites() {
  chrome.storage.local.get(['blockedSites'], (data) => {
    const sites = data.blockedSites || [];
    const list = document.getElementById('blockedList');
    document.getElementById('statBlocked').textContent = sites.length;
    if (sites.length === 0) {
      list.innerHTML = '<div class="empty-state">No sites blocked yet.</div>';
      return;
    }
    list.innerHTML = sites.map(s => `
      <li class="blocked-item">
        <div class="blocked-domain"><div class="blocked-dot"></div>${s}</div>
        <button class="todo-del" data-domain="${s}">✕</button>
      </li>
    `).join('');
    document.querySelectorAll('#blockedList .todo-del').forEach(btn => {
      btn.addEventListener('click', () => removeSite(btn.dataset.domain));
    });
  });
}

// ── Focus Chat ──
document.getElementById('sendBtn').addEventListener('click', sendChat);
document.getElementById('chatInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendChat();
});
document.querySelectorAll('.chat-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.getElementById('chatInput').value = chip.dataset.q;
    sendChat();
  });
});

async function sendChat() {
  const input = document.getElementById('chatInput');
  const question = input.value.trim();
  if (!question) return;
  const messages = document.getElementById('chatMessages');
  const btn = document.getElementById('sendBtn');
  messages.innerHTML += `<div class="chat-msg user">${question}</div>`;
  input.value = '';
  btn.disabled = true;
  const loadingId = 'loading-' + Date.now();
  messages.innerHTML += `<div class="chat-msg ai" id="${loadingId}"><div class="msg-label">✦ AI Study Assistant</div>Thinking...</div>`;
  messages.scrollTop = messages.scrollHeight;
  const prompt = `You are a concise study assistant in a Chrome extension popup. Student asked: "${question}". Answer in max 3 sentences. Be clear and direct. For CS concepts give a one-line example.`;
  try {
    const reply = await callGemini(prompt);
    document.getElementById(loadingId).innerHTML = `<div class="msg-label">✦ AI Study Assistant</div>${reply}`;
  } catch(e) {
    document.getElementById(loadingId).innerHTML = `<div class="msg-label">✦ AI Study Assistant</div>Sorry, couldn't connect.`;
  } finally {
    btn.disabled = false;
    messages.scrollTop = messages.scrollHeight;
  }
}

// ── Init ──
document.addEventListener('DOMContentLoaded', () => {
  syncTimerFromBackground();  // ← add this line
  loadStats();
  renderTodos();
  renderBlockedSites();
  document.querySelectorAll('.duration-btn')[0]?.classList.add('active');
});
document.getElementById('clearLogsBtn').addEventListener('click', () => {
  chrome.storage.local.remove(['errorLogs'], () => {
    document.getElementById('errorLogSection').style.display = 'none';
  });
});