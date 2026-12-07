import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Ensure <link rel="manifest"> is present and points to the Parent manifest on /parent before PWA registration
if (typeof document !== 'undefined') {
  let manifestEl = document.querySelector('link[rel="manifest"]');
  if (!manifestEl) {
    manifestEl = document.createElement('link');
    manifestEl.setAttribute('rel', 'manifest');
    document.head.appendChild(manifestEl);
  }
  if (window.location.pathname.startsWith('/parent')) {
    manifestEl.setAttribute('href', '/parent-manifest.webmanifest');
  } else if (!manifestEl.getAttribute('href')) {
    manifestEl.setAttribute('href', '/manifest.webmanifest');
  }
}

// Register PWA Service Worker only in production; clean up any stale dev SW in dev mode
if (import.meta.env.PROD) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      void updateSW(true);
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      void registration.update();
      window.addEventListener('focus', () => {
        void registration.update();
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void registration.update();
        }
      });
    },
  });

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    let reloadingForSwUpdate = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!reloadingForSwUpdate) {
        reloadingForSwUpdate = true;
        window.location.reload();
      }
    });
  }
} else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((regs) => {
    for (const reg of regs) {
      void reg.unregister();
    }
  });
}

createRoot(document.getElementById('root')!).render(<App />);
