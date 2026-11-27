
import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { Navbar } from './shared/navbar/navbar';
import { FooterComponent } from './shared/footer/footer';
import { PremiumAccessModal } from  './shared/premium-access-modal/premium-access-modal';
import { PwaInstallBanner } from '@shared/pwa-install-banner/pwa-install-banner';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    Navbar,
    FooterComponent,
    PremiumAccessModal,PwaInstallBanner,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {}
