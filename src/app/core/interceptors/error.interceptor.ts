
import {
  HttpInterceptorFn,
  HttpErrorResponse,
} from '@angular/common/http';

import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';

import { NotificationService } from '../services/notification.service';
import { SubscriptionService } from '../services/subscription.service';

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const notificationService = inject(NotificationService);
  const subscriptionService = inject(SubscriptionService);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      const apiError = error.error as {
        message?: string;
        code?: string;
        feature?: string;
      } | null;

      // No mostrar una notificación genérica para bloqueos Premium.
      if (
        error.status === 403 &&
        apiError?.code === 'PREMIUM_REQUIRED'
      ) {
        subscriptionService.openPremiumModal(
          apiError.feature,
        );

        return throwError(() => error);
      }

      let errorMessage =
        'Ocurrió un error inesperado en el servidor.';

      if (apiError?.message) {
        errorMessage = apiError.message;
      } else if (error.status === 0) {
        errorMessage =
          'No se pudo conectar con el servidor. Verifique su conexión.';
      } else if (error.status === 401) {
        errorMessage =
          'Sesión expirada o no autorizada. Por favor inicie sesión nuevamente.';
      } else if (error.status === 403) {
        errorMessage =
          'No cuenta con los permisos necesarios para realizar esta acción.';
      }

      notificationService.show(errorMessage, 'error');

      return throwError(() => error);
    }),
  );
};
