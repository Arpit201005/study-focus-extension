// Get blocked domain from URL parameter
function getBlockedDomain() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('site')) return params.get('site');
    if (document.referrer) return new URL(document.referrer).hostname;
    return 'this site';
  } catch(e) {
    return 'this site';
  }
}

document.getElementById('blockedDomain').textContent = getBlockedDomain();

// Go back button
document.getElementById('goBackBtn').addEventListener('click', () => {
  if (history.length > 1) {
    history.back();
  } else {
    window.close();
  }
});

// Proceed anyway — temporarily remove the site from rules
document.getElementById('proceedBtn').addEventListener('click', () => {
  if (confirm('Are you sure? This will interrupt your focus session.')) {
    history.back();
  }
});