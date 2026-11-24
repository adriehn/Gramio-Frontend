import { Component, computed, input, output, signal } from '@angular/core';
import { WeeklySummaryDay } from '@core/models/weekly-summary.model';

interface MonthlyWeekBucket {
  label: string;
  rangeLabel: string;
  registeredCount: number;
  totalCount: number;
  avgKcal: number | null;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
  proteinOver: boolean;
  carbsOver: boolean;
  fatOver: boolean;
}

@Component({
  selector: 'app-monthly-overview',
  standalone: true,
  templateUrl: './monthly-overview.html',
  styleUrl: './monthly-overview.css',
})
export class MonthlyOverviewComponent {
  days = input.required<WeeklySummaryDay[]>();
  daySelected = output<WeeklySummaryDay>();

  readonly viewMode = signal<'trend' | 'heatmap'>('trend');

  setViewMode(mode: 'trend' | 'heatmap'): void {
    this.viewMode.set(mode);
  }

  // Agrupa los 30 días en 4 bloques consecutivos (7, 7, 8, 8 días)
  readonly weeklyBuckets = computed<MonthlyWeekBucket[]>(() => {
    const all = this.days();
    if (all.length === 0) return [];

    const chunks = [
      all.slice(0, 7),
      all.slice(7, 14),
      all.slice(14, 22),
      all.slice(22),
    ].filter((c) => c.length > 0);

    const fmt = (d: string) => {
      const [, m, day] = d.split('-');
      return `${day}/${m}`;
    };

    const avg = (arr: WeeklySummaryDay[], key: keyof WeeklySummaryDay): number | null => {
      const vals = arr.map((d) => d[key]).filter((v): v is number => typeof v === 'number');
      if (vals.length === 0) return null;
      return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    };

    return chunks.map((chunk, idx) => {
      const reg = chunk.filter((d) => d.hasNutritionData);
      const pAvg = avg(reg, 'proteinG');
      const pTgt = avg(reg, 'targetProteinG');
      const cAvg = avg(reg, 'carbsG');
      const cTgt = avg(reg, 'targetCarbsG');
      const fAvg = avg(reg, 'fatG');
      const fTgt = avg(reg, 'targetFatG');

      const pct = (cur: number | null, tgt: number | null) =>
        cur != null && tgt != null && tgt > 0 ? Math.min(Math.round((cur / tgt) * 100), 100) : 0;

      return {
        label: `Semana ${idx + 1}`,
        rangeLabel: `${fmt(chunk[0].date)} – ${fmt(chunk[chunk.length - 1].date)}`,
        registeredCount: reg.length,
        totalCount: chunk.length,
        avgKcal: avg(reg, 'kcal'),
        proteinPct: pct(pAvg, pTgt),
        carbsPct: pct(cAvg, cTgt),
        fatPct: pct(fAvg, fTgt),
        proteinOver: pAvg != null && pTgt != null && pAvg > pTgt,
        carbsOver: cAvg != null && cTgt != null && cAvg > cTgt,
        fatOver: fAvg != null && fTgt != null && fAvg > fTgt,
      };
    });
  });

  adherenceClass(day: WeeklySummaryDay): string {
    if (!day.hasNutritionData || day.kcal == null || !day.targetKcal) return 'empty';
    const diffRatio = Math.abs(day.kcal - day.targetKcal) / day.targetKcal;
    if (diffRatio <= 0.1) return 'on-target';
    if (diffRatio <= 0.2) return 'moderate';
    return 'off-target';
  }

  shortDate(date: string): string {
    const [, m, d] = date.split('-');
    return `${d}/${m}`;
  }

  formatKcal(val: number | null): string {
    if (val == null) return '—';
    return val.toLocaleString('es-AR', { maximumFractionDigits: 0 });
  }

  onSelectDay(day: WeeklySummaryDay): void {
    if (!day.hasNutritionData) return;
    this.daySelected.emit(day);
  }
}