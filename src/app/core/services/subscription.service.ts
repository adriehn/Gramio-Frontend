import { inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map, Observable, tap, finalize, switchMap } from 'rxjs';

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

  // Estado de suscripción disponible para toda la aplicación.
  readonly subscriptionState = signal<UserSubscriptionState | null>(null);
  readonly hasPremiumAccess = signal(false);
  readonly subscriptionLoading = signal(true);

  // Estado del modal Premium.
  readonly premiumModalOpen = signal(false);
  readonly premiumFeature = signal<string | null>(null);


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
            throw new Error(response?.message || 'No se pudo consultar tu suscripción.',);
          }

          const data = response.data;
          const subscription = data.subscription ?? null;
          const accessPlan = data.accessPlan ?? data.plan ?? 'free';
          const status = data.status ?? subscription?.status ?? 'free';
          const accessUntil =
            data.accessUntil ?? subscription?.access_until ?? null;

          return {
            accessPlan,
            hasPremiumAccess:
              data.hasPremiumAccess ?? accessPlan !== 'free',
            accessUntil,
            status,
            subscription,
            planDetails: data.planDetails ?? null,
            trial: data.trial 
          };
        }), tap((state) => {
          this.subscriptionState.set(state);
          this.hasPremiumAccess.set(state.hasPremiumAccess);
        }),
      );
  }


  /** Inicia la prueba gratuita de 7 días. */
  startFreeTrial(): Observable<UserSubscriptionState> {
    return this.http
      .post<SubscriptionApiResponse<any>>(
        `${this.baseUrl}/trial/start`,
        {}
      )
      .pipe(
        // Si tiene éxito, recargamos el estado completo automáticamente
        switchMap(() => this.refreshSubscription())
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

  /** Solicita la apertura del modal Premium. */
  openPremiumModal(feature?: string): void {
    this.premiumFeature.set(feature ?? null);
    this.premiumModalOpen.set(true);
  }

  /** Cierra el modal Premium. */
  closePremiumModal(): void {
    this.premiumModalOpen.set(false);
    this.premiumFeature.set(null);
  }

  /** Actualiza el estado de suscripción desde el backend. */
  refreshSubscription(): Observable<UserSubscriptionState> {
    this.subscriptionLoading.set(true);

    return this.getMySubscription().pipe(
      finalize(() => this.subscriptionLoading.set(false)),
    );
  }
  /**
   * Restablece el estado de suscripción a su valor inicial.
   */
  resetSubscriptionState(): void {
    this.subscriptionState.set(null);
    this.hasPremiumAccess.set(false);
    this.subscriptionLoading.set(false);
  }
}
