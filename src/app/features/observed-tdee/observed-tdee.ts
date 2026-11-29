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
import { GoalType } from '../../core/models/profile.model';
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
  readonly applyingTarget = signal(false);
  readonly targetAppliedMessage = signal('');
  readonly data = signal<ObservedTdeeResponse | null>(null);
  readonly selectedPeriod = signal<14 | 28>(28);
  readonly activeModal = signal<ObservedTdeeModalTopic | null>(null);
  readonly minRequiredWeights = 2;
  // Estado del modal de ajuste de macros antes de aplicar
  readonly macroModalOpen = signal(false);
  readonly pendingScenarioLabel = signal('');
  readonly pendingTargetKcal = signal(0);
  readonly draftProteinG = signal(0);
  readonly draftFatG = signal(0);
  readonly draftCarbsG = signal(0);
  readonly draftFiberG = signal(0);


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
    if (this.macroModalOpen()) {
      this.closeMacroAdjustModal();
      return;
    }
    if (this.activeModal()) {
      this.closeModal();
    }
  }
  registeredDaysPct(result: ObservedTdeePeriod): number {
    const required = Math.max(1, result.requiredRegisteredDays);
    return Math.min(100, Math.round((result.registeredDays / required) * 100));
  }

  weightsCount(result: ObservedTdeePeriod): number {
    return result.weightTrend.measurementsCount ?? 0;
  }

  weightsPct(result: ObservedTdeePeriod): number {
    return Math.min(100, Math.round((this.weightsCount(result) / this.minRequiredWeights) * 100));
  }

  formatWeightsLabel(count: number | undefined): string {
    const n = count ?? 0;
    return n === 1 ? '1 pesaje' : `${n} pesajes`;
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

    if (result.status === 'insufficient_data') return 'Datos en construcción';
    if (result.status === 'review_required') return 'Fiabilidad baja';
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
  goToDiary(): void {
    this.router.navigate(['/nutricion']);
  }

  goToMeasurements(): void {
    this.router.navigate(['/progreso-corporal']);
  }
  goToUpdateProfile(): void {
    this.router.navigate(['/perfil']);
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


  // 1. Opciones de objetivos calculadas sobre el TDEE observado seleccionado
  readonly goalScenarios = computed(() => {
    const tdee = this.selectedResult()?.estimatedTdeeKcal;
    if (tdee == null) return [];

    return [
      {
        id: 'cut',
        label: 'Definición',
        deltaKcal: -400,
        targetKcal: Math.max(1200, Math.round(tdee - 400)),
        paceLabel: '−0,35 kg/sem aprox.'
      },
      {
        id: 'maintain',
        label: 'Mantenimiento',
        deltaKcal: 0,
        targetKcal: Math.round(tdee),
        paceLabel: 'Peso estable'
      },
      {
        id: 'bulk',
        label: 'Volumen limpio',
        deltaKcal: 250,
        targetKcal: Math.round(tdee + 250),
        paceLabel: '+0,22 kg/sem aprox.'
      }
    ];
  });

  // 2. Porcentajes relativos para las barras comparativas Ingesta vs TDEE
  intakeBarPct(result: ObservedTdeePeriod): number {
    const intake = result.averageIntakeKcal ?? 0;
    const tdee = result.estimatedTdeeKcal ?? 0;
    const maxVal = Math.max(intake, tdee, 1);
    return Math.round((intake / maxVal) * 100);
  }

  tdeeBarPct(result: ObservedTdeePeriod): number {
    const intake = result.averageIntakeKcal ?? 0;
    const tdee = result.estimatedTdeeKcal ?? 0;
    const maxVal = Math.max(intake, tdee, 1);
    return Math.round((tdee / maxVal) * 100);
  }


  // Límites dinámicos para los sliders según el presupuesto calórico
  readonly maxProteinSlider = computed(() => {
    const target = this.pendingTargetKcal();
    const minFatKcal = Math.round(this.currentWeightKg() * 0.45) * 9;
    return Math.max(40, Math.floor((target - minFatKcal) / 4));
  });

  readonly maxFatSlider = computed(() => {
    const target = this.pendingTargetKcal();
    const minProtKcal = Math.round(this.currentWeightKg() * 1.2) * 4;
    return Math.max(25, Math.floor((target - minProtKcal) / 9));
  });

  readonly maxCarbsSlider = computed(() => {
    const target = this.pendingTargetKcal();
    const minProtKcal = Math.round(this.currentWeightKg() * 1.2) * 4;
    const minFatKcal = Math.round(this.currentWeightKg() * 0.45) * 9;
    return Math.max(30, Math.floor((target - minProtKcal - minFatKcal) / 4));
  });
  readonly minFatSlider = computed(() =>
    Math.max(25, Math.round(this.currentWeightKg() * 0.45))
  );
  readonly draftTotalKcal = computed(() =>
    this.draftProteinG() * 4 + this.draftFatG() * 9 + this.draftCarbsG() * 4
  );

  readonly draftMacroPcts = computed(() => {
    const total = this.draftTotalKcal() || 1;
    return {
      protein: Math.round(((this.draftProteinG() * 4) / total) * 100),
      fat: Math.round(((this.draftFatG() * 9) / total) * 100),
      carbs: Math.round(((this.draftCarbsG() * 4) / total) * 100)
    };
  });

  currentWeightKg(): number {
    const w = Number(this.activeTarget()?.weight_kg ?? 0);
    return w > 0 ? w : 75;
  }

  // Abre el modal pre-calculando la distribución inteligente
  openMacroAdjustModal(targetKcal: number, scenarioLabel: string): void {
    const current = this.activeTarget();
    if (!current) {
      this.router.navigate(['/perfil']);
      return;
    }

    const observedTdee = Math.round(this.selectedResult()?.estimatedTdeeKcal ?? targetKcal);
    const roundedTarget = Math.round(targetKcal);
    const adjustment = roundedTarget - observedTdee;
    const weightKg = this.currentWeightKg();

    const proteinG = Math.round(Number(current.protein_g ?? Math.round(weightKg * 1.8)));
    const currentFatG = Math.round(Number(current.fat_g ?? Math.round(weightKg * 0.85)));
    const currentFiberG = Math.round(Number(current.fiber_g ?? 28));

    let fatG = currentFatG;
    if (adjustment >= -99 && adjustment <= 99) {
      fatG = Math.max(currentFatG, Math.round(weightKg * 0.95));
    } else if (adjustment >= 100) {
      fatG = Math.max(currentFatG, Math.round(weightKg * 1.0));
    }

    const maxFatKcal = Math.max(0, roundedTarget * 0.75 - proteinG * 4);
    fatG = Math.min(fatG, Math.round(maxFatKcal / 9));

    const remainingKcal = Math.max(0, roundedTarget - (proteinG * 4 + fatG * 9));
    const carbsG = Math.round(remainingKcal / 4);

    const recommendedFiber = Math.round((roundedTarget / 1000) * 14);
    const fiberG = adjustment <= -100 ? currentFiberG : Math.max(currentFiberG, recommendedFiber);

    this.pendingScenarioLabel.set(scenarioLabel);
    this.pendingTargetKcal.set(roundedTarget);
    this.draftProteinG.set(proteinG);
    this.draftFatG.set(fatG);
    this.draftCarbsG.set(carbsG);
    this.draftFiberG.set(fiberG);
    this.macroModalOpen.set(true);
  }

  closeMacroAdjustModal(): void {
    this.macroModalOpen.set(false);
  }

  // Slider 1: Al mover Proteínas, redistribuye proporcionalmente Grasas y Carbos
  onProteinSliderChange(rawVal: number): void {
    const target = this.pendingTargetKcal();
    const newProt = Math.max(30, Math.min(this.maxProteinSlider(), Math.round(rawVal)));
    const remainingKcal = Math.max(0, target - newProt * 4);

    const prevNonProtKcal = this.draftFatG() * 9 + this.draftCarbsG() * 4;
    const fatRatio = prevNonProtKcal > 0 ? (this.draftFatG() * 9) / prevNonProtKcal : 0.35;

    const minFatG = Math.round(this.currentWeightKg() * 0.45);
    let newFat = Math.round((remainingKcal * fatRatio) / 9);
    newFat = Math.max(minFatG, Math.min(Math.floor(remainingKcal / 9), newFat));

    const newCarbs = Math.max(0, Math.round((remainingKcal - newFat * 9) / 4));

    this.draftProteinG.set(newProt);
    this.draftFatG.set(newFat);
    this.draftCarbsG.set(newCarbs);
  }

  // Slider 2: Al mover Grasas, ajusta automáticamente Carbohidratos (y Proteínas solo si hace falta)
  onFatSliderChange(rawVal: number): void {
    const target = this.pendingTargetKcal();
    const minFatG = Math.round(this.currentWeightKg() * 0.45);
    const newFat = Math.max(minFatG, Math.min(this.maxFatSlider(), Math.round(rawVal)));

    let prot = this.draftProteinG();
    let remainingForCarbs = target - (prot * 4 + newFat * 9);

    if (remainingForCarbs < 0) {
      prot = Math.max(30, Math.floor((target - newFat * 9) / 4));
      remainingForCarbs = Math.max(0, target - (prot * 4 + newFat * 9));
      this.draftProteinG.set(prot);
    }

    const newCarbs = Math.max(0, Math.round(remainingForCarbs / 4));
    this.draftFatG.set(newFat);
    this.draftCarbsG.set(newCarbs);
  }

  // Slider 3: Al mover Carbohidratos, ajusta automáticamente Grasas
  onCarbsSliderChange(rawVal: number): void {
    const target = this.pendingTargetKcal();
    const newCarbs = Math.max(0, Math.min(this.maxCarbsSlider(), Math.round(rawVal)));

    let prot = this.draftProteinG();
    const minFatG = Math.round(this.currentWeightKg() * 0.45);
    let remainingForFat = target - (prot * 4 + newCarbs * 4);

    if (remainingForFat < minFatG * 9) {
      prot = Math.max(30, Math.floor((target - newCarbs * 4 - minFatG * 9) / 4));
      remainingForFat = Math.max(minFatG * 9, target - (prot * 4 + newCarbs * 4));
      this.draftProteinG.set(prot);
    }

    const newFat = Math.max(minFatG, Math.round(remainingForFat / 9));
    this.draftCarbsG.set(newCarbs);
    this.draftFatG.set(newFat);
  }

  onFiberSliderChange(rawVal: number): void {
    this.draftFiberG.set(Math.max(10, Math.min(80, Math.round(rawVal))));
  }

  // Guarda definitivamente la distribución ajustada en el modal
  confirmAppliedMacros(): void {
    const selected = this.selectedResult();
    const observedTdee = selected?.estimatedTdeeKcal;
    const current = this.activeTarget();

    if (observedTdee == null || !current || this.applyingTarget()) return;

    const newTdee = Math.round(observedTdee);
    const proteinG = this.draftProteinG();
    const fatG = this.draftFatG();
    const carbsG = this.draftCarbsG();
    const fiberG = this.draftFiberG();
    const exactTargetKcal = proteinG * 4 + fatG * 9 + carbsG * 4;
    const adjustment = exactTargetKcal - newTdee;
    const weightKg = this.currentWeightKg();

    const goalType: GoalType =
      adjustment <= -100 ? 'deficit' :
        adjustment >= 100 ? 'surplus' :
          'maintain';

    this.applyingTarget.set(true);
    this.targetAppliedMessage.set('');
    this.errorMessage.set('');

    this.profileService.saveTarget({
      is_active: true,
      weight_kg: current.weight_kg,
      body_fat_pct: current.body_fat_pct ?? null,
      age_years: current.age_years,
      activity_factor: current.activity_factor,
      bmr_formula: current.bmr_formula,
      goal_type: goalType,
      kcal_adjustment: adjustment,
      protein_per_kg: Math.round((proteinG / weightKg) * 100) / 100,
      fat_mode: current.fat_mode ?? 'per_kg',
      fat_value: Math.round((fatG / weightKg) * 100) / 100,
      fiber_mode: current.fiber_mode ?? 'per_1000kcal',
      fiber_value: exactTargetKcal > 0 ? Math.round((fiberG / (exactTargetKcal / 1000)) * 10) / 10 : 14,
      bmr_kcal: 0,
      tdee_kcal: newTdee,
      target_kcal: exactTargetKcal,
      protein_g: proteinG,
      fat_g: fatG,
      carbs_g: carbsG,
      fiber_g: fiberG
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.applyingTarget.set(false))
    ).subscribe(saved => {
      if (!saved) {
        this.errorMessage.set('No se pudo actualizar tu objetivo metabólico. Intentá nuevamente.');
        return;
      }

      this.macroModalOpen.set(false);
      this.targetAppliedMessage.set(
        `¡Objetivo "${this.pendingScenarioLabel()}" aplicado (${this.formatKcal(exactTargetKcal)} kcal/día)! ` +
        `Macros: ${proteinG}g P · ${fatG}g G · ${carbsG}g C · ${fiberG}g Fibra.`
      );
    });
  }
}