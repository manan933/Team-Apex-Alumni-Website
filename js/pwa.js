/**
 * ==========================================================================
 * PWA CLIENT MANAGER (`js/pwa.js`)
 * Service Worker Registration & Network Status Alerts
 * ==========================================================================
 */

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((registration) => {
        console.log('[PWA] Service Worker registered with scope:', registration.scope);

        registration.addEventListener('updatefound', () => {
          const installingWorker = registration.installing;
          if (installingWorker) {
            installingWorker.addEventListener('statechange', () => {
              if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
                console.log('[PWA] New version available! Content will update on next refresh.');
              }
            });
          }
        });
      })
      .catch((error) => {
        console.warn('[PWA] Service Worker registration failed:', error);
      });
  });
}

window.addEventListener('online', () => {
  showNetworkToast('You are back online.', 'success');
});

window.addEventListener('offline', () => {
  showNetworkToast('You are currently offline. Viewing cached content.', 'warning');
});

function showNetworkToast(message, type = 'info') {
  let toast = document.getElementById('pwa-network-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'pwa-network-toast';
    toast.className = 'pwa-toast';
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.className = `pwa-toast is-visible pwa-toast-${type}`;

  setTimeout(() => {
    toast.classList.remove('is-visible');
  }, 4000);
}
