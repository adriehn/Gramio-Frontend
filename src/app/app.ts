
import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { Navbar } from './shared/navbar/navbar';
import { FooterComponent } from './shared/footer/footer';
import { PremiumAccessModal } from  './shared/premium-access-modal/premium-access-modal';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    Navbar,
    FooterComponent,
    PremiumAccessModal,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {}
