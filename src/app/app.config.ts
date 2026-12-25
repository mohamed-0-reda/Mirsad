import {
  ApplicationConfig,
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

/** True when running inside the Capacitor native shell (Android/iOS app). */
const isNativeApp = (): boolean =>
  !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
    ?.isNativePlatform?.();

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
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
    // No service worker inside the native app: it would pin an old cached
    // bundle instead of the assets shipped with each APK update.
    provideServiceWorker('ngsw-config.json', { enabled: !isDevMode() && !isNativeApp() }),
  ],
};
