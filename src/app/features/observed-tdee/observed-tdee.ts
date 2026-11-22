import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ObservedTdeeService } from '../../core/services/observed-tdee.service';
import { ProfileService } from '../../core/services/profile.service';
import { ObservedTdeePeriod, ObservedTdeeResponse } from '../../core/models/observed-tdee.model';
import {
  OBSERVED_TDEE_EDUCATION,
  ObservedTdeeModalTopic
} from './observed-tdee-education';

@Component({
  selector: 'app-observed-tdee',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './observed-tdee.html',
  styleUrl: './observed-tdee.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ObservedTdeeComponent implements OnInit {
  private readonly service = inject(ObservedTdeeService);
  private readonly profileService = inject(ProfileService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly data = signal<ObservedTdeeResponse | null>(null);
  readonly selectedPeriod = signal<14 | 28>(28);
  readonly activeModal = signal<ObservedTdeeModalTopic | null>(null);

  readonly educationContent = OBSERVED_TDEE_EDUCATION;
  readonly activeTarget = this.profileService.activeTarget;

  readonly selectedResult = computed<ObservedTdeePeriod | null>(() => {
    const response = this.data();
    return response?.results.find(
      result => result.periodDays === this.selectedPeriod()
    ) ?? null;
  });

  // Comparativa entre TDEE teórico del perfil y el TDEE observado seleccionado
  readonly theoreticalTdee = computed<number | null>(() => {
    const tdee = Number(this.activeTarget()?.tdee_kcal ?? 0);
    return tdee > 0 ? tdee : null;
  });

  readonly tdeeGapKcal = computed<number | null>(() => {
    const observed = this.selectedResult()?.estimatedTdeeKcal;
    const theoretical = this.theoreticalTdee();
    if (observed == null || theoretical == null) return null;
    return Math.round(observed - theoretical);
  });

  ngOnInit(): void {
    this.loadEstimate();
    if (!this.activeTarget()) {
      this.profileService.loadActiveTarget()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe();
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.activeModal()) {
      this.closeModal();
    }
  }

  loadEstimate(): void {
    if (this.loading()) return;

    this.loading.set(true);
    this.errorMessage.set('');

    this.service.getEstimate().pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false))
    ).subscribe({
      next: response => this.data.set(response),
      error: error => this.errorMessage.set(this.getErrorMessage(error))
    });
  }

  selectPeriod(period: 14 | 28): void {
    this.selectedPeriod.set(period);
  }

  completionPct(result: ObservedTdeePeriod): number {
    if (!result.periodDays) return 0;
    return Math.min(100, Math.round((result.registeredDays / result.periodDays) * 100));
  }

  confidenceLabel(result: ObservedTdeePeriod): string {
    const weights = result.weightTrend.measurementsCount ?? 0;
    const pct = this.completionPct(result);

    if (result.status !== 'available') return 'Datos en construcción';
    if (result.periodDays === 28 && pct >= 80 && weights >= 8) return 'Fiabilidad alta';
    if (pct >= 70 && weights >= 4) return 'Fiabilidad media';
    return 'Fiabilidad inicial';
  }

  balanceSummary(result: ObservedTdeePeriod): {
    label: string;
    tone: 'deficit' | 'surplus' | 'neutral';
    description: string;
  } {
    const balance = result.estimatedDailyEnergyBalanceKcal;
    if (balance == null) {
      return {
        label: 'Sin balance calculado',
        tone: 'neutral',
        description: 'Completá más registros cerrados y pesajes para conocer tu balance real.'
      };
    }

    if (balance <= -100) {
      return {
        label: `Déficit real de ${this.formatKcal(Math.abs(balance))} kcal/día`,
        tone: 'deficit',
        description: 'Consumiste menos energía de la que gastaste, favoreciendo la pérdida de peso.'
      };
    }

    if (balance >= 100) {
      return {
        label: `Superávit real de +${this.formatKcal(balance)} kcal/día`,
        tone: 'surplus',
        description: 'Consumiste más energía de la que gastaste, favoreciendo la ganancia de peso.'
      };
    }

    return {
      label: 'Mantenimiento real',
      tone: 'neutral',
      description: 'Tu ingesta diaria estuvo prácticamente equilibrada con tu gasto energético.'
    };
  }

  goToUpdateProfile(): void {
    this.router.navigate(['/perfil-metabolico']);
  }

  formatKcal(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value)) return '—';

    return new Intl.NumberFormat('es-AR', {
      maximumFractionDigits: 0
    }).format(value);
  }

  formatSignedKcal(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value)) return '—';
    const rounded = Math.round(value);
    const sign = rounded > 0 ? '+' : '';
    return `${sign}${this.formatKcal(rounded)}`;
  }

  formatWeight(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value)) return '—';

    return new Intl.NumberFormat('es-AR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2
    }).format(value);
  }

  formatDate(value: string | undefined): string {
    if (!value) return '—';

    const [year, month, day] = value.split('-').map(Number);
    if (!year || !month || !day) return value;

    return new Intl.DateTimeFormat('es-AR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(new Date(Date.UTC(year, month - 1, day)));
  }

  statusLabel(result: ObservedTdeePeriod): string {
    switch (result.status) {
      case 'available':
        return 'Estimación lista';
      case 'review_required':
        return 'Revisar datos';
      default:
        return 'Faltan registros';
    }
  }

  statusClass(result: ObservedTdeePeriod): string {
    switch (result.status) {
      case 'available':
        return 'status-available';
      case 'review_required':
        return 'status-review';
      default:
        return 'status-insufficient';
    }
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) {
        return 'Tu sesión no es válida o venció. Iniciá sesión nuevamente.';
      }
      if (error.status === 0) {
        return 'No se pudo conectar con el servidor. Revisá tu conexión.';
      }
      if (error.status >= 500) {
        return 'El servidor tuvo un problema al calcular la estimación. Intentá nuevamente.';
      }
      return error.error?.message ?? 'No se pudo obtener la estimación.';
    }

    return 'Ocurrió un error inesperado al cargar los datos.';
  }

  openModal(modalId: ObservedTdeeModalTopic): void {
    this.activeModal.set(modalId);
  }

  closeModal(): void {
    this.activeModal.set(null);
  }
}