import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

declare global {
  interface Window {
    /** Hides the pre-boot splash screen (defined inline in index.html). */
    __mirsadHideSplash?: () => void;
  }
}

// TEMPORARY DIAGNOSTIC (remove after the blank-pages bug is fixed):
// surface any runtime error as a visible banner so it can be read without DevTools.
function showBootError(text: string): void {
  try {
    let box = document.getElementById('mirsad-error-banner');
    if (!box) {
      box = document.createElement('div');
      box.id = 'mirsad-error-banner';
      box.style.cssText =
        'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#b91c1c;color:#fff;padding:12px 14px;font:13px/1.5 monospace;white-space:pre-wrap;word-break:break-word;direction:ltr;text-align:left;max-height:45vh;overflow:auto';
      document.body.appendChild(box);
    }
    box.textContent += (box.textContent ? '\n---\n' : '') + text;
  } catch {
    /* ignore */
  }
}
window.addEventListener(
  'error',
  (e) => {
    const err = (e as ErrorEvent).error;
    showBootError('ERROR: ' + (e as ErrorEvent).message + '\n' + (err?.stack || ''));
  },
  true,
);
window.addEventListener('unhandledrejection', (e) => {
  const reason = (e as PromiseRejectionEvent).reason;
  showBootError('UNHANDLED: ' + String(reason?.stack || reason));
});

bootstrapApplication(App, appConfig)
  .then(() => {
    // Let the splash animation play out (~1.8s) before fading it away.
    // With reduced motion, fade out quickly instead.
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const minMs = reduced ? 500 : 1800;
    window.setTimeout(() => window.__mirsadHideSplash?.(), Math.max(0, minMs - performance.now()));
  })
  .catch((err) => {
    console.error(err);
    showBootError('BOOTSTRAP FAILED: ' + (err?.stack || err));
  });
