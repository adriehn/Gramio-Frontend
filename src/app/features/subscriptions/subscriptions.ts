import {
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
  OnInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { filter, finalize, map, of, switchMap, take } from 'rxjs';

import { AuthService } from '../../core/services/auth.service';
import { SubscriptionService } from '../../core/services/subscription.service';
import {
  SubscriptionPlan,
  UserSubscriptionState,
} from '../../core/models/subscription.model';

@Component({
  selector: 'app-subscriptions',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './subscriptions.html',
  styleUrl: './subscriptions.css',
})
export class SubscriptionsComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly subscriptionService = inject(SubscriptionService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly authLoading$ = toObservable(this.auth.isLoading);

  readonly plans = signal<SubscriptionPlan[]>([]);
  readonly subscriptionState = signal<UserSubscriptionState | null>(null);

  readonly isPlansLoading = signal(true);
  readonly isAccountLoading = signal(true);
  readonly isCancelling = signal(false);
  readonly checkoutPlanId = signal<string | null>(null);
  readonly showCancelConfirmation = signal(false);

  readonly pageError = signal<string | null>(null);
  readonly pageNotice = signal<string | null>(null);
  readonly isStartingTrial = signal(false);

  // Señales para usuarios de prueba gratis
  readonly isTrialAvailable = computed(() => {
    return this.subscriptionState()?.trial?.available ?? false;
  });

  readonly isTrialActive = computed(() => {
    return this.subscriptionState()?.trial?.active ?? false;
  });

  readonly trialDaysRemaining = computed(() => {
    const state = this.subscriptionState();
    if (!state?.trial?.active || !state.trial.expiresAt) return 0;

    const diff = new Date(state.trial.expiresAt).getTime() - Date.now();
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  });

  readonly accountStateForView = computed(() =>
    this.auth.isAuthenticated() ? this.subscriptionState() : null,
  );
  startFreeTrial(): void {
    if (this.isStartingTrial() || !this.auth.isAuthenticated()) return;

    this.isStartingTrial.set(true);
    this.pageError.set(null);

    this.subscriptionService.startFreeTrial().pipe(
      finalize(() => this.isStartingTrial.set(false)),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (state) => {
        this.subscriptionState.set(state);
        this.pageNotice.set('¡Tu prueba gratuita de 7 días ya está activa! Empezá a disfrutar de Gramio Premium.');
      },
      error: (error: unknown) => {
        this.pageError.set(
          this.getErrorMessage(error, 'No se pudo activar la prueba gratuita. Intentá de nuevo.')
        );
      }
    });
  }
  readonly hasPremiumAccess = computed(
    () => this.subscriptionState()?.hasPremiumAccess ?? false,
  );

  readonly currentPlanName = computed(() => {
    const state = this.subscriptionState();
    if (!state) return 'Plan gratuito';

    return (
      state.planDetails?.name ??
      this.plans().find((plan) => plan.id === state.accessPlan)?.name ??
      (state.accessPlan === 'free' ? 'Plan gratuito' : 'Plan Premium')
    );
  });

  readonly isPending = computed(
    () => this.subscriptionState()?.status === 'pending',
  );

  readonly canCancel = computed(
    () => this.subscriptionState()?.status === 'authorized',
  );

  readonly hasCancelledPaidPeriod = computed(() => {
    const state = this.subscriptionState();
    return state?.status === 'cancelled' && state.hasPremiumAccess;
  });

  ngOnInit(): void {
    this.loadPlans();

    // Espera a que Supabase termine de restaurar la sesión antes de consultar /me.
    this.authLoading$
      .pipe(
        filter((isLoading) => !isLoading),
        take(1),
        switchMap(() => {
          if (!this.auth.isAuthenticated()) {
            this.isAccountLoading.set(false);
            return of(null);
          }

          // Reemplaza getMySubscription() por syncAfterPayment()
          return this.subscriptionService.syncAfterPayment().pipe(
            finalize(() => this.isAccountLoading.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (state) => this.subscriptionState.set(state),
        error: (error: unknown) => {
          this.pageError.set(
            this.getErrorMessage(
              error,
              'No se pudo cargar el estado de tu suscripción.',
            ),
          );
        },
      });
  }

  loadPlans(): void {
    this.isPlansLoading.set(true);
    this.subscriptionService
      .getPlans()
      .pipe(
        finalize(() => this.isPlansLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (plans) => this.plans.set(plans),
        error: (error: unknown) => {
          this.pageError.set(
            this.getErrorMessage(error, 'No se pudieron cargar los planes.'),
          );
        },
      });
  }

  startCheckout(plan: SubscriptionPlan): void {
    if (plan.price_ars <= 0 || this.checkoutPlanId() || this.isCancelling()) {
      return;
    }

    if (!this.auth.isAuthenticated()) {
      void this.router.navigate(['/login'], {
        queryParams: { returnUrl: '/planes' },
      });
      return;
    }

    if (this.hasPremiumAccess()) {
      this.pageNotice.set(
        'Ya tenés acceso Premium. Podés contratar otro plan cuando finalice tu período vigente.',
      );
      return;
    }

    if (this.isPending()) {
      this.pageNotice.set(
        'Tenés un checkout pendiente. Continuá el pago desde el enlace de tu suscripción.',
      );
      return;
    }

    this.pageError.set(null);
    this.pageNotice.set(null);
    this.checkoutPlanId.set(plan.id);

    this.subscriptionService
      .createCheckout(plan.id)
      .pipe(
        finalize(() => this.checkoutPlanId.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (checkout) => {
          // El checkout se completa en Mercado Pago; el regreso a Gramio
          // vuelve a cargar el estado real desde el backend.
          window.location.assign(checkout.checkoutUrl);
        },
        error: (error: unknown) => {
          this.pageError.set(
            this.getErrorMessage(
              error,
              'No se pudo iniciar el checkout. Intentá nuevamente.',
            ),
          );
        },
      });
  }

  goToLogin(): void {
    void this.router.navigate(['/login'], {
      queryParams: { returnUrl: '/planes' },
    });
  }

  continuePendingCheckout(): void {
    const checkoutUrl = this.subscriptionState()?.subscription?.checkout_url;
    if (checkoutUrl) {
      window.location.assign(checkoutUrl);
    }
  }

  requestCancellation(): void {
    this.pageError.set(null);
    this.pageNotice.set(null);
    this.showCancelConfirmation.set(true);
  }

  dismissCancellation(): void {
    if (!this.isCancelling()) {
      this.showCancelConfirmation.set(false);
    }
  }

  confirmCancellation(): void {
    if (this.isCancelling() || !this.canCancel()) return;

    this.isCancelling.set(true);
    this.pageError.set(null);
    this.pageNotice.set(null);

    this.subscriptionService
      .cancelSubscription()
      .pipe(
        switchMap((result) =>
          this.subscriptionService
            .getMySubscription()
            .pipe(map((state) => ({ result, state }))),
        ),
        finalize(() => {
          this.isCancelling.set(false);
          this.showCancelConfirmation.set(false);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ result, state }) => {
          this.subscriptionState.set(state);
          this.pageNotice.set(
            state.hasPremiumAccess
              ? `Renovación cancelada. Conservás ${this.currentPlanName()} hasta ${this.formatDate(state.accessUntil)}.`
              : result.message || 'La renovación fue cancelada correctamente.',
          );
        },
        error: (error: unknown) => {
          this.pageError.set(
            this.getErrorMessage(
              error,
              'No se pudo cancelar la renovación. Intentá nuevamente.',
            ),
          );
        },
      });
  }

  isCurrentPlan(plan: SubscriptionPlan): boolean {
    return this.subscriptionState()?.accessPlan === plan.id;
  }

  isPendingPlan(plan: SubscriptionPlan): boolean {
    const state = this.subscriptionState();
    return state?.status === 'pending' && state.subscription?.plan_id === plan.id;
  }

  formatPrice(price: number): string {
    if (price <= 0) return 'Gratis';

    return new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      maximumFractionDigits: 0,
    }).format(price);
  }

  formatBillingPeriod(plan: SubscriptionPlan): string {
    if (plan.price_ars <= 0) return 'sin cargo';

    const frequency = Number(plan.frequency) || 1;
    const type = plan.frequency_type?.toLowerCase();

    if (type === 'months' && frequency === 1) return 'por mes';
    if (type === 'months' && frequency === 12) return 'por año';
    if (type === 'years' && frequency === 1) return 'por año';
    if (type === 'days' && frequency === 1) return 'por día';

    const unit =
      type === 'months'
        ? 'meses'
        : type === 'years'
          ? 'años'
          : type === 'days'
            ? 'días'
            : type || 'períodos';

    return `cada ${frequency} ${unit}`;
  }

  formatDate(value: string | null | undefined): string {
    if (!value) return 'Sin fecha disponible';

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Sin fecha disponible';

    return new Intl.DateTimeFormat('es-AR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  }

  statusLabel(status: string | undefined): string {
    switch (status) {
      case 'authorized':
        return 'Activa';
      case 'pending':
        return 'Pendiente de autorización';
      case 'cancelled':
      case 'canceled':
        return 'Renovación cancelada';
      case 'failed':
        return 'No completada';
      case 'paused':
        return 'Pausada';
      default:
        return 'Plan gratuito';
    }
  }

  private getErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      const message = error.error?.message;
      if (typeof message === 'string' && message.trim()) return message;
    }

    if (error instanceof Error && error.message) return error.message;
    return fallback;
  }
}
