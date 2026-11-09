import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map, Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import {
  CancelSubscriptionResponse,
  CreateCheckoutResponse,
  SubscriptionApiResponse,
  SubscriptionPlan,
  UserSubscriptionState,
} from '../models/subscription.model';

@Injectable({
  providedIn: 'root',
})
export class SubscriptionService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/api/subscriptions`;

  /** Obtiene los planes que el backend tiene habilitados. */
  getPlans(): Observable<SubscriptionPlan[]> {
    return this.http
      .get<SubscriptionApiResponse<SubscriptionPlan[]>>(
        `${this.baseUrl}/plans`,
      )
      .pipe(
        map((response) => {
          if (!response?.success || !Array.isArray(response.data)) {
            throw new Error(
              response?.message || 'No se pudieron obtener los planes disponibles.',
            );
          }

          return response.data.map((plan) => ({
            ...plan,
            price_ars: Number(plan.price_ars),
            frequency: Number(plan.frequency),
          }));
        }),
      );
  }

  /** Obtiene el plan y el estado de suscripción del usuario autenticado. */
  getMySubscription(): Observable<UserSubscriptionState> {
    return this.http
      .get<SubscriptionApiResponse<Partial<UserSubscriptionState> & { plan?: string }>>(
        `${this.baseUrl}/me`,
      )
      .pipe(
        map((response) => {
          if (!response?.success || !response.data) {
            throw new Error(
              response?.message || 'No se pudo consultar tu suscripción.',
            );
          }

          const data = response.data;
          const subscription = data.subscription ?? null;
          const accessPlan = data.accessPlan ?? data.plan ?? 'free';
          const status = data.status ?? subscription?.status ?? 'free';
          const accessUntil =
            data.accessUntil ?? subscription?.access_until ?? null;

          return {
            accessPlan,
            // `accessPlan` lo determina el backend; el frontend no concede
            // acceso por su cuenta ni sustituye la autorización del servidor.
            hasPremiumAccess:
              data.hasPremiumAccess ?? accessPlan !== 'free',
            accessUntil,
            status,
            subscription,
            planDetails: data.planDetails ?? null,
          };
        }),
      );
  }

  /** Crea una suscripción pendiente y devuelve la URL de Mercado Pago. */
  createCheckout(planId: string): Observable<CreateCheckoutResponse> {
    return this.http
      .post<SubscriptionApiResponse<CreateCheckoutResponse>>(
        `${this.baseUrl}/checkout`,
        { planId },
      )
      .pipe(
        map((response) => {
          if (!response?.success || !response.data?.checkoutUrl) {
            throw new Error(
              response?.message || 'Mercado Pago no devolvió el enlace de pago.',
            );
          }

          return response.data;
        }),
      );
  }

  /** Cancela la renovación automática de la suscripción actual. */
  cancelSubscription(): Observable<CancelSubscriptionResponse> {
    return this.http
      .post<SubscriptionApiResponse<CancelSubscriptionResponse>>(
        `${this.baseUrl}/cancel`,
        {},
      )
      .pipe(
        map((response) => {
          if (!response?.success || !response.data) {
            throw new Error(
              response?.message || 'No se pudo cancelar la renovación.',
            );
          }

          return response.data;
        }),
      );
  }
}
