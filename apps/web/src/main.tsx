import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/tokens.css';
import './styles/v9.css';
import './styles/resort.css';
import { App } from './App';
import { AdminConsole } from './admin/AdminConsole';
// CHANAD 1.3: arbitrary query strings cannot switch app pages. Preserve only
// Telegram WebApp bootstrap parameters so the Mini App identity flow is not broken.
if (window.location.search) {
  const incoming = new URLSearchParams(window.location.search);
  const telegram = new URLSearchParams();
  for (const [key, value] of incoming.entries()) if (['tgWebAppData','tgWebAppVersion','tgWebAppPlatform','tgWebAppThemeParams','tgWebAppBotInline','tgWebAppStartParam','tgWebAppShowSettings','tgWebAppFullscreen','tgWebAppColorScheme'].includes(key)) telegram.set(key, value);
  window.location.replace('/' + (telegram.size ? `?${telegram.toString()}` : ''));
}
const isAdmin = () => window.location.hash.startsWith('#admin');
window.addEventListener('hashchange', () => window.location.reload());
ReactDOM.createRoot(document.getElementById('root')!).render(
<React.StrictMode>
{isAdmin() ? <AdminConsole /> : <App />}
</React.StrictMode>
);
