import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

if (import.meta.env.PROD) {
  let reloading = false;
  const triggerReload = async () => {
    if (reloading) return;
    reloading = true;
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // Ignore cache clear issues
    }
    window.location.reload();
  };

  let swReg: ServiceWorkerRegistration | null = null;

  const checkForUpdate = async () => {
    if (!navigator.onLine) return;
    try {
      if (swReg) {
        swReg.update().catch(() => {});
      }
      const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { version?: string };
      if (data.version && data.version !== __APP_VERSION__) {
        await triggerReload();
      }
    } catch {
      // Offline or transient network error — ignore cleanly
    }
  };

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          swReg = reg;
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                void triggerReload();
              }
            });
          });
          void checkForUpdate();
        })
        .catch(() => {
          void checkForUpdate();
        });
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      void triggerReload();
    });
  } else {
    window.addEventListener('load', () => {
      void checkForUpdate();
    });
  }

  // Auto-check whenever user returns to the app, reconnects, or every 30s
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForUpdate();
    }
  });
  window.addEventListener('focus', () => {
    void checkForUpdate();
  });
  window.addEventListener('online', () => {
    void checkForUpdate();
  });
  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkForUpdate();
    }
  }, 30_000);
}
