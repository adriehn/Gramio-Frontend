import { Component, HostListener, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css'
})
export class Navbar {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly theme = inject(ThemeService);

  readonly barsHidden = signal(false);

  private lastScrollY = 0;
  private scrollDelta = 0;
  private readonly hideThreshold = 35;
  private readonly showThreshold = 105;

  @HostListener('window:scroll')
  onWindowScroll(): void {
    const currentY = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);

    // Arriba del todo siempre visibles
    if (currentY <= 24) {
      this.barsHidden.set(false);
      this.scrollDelta = 0;
      this.lastScrollY = currentY;
      return;
    }

    const diff = currentY - this.lastScrollY;
    this.lastScrollY = currentY;

    if (diff === 0) return;

    // Si cambia de dirección, reiniciamos el acumulador para exigir recorrido sostenido
    if ((diff > 0 && this.scrollDelta < 0) || (diff < 0 && this.scrollDelta > 0)) {
      this.scrollDelta = 0;
    }

    this.scrollDelta += diff;

    if (!this.barsHidden() && this.scrollDelta > this.hideThreshold && currentY > 76) {
      this.barsHidden.set(true);
      this.scrollDelta = 0;
    } else if (this.barsHidden() && this.scrollDelta < -this.showThreshold) {
      this.barsHidden.set(false);
      this.scrollDelta = 0;
    }
  }

  logout(): void {
    this.auth.signOut()
      .then(() => {
        this.router.navigate(['/']);
      })
      .catch((error) => {
        console.error('Error al cerrar sesión:', error);
      });
  }
}