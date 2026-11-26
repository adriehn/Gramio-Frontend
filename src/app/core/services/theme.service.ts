import { Injectable, signal, effect } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class ThemeService {
  private readonly STORAGE_KEY = 'gramio-theme';
  readonly isDark = signal<boolean>(this.getInitialTheme());

  constructor() {
    effect(() => {
      const dark = this.isDark();
      const root = document.documentElement;
      if (dark) {
        root.classList.add('dark-theme');
        localStorage.setItem(this.STORAGE_KEY, 'dark');
      } else {
        root.classList.remove('dark-theme');
        localStorage.setItem(this.STORAGE_KEY, 'light');
      }
      this.updateThemeColorMeta(dark);
    });
  }

  toggle(): void {
    this.isDark.update((prev) => !prev);
  }

  private getInitialTheme(): boolean {
    const saved = localStorage.getItem(this.STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  }

  private updateThemeColorMeta(isDark: boolean): void {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#0f1211' : '#ffffff');
    }
  }
}