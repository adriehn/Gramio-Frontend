import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { toObservable } from '@angular/core/rxjs-interop';
import { filter, map, take } from 'rxjs';

import { SubscriptionService } from '../services/subscription.service';
import { AuthService } from '../services/auth.service';

export const premiumGuard = (feature: string): CanActivateFn => {
  return () => {
    const auth = inject(AuthService);
    const subscription = inject(SubscriptionService);
    const router = inject(Router);

    // 1. Si no está logueado, lo mandamos al login
    if (!auth.isAuthenticated()) {
      return router.createUrlTree(['/login']);
    }

    // 2. Esperamos a que la suscripción termine de cargar
    return toObservable(subscription.subscriptionLoading).pipe(
      filter(isLoading => !isLoading),
      take(1),
      map(() => {
        // 3. Verificamos si es Premium
        if (subscription.hasPremiumAccess()) {
          return true; // Dejamos pasar
        }

        // 4. Si no es Premium, abrimos el modal y evitamos la navegación
        subscription.openPremiumModal(feature);
        return false;
      })
    );
  };
};