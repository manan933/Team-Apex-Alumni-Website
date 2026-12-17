/**
 * ==========================================================================
 * PWA CLIENT MANAGER & VERCEL SPEED INSIGHTS (`js/pwa.js`)
 * Service Worker Registration, Network Status Alerts & Web Vitals Telemetry
 * ==========================================================================
 */

(function initVercelSpeedInsights() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!window.si) {
    window.si = function siQueue(...params) {
      window.siq = window.siq || [];
      window.siq.push(params);
    };
  }
  const host = String(window.location.hostname || '').toLowerCase();
  if (!host || host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
    return;
  }
  const src = '/_vercel/speed-insights/script.js';
  if (document.head.querySelector(`script[src*="${src}"]`)) return;

  const script = document.createElement('script');
  script.src = src;
  script.defer = true;
  script.dataset.sdkn = '@vercel/speed-insights';
  script.dataset.sdkv = '2.1.1';
  script.dataset.route = window.location.pathname || '/';
  document.head.appendChild(script);
})();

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
