import { Component, inject } from '@angular/core';
import { PwaInstallService } from '../../core/services/pwa-install.service';

@Component({
  selector: 'app-pwa-install-banner',
  standalone: true,
  templateUrl: './pwa-install-banner.html',
  styleUrl: './pwa-install-banner.css',
})
export class PwaInstallBanner {
  readonly pwa = inject(PwaInstallService);
  

  async onInstallClick(): Promise<void> {
    await this.pwa.install();
  }
}