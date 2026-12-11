
import {
  Injectable,
  OnDestroy,
  computed,
  inject,
  signal
} from '@angular/core';
import { Session } from '@supabase/supabase-js';

import { SupabaseService } from './supabase.service';
import { AuthCredentials, UserProfile } from '../models/auth.model';
import { AppError } from '../models/app-error.model';
import { normalizeAppError } from '../utils/error-handler.util';
import { Subscription } from 'rxjs';
import { SubscriptionService } from './subscription.service';
import { Injector } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ProfileService } from './profile.service';

@Injectable({
  providedIn: 'root'
})
export class AuthService implements OnDestroy {
  private readonly supabase = inject(SupabaseService).client;
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private authSubscription: { unsubscribe: () => void } | null = null;
  private authStateVersion = 0;

  private resendCooldownInterval: number | null = null;

  readonly session = signal<Session | null>(null);
  readonly userProfile = signal<UserProfile | null>(null);
  readonly isLoading = signal(true);
  readonly currentError = signal<AppError | null>(null);

  // Verificación de email
  readonly needsEmailConfirmation = signal(false);
  readonly isResendingVerification = signal(false);
  readonly verificationResendSent = signal(false);
  readonly verificationResendError = signal<string | null>(null);
  readonly resendCooldown = signal(0);

  readonly isAuthenticated = computed(() => this.session() !== null);
  readonly userEmail = computed(() => this.userProfile()?.email ?? '');
  //suscription
  private readonly subscriptionService = inject(SubscriptionService);
  private subscriptionRequest: Subscription | null = null;
  private subscriptionUserId: string | null = null;
  constructor() {
    void this.initSession();
  }

  private async initSession(): Promise<void> {
    this.authSubscription = this.supabase.auth.onAuthStateChange(
      (_event, session) => {
        this.authStateVersion++;
        this.updateState(session);
        this.isLoading.set(false);
      }
    ).data.subscription;

    const initialVersion = this.authStateVersion;

    try {
      const { data, error } = await this.supabase.auth.getSession();

      if (error) {
        throw error;
      }

      if (this.authStateVersion === initialVersion) {
        this.updateState(data.session);
      }
    } catch (err) {
      if (this.authStateVersion === initialVersion) {
        this.currentError.set(
          normalizeAppError(
            err,
            'No se pudo recuperar la sesión activa.'
          )
        );

        this.updateState(null);
      }
    } finally {
      this.isLoading.set(false);
    }
  }

  private updateState(session: Session | null): void {
    this.session.set(session);

    const user = session?.user;

    // No hay sesión: limpiar el perfil y el estado de suscripción.
    if (!user) {
      this.userProfile.set(null);

      this.subscriptionRequest?.unsubscribe();
      this.subscriptionRequest = null;
      this.subscriptionUserId = null;

      this.subscriptionService.resetSubscriptionState();
      return;
    }

    this.userProfile.set({
      id: user.id,
      email: user.email ?? '',
      displayName: user.user_metadata?.['display_name']
    });

    // No volver a consultar la suscripción en cada renovación del token.
    if (this.subscriptionUserId === user.id) {
      return;
    }

    // Si cambió la cuenta, cancelar la consulta anterior y limpiar su estado.
    this.subscriptionRequest?.unsubscribe();
    this.subscriptionRequest = null;

    this.subscriptionService.resetSubscriptionState();
    this.subscriptionUserId = user.id;

    const userId = user.id;

    // Ejecutar después de que termine el callback de Supabase Auth.
    queueMicrotask(() => {
      // Evitar consultar si el usuario cerró sesión o cambió de cuenta.
      if (this.session()?.user.id !== userId) {
        return;
      }

      this.subscriptionRequest = this.subscriptionService
        .refreshSubscription()
        .subscribe({
          error: (error: unknown) => {
            console.error(
              'Error sincronizando la suscripción:',
              error
            );
          }
        });
    });
  }

  /**
   * Inicia sesión con email y contraseña.
   */
  async signIn(credentials: AuthCredentials): Promise<boolean> {
    this.clearError();

    try {
      const { data, error } = await this.supabase.auth.signInWithPassword(
        credentials
      );

      if (error) {
        throw error;
      }

      if (data.session) {
        this.updateState(data.session);
      }

      return true;
    } catch (err) {
      const errorCode = (err as { code?: string })?.code;

      if (errorCode === 'email_not_confirmed') {
        this.needsEmailConfirmation.set(true);
        return false;
      }

      this.currentError.set(
        normalizeAppError(
          err,
          'No fue posible iniciar sesión. Verificá tus credenciales.'
        )
      );

      return false;
    }
  }

