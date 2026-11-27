import { Injectable, computed, signal } from '@angular/core';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __deferredPwaPrompt?: BeforeInstallPromptEvent | null;
  }
}

@Injectable({
  providedIn: 'root',
})
export class PwaInstallService {
  private readonly DISMISS_KEY = 'gramio-pwa-install-dismissed';
  private deferredPrompt: BeforeInstallPromptEvent | null = null;

  readonly isAndroid = signal<boolean>(this.checkIfAndroid());
  readonly isInstalled = signal<boolean>(this.checkIfInstalled());
  readonly isInAppBrowser = signal<boolean>(this.checkInAppBrowser());
  readonly canInstallNative = signal<boolean>(false);
  readonly openedFromQr = signal<boolean>(this.checkQrParam());
  readonly dismissed = signal<boolean>(this.checkDismissed());

  readonly shouldShowBanner = computed(() => {
    if (!this.isAndroid() || this.isInstalled()) return false;
    if (this.dismissed() && !this.openedFromQr()) return false;
    return this.canInstallNative() || this.isInAppBrowser() || this.openedFromQr();
  });

  constructor() {
    if (typeof window === 'undefined') return;

    if (window.__deferredPwaPrompt) {
      this.deferredPrompt = window.__deferredPwaPrompt;
      this.canInstallNative.set(true);
    }

    window.addEventListener('beforeinstallprompt', (event: Event) => {
      event.preventDefault();
      this.deferredPrompt = event as BeforeInstallPromptEvent;
      window.__deferredPwaPrompt = this.deferredPrompt;
      this.canInstallNative.set(true);
    });

    window.addEventListener('appinstalled', () => {
      this.deferredPrompt = null;
      window.__deferredPwaPrompt = null;
      this.canInstallNative.set(false);
      this.isInstalled.set(true);
    });
  }

  async install(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    if (!this.deferredPrompt) return 'unavailable';

    await this.deferredPrompt.prompt();
    const { outcome } = await this.deferredPrompt.userChoice;

    if (outcome === 'accepted') {
      this.deferredPrompt = null;
      window.__deferredPwaPrompt = null;
      this.canInstallNative.set(false);
    }

    return outcome;
  }

  dismiss(): void {
    this.dismissed.set(true);
    this.openedFromQr.set(false);
    sessionStorage.setItem(this.DISMISS_KEY, '1');
  }

  private checkIfAndroid(): boolean {
    if (typeof navigator === 'undefined') return false;
    return /Android/i.test(navigator.userAgent);
  }

  private checkIfInstalled(): boolean {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  }

  private checkInAppBrowser(): boolean {
    if (typeof navigator === 'undefined') return false;
    return /Instagram|FBAN|FBAV|TikTok/i.test(navigator.userAgent);
  }

  private checkQrParam(): boolean {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('instalar') === '1';
  }

  private checkDismissed(): boolean {
    if (typeof sessionStorage === 'undefined') return false;
    return sessionStorage.getItem(this.DISMISS_KEY) === '1';
  }
}