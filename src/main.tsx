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

// Register PWA Service Worker with automatic background update
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
