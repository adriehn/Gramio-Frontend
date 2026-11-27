import { Injectable, computed, signal } from '@angular/core';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

@Injectable({
  providedIn: 'root',
})
export class PwaInstallService {
  private readonly DISMISS_KEY = 'gramio-pwa-install-dismissed';
  private deferredPrompt: BeforeInstallPromptEvent | null = null;

  readonly isInstalled = signal<boolean>(this.checkIfInstalled());
  readonly isIos = signal<boolean>(this.checkIfIos());
  readonly canInstallNative = signal<boolean>(false);
  readonly openedFromQr = signal<boolean>(this.checkQrParam());
  readonly dismissed = signal<boolean>(this.checkDismissed());

  readonly shouldShowBanner = computed(() => {
    if (this.isInstalled()) return false;
    if (this.dismissed() && !this.openedFromQr()) return false;
    return this.canInstallNative() || this.isIos() || this.openedFromQr();
  });

  constructor() {
    if (typeof window === 'undefined') return;

    window.addEventListener('beforeinstallprompt', (event: Event) => {
      event.preventDefault();
      this.deferredPrompt = event as BeforeInstallPromptEvent;
      this.canInstallNative.set(true);
    });

    window.addEventListener('appinstalled', () => {
      this.deferredPrompt = null;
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
      this.canInstallNative.set(false);
    }

    return outcome;
  }

  dismiss(): void {
    this.dismissed.set(true);
    this.openedFromQr.set(false);
    sessionStorage.setItem(this.DISMISS_KEY, '1');
  }

  private checkIfInstalled(): boolean {
    if (typeof window === 'undefined') return false;
    const standaloneMatch = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
    const iosStandalone = (window.navigator as { standalone?: boolean }).standalone === true;
    return standaloneMatch || iosStandalone;
  }

  private checkIfIos(): boolean {
    if (typeof navigator === 'undefined') return false;
    return /iPhone|iPad|iPod/i.test(navigator.userAgent);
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