// BoxLens dashboards entry point. Bootstraps the theme, mounts the shell,
// starts the router, and polls /api/v1/health for the footer status.
import './dashboards/framework/styles.css';
import { initTheme } from './dashboards/framework/theme';
import { mountShell, pollHealth } from './dashboards/shell';

initTheme();

const root = document.getElementById('app');
if (!root) throw new Error('#app mount point missing');

const shell = mountShell(root);

// Poll platform health every 60s for the footer "Last update X ago" line.
void pollHealth(shell);
setInterval(() => void pollHealth(shell), 60_000);

// Privacy-friendly analytics (Plausible, GDPR-compliant, no cookies). Opt-in:
// set VITE_PLAUSIBLE_DOMAIN at build time to enable; stays a no-op otherwise.
const plausibleDomain = import.meta.env.VITE_PLAUSIBLE_DOMAIN;
if (typeof plausibleDomain === 'string' && plausibleDomain) {
  const s = document.createElement('script');
  s.defer = true;
  s.src = 'https://plausible.io/js/script.js';
  s.setAttribute('data-domain', plausibleDomain);
  document.head.appendChild(s);
}

// Service worker — makes the "offline" claim real (the app shell is cached so
// the tool pages load without a network). Registered only in production, on
// window load, so it never slows first paint. The SW is network-first, so it
// can never strand users on a stale deploy.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      /* SW registration failing is non-fatal — the app still works online. */
    });
  });
}
