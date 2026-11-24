import { Component, inject, OnInit, ChangeDetectorRef, effect, signal, computed, HostListener } from '@angular/core';
import { WeeklySummaryService } from '../../core/services/weekly-summary.service';
import { HistoryPeriod, WeeklySummaryResponse, WeeklySummaryDay, WeeklyDayDetailResponse } from '../../core/models/weekly-summary.model';
import { WeeklySummaryCardsComponent } from './components/weekly-summary-cards/weekly-summary-cards';
import { WeeklyDaysTableComponent } from './components/weekly-days-table/weekly-days-table';
import { BiweeklyDaysCarouselComponent } from './components/biweekly-days-carousel/biweekly-days-carousel';
import { MonthlyOverviewComponent } from './components/monthly-overview/monthly-overview';
import { ProfileService } from '@core/services/profile.service';

@Component({
  selector: 'app-weekly-history',
  standalone: true,
  imports: [
    WeeklySummaryCardsComponent,
    WeeklyDaysTableComponent,
    BiweeklyDaysCarouselComponent,
    MonthlyOverviewComponent,
  ],
  templateUrl: './weekly-history.html',
  styleUrl: './weekly-history.css',
})
export class WeeklyHistoryComponent implements OnInit {
  private readonly weeklySummaryService = inject(WeeklySummaryService);
  private readonly profileService = inject(ProfileService);
  private readonly cdr = inject(ChangeDetectorRef);

  summary: WeeklySummaryResponse | null = null;
  loading = false;
  errorMessage = '';
  private requestId = 0;

  readonly period = signal<HistoryPeriod>('week');
  // En 'week' guarda el lunes; en 'biweekly' y 'month' guarda la fecha de cierre (por defecto ayer)
  readonly anchorDate = signal<string>(this.getMonday(new Date()));

  // Señales para el modal
  readonly selectedDaySummary = signal<WeeklySummaryDay | null>(null);
  readonly dayDetail = signal<WeeklyDayDetailResponse | null>(null);
  readonly loadingDayDetail = signal(false);
  readonly dayDetailError = signal('');

  constructor() {
    effect(() => {
      const target = this.profileService.activeTarget();
      if (target) {
        this.loadSummary();
      }
    });
  }

  ngOnInit(): void {
    this.loadSummary();
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.selectedDaySummary()) {
      this.closeDayDetail();
    }
  }

  private getMonday(date: Date): string {
    const monday = new Date(date);
    monday.setHours(12, 0, 0, 0);
    const day = monday.getDay();
    const daysSinceMonday = (day + 6) % 7;
    monday.setDate(monday.getDate() - daysSinceMonday);
    return this.toDateString(monday);
  }

  private getYesterday(): string {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - 1);
    return this.toDateString(d);
  }

  private addDaysStr(dateStr: string, days: number): string {
    const d = new Date(`${dateStr}T12:00:00`);
    d.setDate(d.getDate() + days);
    return this.toDateString(d);
  }

  private toDateString(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  readonly dateRange = computed(() => {
    const p = this.period();
    const anchor = this.anchorDate();
    if (p === 'week') {
      return { startDate: anchor, endDate: this.addDaysStr(anchor, 6) };
    }
    const span = p === 'biweekly' ? 14 : 30;
    return { startDate: this.addDaysStr(anchor, -(span - 1)), endDate: anchor };
  });

  readonly periodLabel = computed(() => {
    const { startDate, endDate } = this.dateRange();
    const start = new Date(`${startDate}T12:00:00`);
    const end = new Date(`${endDate}T12:00:00`);
    const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };

    return `${start.toLocaleDateString('es-AR', options)} – ${end.toLocaleDateString('es-AR', {
      ...options,
      year: 'numeric',
    })}`;
  });

  readonly isCurrentPeriod = computed(() => {
    const p = this.period();
    const defaultAnchor = p === 'week' ? this.getMonday(new Date()) : this.getYesterday();
    return this.anchorDate() === defaultAnchor;
  });

  readonly progressCardTitle = computed(() => {
    const p = this.period();
    if (p === 'week') return 'Registro semanal';
    if (p === 'biweekly') return 'Registro 15 días';
    return 'Registro mensual';
  });

  setPeriod(newPeriod: HistoryPeriod): void {
    if (this.period() === newPeriod) return;
    this.period.set(newPeriod);
    this.anchorDate.set(
      newPeriod === 'week' ? this.getMonday(new Date()) : this.getYesterday()
    );
    this.loadSummary();
  }

  loadSummary(): void {
    const currentRequestId = ++this.requestId;
    this.loading = true;
    this.errorMessage = '';

    const { startDate, endDate } = this.dateRange();
    const request$ = this.period() === 'week'
      ? this.weeklySummaryService.getWeeklySummary(startDate)
      : this.weeklySummaryService.getWeeklySummary(startDate, endDate);

    request$.subscribe({
      next: (response) => {
        if (currentRequestId !== this.requestId) return;
        this.summary = response;
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (error) => {
        if (currentRequestId !== this.requestId) return;
        this.errorMessage = error.status === 401
          ? 'Tu sesión expiró. Volvé a iniciar sesión.'
          : 'No se pudo cargar el historial. Intentá nuevamente.';
        this.loading = false;
      },
    });
  }

  previousPeriod(): void {
    const step = this.period() === 'week' ? -7 : this.period() === 'biweekly' ? -14 : -30;
    this.anchorDate.update((d) => this.addDaysStr(d, step));
    this.loadSummary();
  }

  nextPeriod(): void {
    if (this.isCurrentPeriod()) return;
    const step = this.period() === 'week' ? 7 : this.period() === 'biweekly' ? 14 : 30;
    const maxAnchor = this.period() === 'week' ? this.getMonday(new Date()) : this.getYesterday();
    const next = this.addDaysStr(this.anchorDate(), step);
    this.anchorDate.set(next > maxAnchor ? maxAnchor : next);
    this.loadSummary();
  }

  currentPeriod(): void {
    this.anchorDate.set(
      this.period() === 'week' ? this.getMonday(new Date()) : this.getYesterday()
    );
    this.loadSummary();
  }

  onDateChange(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (!value) return;

    if (this.period() === 'week') {
      this.anchorDate.set(this.getMonday(new Date(`${value}T12:00:00`)));
    } else {
      const maxAnchor = this.getYesterday();
      this.anchorDate.set(value > maxAnchor ? maxAnchor : value);
    }
    this.loadSummary();
  }

  openDayDetail(day: WeeklySummaryDay): void {
    this.selectedDaySummary.set(day);
    this.dayDetail.set(null);
    this.dayDetailError.set('');
    this.loadingDayDetail.set(true);

    if (typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
    }

    this.weeklySummaryService.getDayDetail(day.date).subscribe({
      next: (detail) => {
        this.dayDetail.set(detail);
        this.loadingDayDetail.set(false);
      },
      error: () => {
        this.dayDetailError.set('No se pudo cargar el detalle de las comidas de este día.');
        this.loadingDayDetail.set(false);
      },
    });
  }

  closeDayDetail(): void {
    this.selectedDaySummary.set(null);
    this.dayDetail.set(null);
    this.dayDetailError.set('');

    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
  }
}