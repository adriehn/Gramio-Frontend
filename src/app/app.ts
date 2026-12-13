import { Component, DestroyRef, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, fromEvent } from 'rxjs';

import { Navbar } from './shared/navbar/navbar';
import { FooterComponent } from './shared/footer/footer';
import { PremiumAccessModal } from './shared/premium-access-modal/premium-access-modal';
import { PwaInstallBanner } from '@shared/pwa-install-banner/pwa-install-banner';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    Navbar,
    FooterComponent,
    PremiumAccessModal,
    PwaInstallBanner,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly swUpdate = inject(SwUpdate);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    if (this.swUpdate.isEnabled) {
      this.swUpdate.versionUpdates
        .pipe(
          filter((event): event is VersionReadyEvent => event.type === 'VERSION_READY'),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe(() => {
          document.location.reload();
        });

      fromEvent(document, 'visibilitychange')
        .pipe(
          filter(() => document.visibilityState === 'visible'),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe(() => {
          void this.swUpdate.checkForUpdate();
        });
    }
  }
}