// ── Firebase Config — fill in your values ──
const firebaseConfig = {
  apiKey: "AIzaSyDSLk4e7YKTz1oEoUFeTPBDhMS0qBKmsrk",
  authDomain: "study-focus-eb291.firebaseapp.com",
  projectId: "study-focus-eb291",
  storageBucket: "study-focus-eb291.firebasestorage.app",
  messagingSenderId: "589920312037",
  appId: "1:589920312037:web:6c7e3cf6983c4d7f3a120c"
};
// ── Initialize Firebase ──
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const auth = firebase.auth();

// ── Sign in using chrome.identity (correct way for extensions) ──
async function signInWithGoogle() {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive: true }, async (token) => {
      if (chrome.runtime.lastError || !token) {
        console.error('Auth error:', chrome.runtime.lastError);
        reject(chrome.runtime.lastError);
        return;
      }
      try {
        const credential = firebase.auth.GoogleAuthProvider.credential(null, token);
        const result = await auth.signInWithCredential(credential);
        resolve(result.user);
      } catch(e) {
        reject(e);
      }
    });
  });
}

async function signOut() {
  return new Promise((resolve) => {
    chrome.identity.getAuthToken({ interactive: false }, (token) => {
      if (token) {
        chrome.identity.removeCachedAuthToken({ token }, async () => {
          await auth.signOut();
          resolve();
        });
      } else {
        auth.signOut().then(resolve);
      }
    });
  });
}

// ── Listen for auth state changes ──
function onAuthStateChanged(callback) {
  auth.onAuthStateChanged(callback);
}

// ── Save todos to Firestore ──
async function saveTodosToCloud(todos) {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await db.collection('users').doc(user.uid).set({ todos,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
  } catch(e) { await logError('saveTodosToCloud', e) }
}

// ── Load todos from Firestore ──
async function loadTodosFromCloud() {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const doc = await db.collection('users').doc(user.uid).get();
    return doc.exists ? doc.data().todos : [];
  } catch(e) {await logError('loadTodosFromCloud', e);
     return null; }
}

// ── Save stats to Firestore ──
async function saveStatsToCloud(stats) {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await db.collection('users').doc(user.uid).set({ stats,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
  } catch(e) { await logError('saveStatsToCloud', e); }
}

// ── Load stats from Firestore ──
async function loadStatsFromCloud() {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const doc = await db.collection('users').doc(user.uid).get();
    return doc.exists ? doc.data().stats : null;
  } catch(e) { await logError('loadStatsFromCloud', e)
    return null; }
}

// ── Save blocked sites to Firestore ──
async function saveBlockedSitesToCloud(sites) {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await db.collection('users').doc(user.uid).set({ blockedSites: sites,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
  } catch(e) { await logError('saveBlockedSitesToCloud', e);
    console.error('Save blocked sites failed:', e); }
}

// ── Load blocked sites from Firestore ──
async function loadBlockedSitesFromCloud() {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const doc = await db.collection('users').doc(user.uid).get();
    return doc.exists ? doc.data().blockedSites : null;
  } catch(e) { await logError('loadBlockedSitesFromCloud', e);
    return null; }
}
// ── Error Logger ──
async function logError(source, error) {
  const entry = {
    source,
    message: error?.message || String(error),
    timestamp: new Date().toISOString(),
    code: error?.code || 'unknown'
  };

  chrome.storage.local.get(['errorLogs'], (data) => {
    const logs = data.errorLogs || [];
    logs.unshift(entry); // newest first
    const trimmed = logs.slice(0, 50); // keep last 50 errors only
    chrome.storage.local.set({ errorLogs: trimmed });
  });

  console.error(`[StudyFocus][${source}]`, error);
}