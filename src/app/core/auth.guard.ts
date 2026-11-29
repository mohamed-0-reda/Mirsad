import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { Permission } from './models';
import { ToastService } from '../shared/toasts/toast.service';

/** Blocks navigation until the session is restored, then requires a logged-in user. */
export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.whenReady();
  return auth.currentUser() ? true : router.createUrlTree(['/login']);
};

export function permissionGuard(permission: Permission): CanActivateFn {
  return async () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const toast = inject(ToastService);
    await auth.whenReady();
    if (!auth.currentUser()) return router.createUrlTree(['/login']);
    if (auth.can(permission)) return true;
    toast.warning('ليست لديك صلاحية للوصول إلى هذه الصفحة');
    return router.createUrlTree(['/']);
  };
}
