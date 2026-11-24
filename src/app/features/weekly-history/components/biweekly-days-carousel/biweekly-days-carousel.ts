import { Component, computed, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { WeeklySummaryDay } from '@core/models/weekly-summary.model';
import { WeeklyDaysTableComponent } from '../weekly-days-table/weekly-days-table';

@Component({
  selector: 'app-biweekly-days-carousel',
  standalone: true,
  imports: [WeeklyDaysTableComponent],
  templateUrl: './biweekly-days-carousel.html',
  styleUrl: './biweekly-days-carousel.css',
})
export class BiweeklyDaysCarouselComponent {
  days = input.required<WeeklySummaryDay[]>();
  daySelected = output<WeeklySummaryDay>();

  trackRef = viewChild<ElementRef<HTMLDivElement>>('track');

  readonly activePage = signal<0 | 1>(0);
  readonly viewMode = signal<'bars' | 'table'>(
    typeof window !== 'undefined' && window.innerWidth <= 768 ? 'bars' : 'table'
  );

  // Divide los 14 días en 2 bloques de 7
  readonly pages = computed(() => {
    const all = this.days();
    const mid = Math.ceil(all.length / 2);
    return [all.slice(0, mid), all.slice(mid)];
  });

  readonly pageLabels = computed(() => {
    return this.pages().map((chunk) => {
      if (chunk.length === 0) return '';
      const fmt = (d: string) => {
        const [, m, day] = d.split('-');
        return `${day}/${m}`;
      };
      return `${fmt(chunk[0].date)} – ${fmt(chunk[chunk.length - 1].date)}`;
    });
  });

  setViewMode(mode: 'bars' | 'table'): void {
    this.viewMode.set(mode);
  }

  goToPage(page: 0 | 1): void {
    const el = this.trackRef()?.nativeElement;
    if (!el) return;
    el.scrollTo({ left: page * el.clientWidth, behavior: 'smooth' });
    this.activePage.set(page);
  }

  onTrackScroll(): void {
    const el = this.trackRef()?.nativeElement;
    if (!el || el.clientWidth === 0) return;
    const page = Math.round(el.scrollLeft / el.clientWidth) as 0 | 1;
    if (page !== this.activePage()) {
      this.activePage.set(page);
    }
  }
}