import { Component, input, output, signal } from '@angular/core';
import { WeeklySummaryDay } from '@core/models/weekly-summary.model';

@Component({
  selector: 'app-weekly-days-table',
  standalone: true,
  templateUrl: './weekly-days-table.html',
  styleUrl: './weekly-days-table.css',
})
export class WeeklyDaysTableComponent {
  days = input.required<WeeklySummaryDay[]>();
  daySelected = output<WeeklySummaryDay>();

  embedded = input(false);
  externalViewMode = input<'bars' | 'table' | null>(null);

  readonly viewMode = signal<'bars' | 'table'>(
    typeof window !== 'undefined' && window.innerWidth <= 768 ? 'bars' : 'table'
  );

  activeViewMode(): 'bars' | 'table' {
    return this.externalViewMode() ?? this.viewMode();
  }

  setViewMode(mode: 'bars' | 'table'): void {
    this.viewMode.set(mode);
  }

  onSelectDay(day: WeeklySummaryDay): void {
    if (!day.hasNutritionData) return;
    this.daySelected.emit(day);
  }

  macroPct(current: number | null | undefined, target: number | null | undefined): number {
    if (current == null || target == null || target <= 0) return 0;
    return Math.min(Math.round((current / target) * 100), 100);
  }

  isOverTarget(current: number | null | undefined, target: number | null | undefined): boolean {
    if (current == null || target == null || target <= 0) return false;
    return current > target;
  }

  format(value: number | null | undefined, decimals = 0): string {
    if (value == null) return '—';

    return value.toLocaleString('es-AR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  formatDate(value: string): string {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);

    return date.toLocaleDateString('es-AR', {
      day: '2-digit',
      month: '2-digit',
    });
  }

  dayName(value: string): string {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);

    return date.toLocaleDateString('es-AR', {
      weekday: 'long',
    });
  }

  dayShortName(value: string): string {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);

    return date.toLocaleDateString('es-AR', {
      weekday: 'short',
    }).replace('.', '');
  }

  statusLabel(status: string | null): string {
    if (!status) return 'Sin datos';

    const normalized = status.toLowerCase();
    if (normalized === 'optimal') return 'Óptima';
    if (normalized === 'low') return 'Baja';

    return status;
  }

  proteinStatusClass(status: string | null): string {
    if (!status) return 'neutral';
    const normalized = status.toLowerCase();
    if (normalized === 'optimal') return 'optimal';
    if (normalized === 'low') return 'low';
    return 'neutral';
  }
}