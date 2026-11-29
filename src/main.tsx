import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register PWA Service Worker with automatic background update
registerSW({ immediate: true });

// Bridge React 18 secret internals expected by @zoom/meetingsdk/embedded when dynamically loaded under React 19
const reactMutable = React as unknown as Record<string, unknown>;
if (!reactMutable.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED) {
  const clientInternals =
    (reactMutable.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE as
      | Record<string, unknown>
      | undefined) ?? {};
  reactMutable.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED = {
    ReactCurrentOwner: { current: null },
    ReactCurrentDispatcher: { current: null },
    ReactCurrentBatchConfig: { transition: null },
    ReactCurrentActQueue: { current: null },
    ...clientInternals,
  };
}

createRoot(document.getElementById('root')!).render(<App />);
