import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withEnabledBlockingInitialNavigation,
  withInMemoryScrolling,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { ActivityService } from './core/activity.service';
import { AuthService } from './core/auth.service';
import { CompaniesService } from './core/companies.service';
import { DataService } from './core/db.service';
import { MovementsService } from './core/movements.service';
import { ProductsService } from './core/products.service';
import { SettingsService } from './core/settings.service';

/**
 * BRANCH-ONLY DIAGNOSTIC (autocomplete-fix): surface Angular render errors
 * as a visible red banner so they can be read without DevTools. Angular's
 * default ErrorHandler only logs to console.error, which is why the
 * window-error banner in main.ts never fired for the blank pages.
 * DO NOT merge this to main — remove before merging.
 */
class MirsadErrorHandler implements ErrorHandler {
  handleError(error: unknown): void {
    console.error(error);
    try {
      const msg = error instanceof Error ? error.stack || error.message : String(error);
      let box = document.getElementById('mirsad-error-banner');
      if (!box) {
        box = document.createElement('div');
        box.id = 'mirsad-error-banner';
        box.style.cssText =
          'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#b91c1c;color:#fff;padding:12px 14px;font:13px/1.5 monospace;white-space:pre-wrap;word-break:break-word;direction:ltr;text-align:left;max-height:45vh;overflow:auto';
        document.body.appendChild(box);
      }
      box.textContent += (box.textContent ? '\n---\n' : '') + 'ANGULAR: ' + msg;
    } catch {
      /* ignore */
    }
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: MirsadErrorHandler },
    provideRouter(
      routes,
      withEnabledBlockingInitialNavigation(),
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
    ),
    // Opens IndexedDB, seeds the default admin and restores the session before the first navigation.
    provideAppInitializer(() => {
      const db = inject(DataService);
      const auth = inject(AuthService);
      const companies = inject(CompaniesService);
      const products = inject(ProductsService);
      const movements = inject(MovementsService);
      const activity = inject(ActivityService);
      const settings = inject(SettingsService);
      return (async () => {
        await db.init();
        await auth.init();
        await Promise.all([
          companies.init(),
          products.init(),
          movements.init(),
          activity.init(),
          settings.init(),
        ]);
      })();
    }),
    provideServiceWorker('ngsw-config.json', { enabled: !isDevMode() }),
  ],
};
