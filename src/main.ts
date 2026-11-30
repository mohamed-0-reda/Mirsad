import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

declare global {
  interface Window {
    /** Hides the pre-boot splash screen (defined inline in index.html). */
    __mirsadHideSplash?: () => void;
  }
}

bootstrapApplication(App, appConfig)
  .then(() => {
    // Let the splash animation play out (~1.8s) before fading it away.
    // With reduced motion, fade out quickly instead.
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const minMs = reduced ? 500 : 1800;
    window.setTimeout(() => window.__mirsadHideSplash?.(), Math.max(0, minMs - performance.now()));
  })
  .catch((err) => console.error(err));