  /**
   * Reenvía el correo de confirmación de cuenta.
   */
  async resendVerificationEmail(email: string): Promise<boolean> {
    if (
      this.isResendingVerification() ||
      this.resendCooldown() > 0
    ) {
      return false;
    }

    this.isResendingVerification.set(true);
    this.verificationResendSent.set(false);
    this.verificationResendError.set(null);

    try {
      const { error } = await this.supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/login`
        }
      });

      if (error) {
        throw error;
      }

      this.verificationResendSent.set(true);
      this.startResendCooldown();

      return true;
    } catch (err) {
      this.verificationResendError.set(
        normalizeAppError(
          err,
          'No se pudo reenviar el correo. Intentá nuevamente más tarde.'
        ).userMessage
      );

      return false;
    } finally {
      this.isResendingVerification.set(false);
    }
  }

  /**
   * Inicia el tiempo de espera entre reenvíos.
   */
  private startResendCooldown(): void {
    this.clearResendCooldown();

    this.resendCooldown.set(60);

    this.resendCooldownInterval = window.setInterval(() => {
      const remaining = this.resendCooldown();

      if (remaining <= 1) {
        this.clearResendCooldown();
        return;
      }

      this.resendCooldown.set(remaining - 1);
    }, 1000);
  }

  private clearResendCooldown(): void {
    if (this.resendCooldownInterval !== null) {
      window.clearInterval(this.resendCooldownInterval);
      this.resendCooldownInterval = null;
    }

    this.resendCooldown.set(0);
  }

  async signUp(credentials: AuthCredentials): Promise<boolean> {
    this.clearError();

    try {
      const { error } = await this.supabase.auth.signUp({
        ...credentials,
        options: {
          emailRedirectTo: `${window.location.origin}/login`
        }
      });

      if (error) {
        throw error;
      }

      return true;
    } catch (err) {
      this.currentError.set(
        normalizeAppError(
          err,
          'No fue posible registrar la cuenta. Verificá los datos ingresados.'
        )
      );

      return false;
    }
  }

  async signOut(): Promise<void> {
    this.clearError();

    try {
      const { error } = await this.supabase.auth.signOut();

      if (error) {
        throw error;
      }
    } catch (err) {
      this.currentError.set(
        normalizeAppError(
          err,
          'No se pudo cerrar la sesión correctamente.'
        )
      );
    }
  }

  async updateAccount(email: string, displayName: string): Promise<boolean> {
    this.clearError();

    try {
      const { error } = await this.supabase.auth.updateUser({
        email,
        data: { display_name: displayName }
      });

      if (error) throw error;

      return true;
    } catch (err) {
      this.currentError.set(
        normalizeAppError(
          err,
          'No se pudieron actualizar los datos de la cuenta.'
        )
      );

      return false;
    }
  }

  async updateEmail(email: string): Promise<boolean> {
    this.clearError();

    try {
      const { error } = await this.supabase.auth.updateUser({ email });

      if (error) throw error;

      return true;
    } catch (err) {
      this.currentError.set(
        normalizeAppError(err, 'No se pudo actualizar el email.')
      );

      return false;
    }
  }

  clearError(): void {
    this.currentError.set(null);
    this.needsEmailConfirmation.set(false);
    this.verificationResendSent.set(false);
    this.verificationResendError.set(null);
  }

  async signInWithGoogle(returnUrl?: string): Promise<boolean> {
    this.clearError();

    try {
      const callbackUrl = new URL('/registro', window.location.origin);
      callbackUrl.searchParams.set('google', '1');

      if (returnUrl?.startsWith('/') && !returnUrl.startsWith('//')) {
        callbackUrl.searchParams.set('returnUrl', returnUrl);
      }

      const { error } = await this.supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: callbackUrl.toString(),
          queryParams: {
            prompt: 'select_account'
          }
        }
      });

      if (error) throw error;

      return true;
    } catch (err) {
      this.currentError.set(
        normalizeAppError(
          err,
          'No fue posible iniciar sesión con Google.'
        )
      );

      return false;
    }
  }

  ngOnDestroy(): void {
    this.authSubscription?.unsubscribe();
    this.authSubscription = null;

    this.subscriptionRequest?.unsubscribe();
    this.subscriptionRequest = null;

    this.clearResendCooldown();
  }

  /**
   * Valida que una URL de retorno sea interna y segura.
   */
  sanitizeReturnUrl(url?: string | null): string | null {
    if (!url || !url.startsWith('/') || url.startsWith('//')) {
      return null;
    }

    if (url.startsWith('/login') || url.startsWith('/registro')) {
      return null;
    }

    return url;
  }

  /**
   * Decide el destino post-autenticación:
   * - Primera vez (sin objetivo metabólico activo) -> /perfil
   * - Usuario existente -> returnUrl válido o /nutricion
   */
  async resolvePostAuthDestination(
    requestedUrl?: string | null,
    fallback = '/nutricion'
  ): Promise<string> {
    const safeDestination = this.sanitizeReturnUrl(requestedUrl) ?? fallback;

    try {
      const profileService = this.injector.get(ProfileService);
      await firstValueFrom(profileService.loadActiveTarget(), {
        defaultValue: undefined
      });

      const activeTarget = profileService.activeTarget();
      const hasError = Boolean(profileService.error());

      if (!activeTarget && !hasError) {
        return '/perfil';
      }

      return safeDestination;
    } catch {
      // Si falla la consulta, no forzamos el wizard a un usuario existente
      return safeDestination;
    }
  }

  /**
   * Resuelve el destino post-login/registro y navega automáticamente.
   */
  async navigateAfterAuth(
    requestedUrl?: string | null,
    fallback = '/nutricion'
  ): Promise<boolean> {
    const destination = await this.resolvePostAuthDestination(
      requestedUrl,
      fallback
    );

    return this.router.navigateByUrl(destination);
  }
}