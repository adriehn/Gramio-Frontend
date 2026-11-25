import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectorRef,
  Component,
  HostListener,
  OnInit,
  inject
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs/operators';

import {
  AntroStudy,
  AntroStudyWrite,
  BodyMeasurement,
  BodyMeasurementMetric,
  BodyMeasurementWrite,
  ChartPoint,
  ChartTick,
  InBodyStudy,
  InBodyStudyWrite,
  MeasurementMetricOption,
  PieSlice
} from '@core/models/body-measurement.model';
import { BodyMeasurementService } from '@core/services/body-measurement.service';

type MeasurementForm = FormGroup<{
  measured_on: FormControl<string>;
  weight_kg: FormControl<number | null>;
  body_fat_pct: FormControl<number | null>;
  neck_cm: FormControl<number | null>;
  shoulders_cm: FormControl<number | null>;
  chest_cm: FormControl<number | null>;
  arm_relaxed_cm: FormControl<number | null>;
  arm_flexed_cm: FormControl<number | null>;
  waist_cm: FormControl<number | null>;
  hip_cm: FormControl<number | null>;
  thigh_cm: FormControl<number | null>;
  calf_cm: FormControl<number | null>;
  notes: FormControl<string>;
}>;

type NotesTarget = 'measurement' | 'inbody' | 'antro';

@Component({
  selector: 'app-body-measurements',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule],
  templateUrl: './body-measurements.html',
  styleUrl: './body-measurements.css'
})
export class BodyMeasurements implements OnInit {
  private readonly service = inject(BodyMeasurementService);
  private readonly cdr = inject(ChangeDetectorRef);

  measurements: BodyMeasurement[] = [];
  loading = false;
  saving = false;
  deletingId: string | null = null;
  errorMessage = '';
  successMessage = '';
  formVisible = false;
  formMode: 'weight' | 'measurements' = 'weight';
  editingId: string | null = null;
  searchText = '';
  period: '3m' | '6m' | '1y' | 'all' = '6m';
  selectedMetric: BodyMeasurementMetric = 'weight_kg';
  compareFromId = '';
  compareToId = '';
  showDeleteConfirmId: string | null = null;
  hoveredChartDate: string | null = null;
  selectedChartDate: string | null = null;
  isMobileChart = typeof window !== 'undefined' && window.innerWidth <= 600;

  // Modal reutilizable de notas para los tres tipos de registro.
  showNotesModal = false;
  notesDraft = '';
  notesTarget: NotesTarget = 'measurement';
  notesMaxLength = 1000;

  @HostListener('window:resize')
  onWindowResize(): void {
    const mobile = window.innerWidth <= 600;

    if (this.isMobileChart !== mobile) {
      this.isMobileChart = mobile;
      this.hoveredChartDate = null;
      this.selectedChartDate = null;
      this.cdr.markForCheck();
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.showNotesModal) {
      this.closeNotesModal();
      return;
    }
    if (this.showGuideImages) {
      this.closeGuide();
      return;
    }
    if (this.formVisible) {
      this.cancelForm();
      return;
    }
    if (this.showInBodyModal) {
      this.closeInBodyModal();
      return;
    }
    if (this.showAntroModal) {
      this.closeAntroModal();
    }
  }

  private readonly circumferenceKeys: BodyMeasurementMetric[] = [
    'body_fat_pct',
    'neck_cm',
    'shoulders_cm',
    'chest_cm',
    'arm_relaxed_cm',
    'arm_flexed_cm',
    'waist_cm',
    'hip_cm',
    'thigh_cm',
    'calf_cm'
  ];

  hasCircumferences(item: BodyMeasurement): boolean {
    return this.circumferenceKeys.some(key => this.metricValue(item, key) !== null);
  }

  get currentWeekWeightCount(): number {
    const todayStr = this.today();
    return this.measurements.filter(
      item => this.sameWeek(item.measured_on, todayStr) && this.metricValue(item, 'weight_kg') !== null
    ).length;
  }

  get currentWeekHasMeasurements(): boolean {
    const todayStr = this.today();
    return this.measurements.some(
      item => this.sameWeek(item.measured_on, todayStr) && this.hasCircumferences(item)
    );
  }

  get isCurrentWeekWeightFull(): boolean {
    return this.currentWeekWeightCount >= 3;
  }

  get submitButtonLabel(): string {
    if (this.saving) return 'Guardando...';
    if (this.formMode === 'weight') {
      return this.editingId ? 'Guardar cambios' : 'Guardar pesaje';
    }
    return this.editingId ? 'Guardar cambios' : 'Guardar medidas';
  }

  get chartLayout() {
    if (this.isMobileChart) {
      return {
        width: 360,
        height: 250,
        axisLeft: 42,
        axisRight: 350,
        axisLabelX: 35,
        plotLeft: 46,
        plotRight: 344,
        plotTop: 26,
        plotBottom: 194,
        dateLabelY: 230,
        tooltipWidth: 132,
        tooltipHeight: 42
      };
    }

    return {
      width: 600,
      height: 230,
      axisLeft: 49,
      axisRight: 582,
      axisLabelX: 41,
      plotLeft: 58,
      plotRight: 572,
      plotTop: 34,
      plotBottom: 178,
      dateLabelY: 203,
      tooltipWidth: 154,
      tooltipHeight: 44
    };
  }

  // Modal de guía de medición.
  showGuideImages = false;
  currentImageIndex = 0;
  guideImages = ['/medicion_corporal.jpg'];

  /** El mes se representa siempre con el día 1. */
  selectedMonth = this.firstDayOfMonth(new Date());

  readonly metricOptions: MeasurementMetricOption[] = [
    { key: 'weight_kg', label: 'Peso corporal', shortLabel: 'Peso', unit: 'kg' },
    { key: 'body_fat_pct', label: 'Grasa corporal', shortLabel: 'Grasa', unit: '%' },
    { key: 'waist_cm', label: 'Cintura', shortLabel: 'Cintura', unit: 'cm' },
    { key: 'chest_cm', label: 'Pecho', shortLabel: 'Pecho', unit: 'cm' },
    { key: 'arm_relaxed_cm', label: 'Brazo relajado', shortLabel: 'Brazo rel.', unit: 'cm' },
    { key: 'arm_flexed_cm', label: 'Brazo flexionado', shortLabel: 'Brazo flex.', unit: 'cm' },
    { key: 'hip_cm', label: 'Cadera', shortLabel: 'Cadera', unit: 'cm' },
    { key: 'thigh_cm', label: 'Muslo', shortLabel: 'Muslo', unit: 'cm' },
    { key: 'calf_cm', label: 'Pantorrilla', shortLabel: 'Pantorrilla', unit: 'cm' },
    { key: 'neck_cm', label: 'Cuello', shortLabel: 'Cuello', unit: 'cm' },
    { key: 'shoulders_cm', label: 'Hombros', shortLabel: 'Hombros', unit: 'cm' }
  ];

  readonly form: MeasurementForm = new FormGroup({
    measured_on: new FormControl(this.today(), {
      nonNullable: true,
      validators: [Validators.required]
    }),
    weight_kg: new FormControl<number | null>(null, [Validators.min(20), Validators.max(400)]),
    body_fat_pct: new FormControl<number | null>(null, [Validators.min(1), Validators.max(75)]),
    neck_cm: new FormControl<number | null>(null, [Validators.min(10), Validators.max(100)]),
    shoulders_cm: new FormControl<number | null>(null, [Validators.min(20), Validators.max(200)]),
    chest_cm: new FormControl<number | null>(null, [Validators.min(20), Validators.max(200)]),
    arm_relaxed_cm: new FormControl<number | null>(null, [Validators.min(10), Validators.max(100)]),
    arm_flexed_cm: new FormControl<number | null>(null, [Validators.min(10), Validators.max(100)]),
    waist_cm: new FormControl<number | null>(null, [Validators.min(20), Validators.max(200)]),
    hip_cm: new FormControl<number | null>(null, [Validators.min(20), Validators.max(200)]),
    thigh_cm: new FormControl<number | null>(null, [Validators.min(20), Validators.max(120)]),
    calf_cm: new FormControl<number | null>(null, [Validators.min(10), Validators.max(80)]),
    notes: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(1000)]
    })
  });

  // Estudios InBody y Antropometría ISAK II.
  compareTab: 'measurements' | 'inbody' | 'antro' = 'measurements';

  inbodyStudies: InBodyStudy[] = [];
  antroStudies: AntroStudy[] = [];

  showInBodyModal = false;
  showAntroModal = false;
  savingStudy = false;

  compareInBodyFromId = '';
  compareInBodyToId = '';
  compareAntroFromId = '';
  compareAntroToId = '';

  readonly inbodyForm = new FormGroup({
    measured_on: new FormControl(this.today(), {
      nonNullable: true,
      validators: [Validators.required]
    }),
    weight_kg: new FormControl<number | null>(null, [Validators.required, Validators.min(20), Validators.max(350)]),
    tbw_liters: new FormControl<number | null>(null, [Validators.required, Validators.min(10), Validators.max(150)]),
    protein_kg: new FormControl<number | null>(null, [Validators.required, Validators.min(2), Validators.max(60)]),
    minerals_kg: new FormControl<number | null>(null, [Validators.required, Validators.min(0.5), Validators.max(20)]),
    body_fat_kg: new FormControl<number | null>(null, [Validators.required, Validators.min(1), Validators.max(200)]),
    smm_kg: new FormControl<number | null>(null, [Validators.required, Validators.min(5), Validators.max(120)]),
    body_fat_pct: new FormControl<number | null>(null, [Validators.required, Validators.min(1), Validators.max(75)]),
    bmi: new FormControl<number | null>(null, [Validators.min(10), Validators.max(70)]),
    inbody_score: new FormControl<number | null>(null, [Validators.min(1), Validators.max(120)]),
    bmr_kcal: new FormControl<number | null>(null, [Validators.min(500), Validators.max(6000)]),
    whr: new FormControl<number | null>(null, [Validators.min(0.3), Validators.max(2.5)]),
    visceral_fat_level: new FormControl<number | null>(null, [Validators.min(1), Validators.max(30)]),
    notes: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)]
    })
  });

  readonly antroForm = new FormGroup({
    measured_on: new FormControl(this.today(), {
      nonNullable: true,
      validators: [Validators.required]
    }),
    adipose_kg: new FormControl<number | null>(null, [Validators.required, Validators.min(1), Validators.max(180)]),
    muscle_kg: new FormControl<number | null>(null, [Validators.required, Validators.min(5), Validators.max(150)]),
    residual_kg: new FormControl<number | null>(null, [Validators.required, Validators.min(1), Validators.max(50)]),
    bone_kg: new FormControl<number | null>(null, [Validators.required, Validators.min(1), Validators.max(30)]),
    skin_kg: new FormControl<number | null>(null, [Validators.required, Validators.min(0.5), Validators.max(20)]),
    notes: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)]
    })
  });

  ngOnInit(): void {
    this.loadMeasurements();
    this.loadStudies();
  }

  loadMeasurements(): void {
    this.loading = true;
    this.errorMessage = '';

    this.service.getMeasurements()
      .pipe(finalize(() => {
        this.loading = false;
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: rows => {
          this.measurements = [...rows].sort((a, b) =>
            b.measured_on.localeCompare(a.measured_on)
          );

          this.compareToId = this.measurements[0]?.id ?? '';
          this.compareFromId = this.measurements[this.measurements.length - 1]?.id ?? '';
        },
        error: (error: unknown) => {
          console.error('ERROR DE LA API MEASUREMENTS:', error);
          this.errorMessage = this.readError(error, 'No se pudieron cargar las mediciones.');
        }
      });
  }

  openWeightForm(): void {
    this.closeNotesModal();
    this.editingId = null;
    this.formMode = 'weight';
    this.successMessage = '';
    this.errorMessage = '';

    this.form.reset({
      measured_on: this.today(),
      weight_kg: null,
      body_fat_pct: null,
      neck_cm: null,
      shoulders_cm: null,
      chest_cm: null,
      arm_relaxed_cm: null,
      arm_flexed_cm: null,
      waist_cm: null,
      hip_cm: null,
      thigh_cm: null,
      calf_cm: null,
      notes: ''
    });

    this.formVisible = true;
  }

  openMeasurementsForm(): void {
    this.closeNotesModal();
    this.editingId = null;
    this.formMode = 'measurements';
    this.successMessage = '';
    this.errorMessage = '';

    this.form.reset({
      measured_on: this.today(),
      weight_kg: null,
      body_fat_pct: null,
      neck_cm: null,
      shoulders_cm: null,
      chest_cm: null,
      arm_relaxed_cm: null,
      arm_flexed_cm: null,
      waist_cm: null,
      hip_cm: null,
      thigh_cm: null,
      calf_cm: null,
      notes: ''
    });

    this.formVisible = true;
  }

  get activeChartPoint(): (ChartPoint & {
    tooltipX: number;
    tooltipY: number;
    tooltipWidth: number;
    tooltipHeight: number;
  }) | null {
    const activeDate = this.hoveredChartDate ?? this.selectedChartDate;
    if (!activeDate) return null;

    const point = this.chartPoints.find(item => item.date === activeDate);
    if (!point) return null;

    const layout = this.chartLayout;
    const margin = 8;

    const tooltipX = Math.max(
      margin,
      Math.min(layout.width - layout.tooltipWidth - margin, point.x - layout.tooltipWidth / 2)
    );

    const tooltipY = point.y - layout.tooltipHeight - 12 >= margin
      ? point.y - layout.tooltipHeight - 12
      : Math.min(layout.height - layout.tooltipHeight - margin, point.y + 14);

    return {
      ...point,
      tooltipX,
      tooltipY,
      tooltipWidth: layout.tooltipWidth,
      tooltipHeight: layout.tooltipHeight
    };
  }

  onChartPointEnter(date: string): void {
    this.hoveredChartDate = date;
  }

  onChartPointLeave(): void {
    this.hoveredChartDate = null;
  }

  onChartPointFocus(date: string): void {
    this.hoveredChartDate = date;
  }

  onChartPointBlur(): void {
    this.hoveredChartDate = null;
  }

  selectChartPoint(date: string): void {
    this.selectedChartDate = this.selectedChartDate === date ? null : date;
    this.hoveredChartDate = null;
  }

  onChartPointKeydown(event: KeyboardEvent, date: string): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.selectChartPoint(date);
    }

    if (event.key === 'Escape') {
      this.selectedChartDate = null;
      this.hoveredChartDate = null;
    }
  }

  editMeasurement(item: BodyMeasurement): void {
    this.closeNotesModal();
    this.editingId = item.id;
    this.formMode = this.hasCircumferences(item) ? 'measurements' : 'weight';
    this.errorMessage = '';
    this.successMessage = '';

    this.form.reset({
      measured_on: item.measured_on,
      weight_kg: item.weight_kg,
      body_fat_pct: item.body_fat_pct,
      neck_cm: item.neck_cm,
      shoulders_cm: item.shoulders_cm,
      chest_cm: item.chest_cm,
      arm_relaxed_cm: item.arm_relaxed_cm,
      arm_flexed_cm: item.arm_flexed_cm,
      waist_cm: item.waist_cm,
      hip_cm: item.hip_cm,
      thigh_cm: item.thigh_cm,
      calf_cm: item.calf_cm ?? null,
      notes: item.notes ?? ''
    });

    this.formVisible = true;
  }

  cancelForm(): void {
    this.closeNotesModal();
    this.formVisible = false;
    this.editingId = null;
  }

  saveMeasurement(): void {
    if (this.saving) return;

    this.errorMessage = '';
    this.successMessage = '';

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMessage = 'Revisá los campos marcados. Los valores deben estar dentro de rangos razonables.';
      return;
    }

    const raw = this.form.getRawValue();

    if (this.formMode === 'weight' && (raw.weight_kg === null || raw.weight_kg === undefined)) {
      this.errorMessage = 'Ingresá tu peso corporal antes de guardar.';
      return;
    }

    const sendsCircumferences = this.circumferenceKeys.some(
      key => raw[key] !== null && raw[key] !== undefined
    );

    if (this.formMode === 'measurements' && !sendsCircumferences) {
      this.errorMessage = 'Completá al menos una medida corporal o porcentaje de grasa.';
      return;
    }

    const sameDateRow = this.measurements.find(item => item.measured_on === raw.measured_on);

    // Si está registrando peso y ya existe un pesaje en esa fecha (y no lo está editando), avisamos y frenamos
    if (
      this.formMode === 'weight' &&
      !this.editingId &&
      sameDateRow &&
      this.metricValue(sameDateRow, 'weight_kg') !== null
    ) {
      this.errorMessage =
        `Ya registraste un pesaje para el ${this.formatDate(raw.measured_on)}. ` +
        'Para mejorar la precisión del TDEE observado, registrá hasta 3 pesajes en días distintos de la semana.';
      this.formVisible = false;
      return;
    }

    const targetId = this.editingId ?? sameDateRow?.id ?? null;

    // Regla A: Máximo 1 registro con medidas corporales por semana
    if (sendsCircumferences) {
      const weekMeasurementConflict = this.measurements.find(item =>
        item.id !== targetId &&
        this.sameWeek(item.measured_on, raw.measured_on) &&
        this.hasCircumferences(item)
      );

      if (weekMeasurementConflict) {
        this.errorMessage =
          `Ya registraste medidas corporales esa semana (${this.formatDate(weekMeasurementConflict.measured_on)}). ` +
          'Solo se permite 1 toma de medidas por semana.';
        this.formVisible = false;
        return;
      }
    }

    // Regla B: Máximo 3 registros de peso por semana
    if (raw.weight_kg !== null && raw.weight_kg !== undefined) {
      const weekWeights = this.measurements.filter(item =>
        item.id !== targetId &&
        this.sameWeek(item.measured_on, raw.measured_on) &&
        this.metricValue(item, 'weight_kg') !== null
      );

      if (weekWeights.length >= 3) {
        this.errorMessage =
          'Ya alcanzaste el máximo de 3 pesajes en esa semana. ' +
          'Podés editar uno existente o registrar en otra semana.';
        this.formVisible = false;
        return;
      }
    }

    // Si fusionamos con un registro existente del mismo día (ej. peso + medidas), conservamos lo que ya tenía cargado
    const payload: BodyMeasurementWrite = {
      measured_on: raw.measured_on,
      weight_kg: raw.weight_kg ?? sameDateRow?.weight_kg ?? null,
      body_fat_pct: raw.body_fat_pct ?? sameDateRow?.body_fat_pct ?? null,
      neck_cm: raw.neck_cm ?? sameDateRow?.neck_cm ?? null,
      shoulders_cm: raw.shoulders_cm ?? sameDateRow?.shoulders_cm ?? null,
      chest_cm: raw.chest_cm ?? sameDateRow?.chest_cm ?? null,
      arm_relaxed_cm: raw.arm_relaxed_cm ?? sameDateRow?.arm_relaxed_cm ?? null,
      arm_flexed_cm: raw.arm_flexed_cm ?? sameDateRow?.arm_flexed_cm ?? null,
      waist_cm: raw.waist_cm ?? sameDateRow?.waist_cm ?? null,
      hip_cm: raw.hip_cm ?? sameDateRow?.hip_cm ?? null,
      thigh_cm: raw.thigh_cm ?? sameDateRow?.thigh_cm ?? null,
      calf_cm: raw.calf_cm ?? sameDateRow?.calf_cm ?? null,
      notes: raw.notes.trim() || sameDateRow?.notes || null
    };

    const wasEditing = !!targetId;
    this.saving = true;

    const request$ = targetId
      ? this.service.updateMeasurement(targetId, payload)
      : this.service.createMeasurement(payload);

    request$
      .pipe(finalize(() => {
        this.saving = false;
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: saved => {
          this.measurements = [
            saved,
            ...this.measurements.filter(row => row.id !== saved.id)
          ].sort((a, b) => b.measured_on.localeCompare(a.measured_on));

          this.compareToId = this.measurements[0]?.id ?? '';
          this.compareFromId = this.measurements[this.measurements.length - 1]?.id ?? '';
          this.selectedMonth = this.firstDayOfMonth(new Date(`${saved.measured_on}T12:00:00`));

          this.closeNotesModal();
          this.formVisible = false;
          this.editingId = null;
          this.successMessage = this.formMode === 'weight'
            ? (wasEditing ? 'Pesaje actualizado correctamente.' : 'Pesaje registrado correctamente.')
            : (wasEditing ? 'Medidas corporales actualizadas.' : 'Medidas corporales guardadas.');
        },
        error: (error: unknown) => {
          this.formVisible = false;
          this.errorMessage = this.readError(error, 'No se pudo guardar el registro.');
        }
      });
  }

  requestDelete(item: BodyMeasurement): void {
    this.showDeleteConfirmId = item.id;
  }

  cancelDelete(): void {
    this.showDeleteConfirmId = null;
  }

  confirmDelete(item: BodyMeasurement): void {
    this.deletingId = item.id;
    this.errorMessage = '';
    this.successMessage = '';

    this.service.deleteMeasurement(item.id)
      .pipe(finalize(() => {
        this.deletingId = null;
        this.showDeleteConfirmId = null;
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: () => {
          this.measurements = this.measurements.filter(row => row.id !== item.id);

          if (this.compareFromId === item.id) {
            this.compareFromId = this.measurements[this.measurements.length - 1]?.id ?? '';
          }
          if (this.compareToId === item.id) {
            this.compareToId = this.measurements[0]?.id ?? '';
          }

          this.successMessage = 'Medición eliminada.';
        },
        error: (error: unknown) => {
          this.errorMessage = this.readError(error, 'No se pudo eliminar la medición.');
        }
      });
  }

  // ─── Historial mensual ──────────────────────────────────────

  get monthLabel(): string {
    return this.selectedMonth.toLocaleDateString('es-AR', {
      month: 'long',
      year: 'numeric'
    });
  }

  get isCurrentMonth(): boolean {
    const current = this.firstDayOfMonth(new Date());
    return this.dateString(current) === this.dateString(this.selectedMonth);
  }

  get monthlyMeasurements(): BodyMeasurement[] {
    const monthKey = this.dateString(this.selectedMonth).slice(0, 7);
    const query = this.searchText.trim().toLocaleLowerCase('es-AR');

    return this.measurements.filter(item => {
      if (item.measured_on.slice(0, 7) !== monthKey) return false;
      if (!query) return true;

      return item.measured_on.includes(query) ||
        (item.notes ?? '').toLocaleLowerCase('es-AR').includes(query);
    });
  }

  previousMonth(): void {
    this.selectedMonth = new Date(
      this.selectedMonth.getFullYear(),
      this.selectedMonth.getMonth() - 1,
      1
    );
  }

  nextMonth(): void {
    this.selectedMonth = new Date(
      this.selectedMonth.getFullYear(),
      this.selectedMonth.getMonth() + 1,
      1
    );
  }

  goToCurrentMonth(): void {
    this.selectedMonth = this.firstDayOfMonth(new Date());
  }

  weekLabel(date: string): string {
    const start = this.startOfWeek(date);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);

    return `${this.formatShortDate(this.dateString(start))} – ${this.formatShortDate(this.dateString(end))}`;
  }

  get filteredMeasurements(): BodyMeasurement[] {
    const query = this.searchText.trim().toLocaleLowerCase('es-AR');

    return this.measurements.filter(item =>
      !query ||
      item.measured_on.includes(query) ||
      (item.notes ?? '').toLocaleLowerCase('es-AR').includes(query)
    );
  }

  // ─── Gráfico SVG ────────────────────────────────────────────

  get chartMeasurements(): BodyMeasurement[] {
    let rows = [...this.measurements].sort((a, b) =>
      a.measured_on.localeCompare(b.measured_on)
    );

    if (this.period !== 'all') {
      const months = this.period === '3m' ? 3 : this.period === '6m' ? 6 : 12;
      const cutoff = new Date();
      cutoff.setHours(12, 0, 0, 0);
      cutoff.setMonth(cutoff.getMonth() - months);
      const cutoffString = this.dateString(cutoff);
      rows = rows.filter(row => row.measured_on >= cutoffString);
    }

    return rows.filter(row => this.metricValue(row, this.selectedMetric) !== null);
  }

  get selectedMetricOption(): MeasurementMetricOption {
    return this.metricOptions.find(metric => metric.key === this.selectedMetric)
      ?? this.metricOptions[0];
  }

  get chartPoints(): ChartPoint[] {
    const rows = this.chartMeasurements;
    if (!rows.length) return [];

    const values = rows.map(row => this.metricValue(row, this.selectedMetric)!);
    const min = Math.min(...values);
    const max = Math.max(...values);

    const padding = max === min
      ? Math.max(Math.abs(max) * 0.04, 1)
      : (max - min) * 0.18;

    const low = min - padding;
    const high = max + padding;
    const layout = this.chartLayout;
    const plotWidth = layout.plotRight - layout.plotLeft;
    const plotHeight = layout.plotBottom - layout.plotTop;
    const valueRange = high - low;

    return rows.map((row, index) => {
      const value = values[index];
      const x = rows.length === 1
        ? (layout.plotLeft + layout.plotRight) / 2
        : layout.plotLeft + (index / (rows.length - 1)) * plotWidth;
      const y = layout.plotBottom - ((value - low) / valueRange) * plotHeight;

      return {
        x,
        y,
        value,
        date: row.measured_on,
        label: this.formatShortDate(row.measured_on)
      };
    });
  }

  get chartPolyline(): string {
    return this.chartPoints.map(point => `${point.x},${point.y}`).join(' ');
  }

  get chartAreaPath(): string {
    const points = this.chartPoints;
    if (points.length < 2) return '';

    const first = points[0];
    const last = points[points.length - 1];
    const baseline = this.chartLayout.plotBottom;

    return [
      `M ${first.x},${baseline}`,
      ...points.map(point => `L ${point.x},${point.y}`),
      `L ${last.x},${baseline}`,
      'Z'
    ].join(' ');
  }

  get chartTicks(): ChartTick[] {
    const points = this.chartPoints;
    if (!points.length) return [];

    const values = points.map(point => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = max === min
      ? Math.max(Math.abs(max) * 0.04, 1)
      : (max - min) * 0.18;

    const low = min - padding;
    const high = max + padding;
    const layout = this.chartLayout;
    const tickCount = 5;

    return Array.from({ length: tickCount }, (_, index) => {
      const ratio = index / (tickCount - 1);
      const value = high - (high - low) * ratio;
      const y = layout.plotTop + ratio * (layout.plotBottom - layout.plotTop);

      return {
        value,
        y,
        label: value.toLocaleString('es-AR', { maximumFractionDigits: 1 })
      };
    });
  }

  get chartDateLabels(): Array<{ x: number; label: string }> {
    const points = this.chartPoints;
    if (!points.length) return [];

    const maxLabels = this.isMobileChart ? 4 : 5;

    if (points.length <= maxLabels) {
      return points.map(point => ({ x: point.x, label: point.label }));
    }

    const indexes = Array.from(
      { length: maxLabels },
      (_, index) => Math.round(index * (points.length - 1) / (maxLabels - 1))
    );

    return [...new Set(indexes)].map(index => ({
      x: points[index].x,
      label: points[index].label
    }));
  }

  get chartMin(): number | null {
    const values = this.chartPoints.map(point => point.value);
    return values.length ? Math.min(...values) : null;
  }

  get chartMax(): number | null {
    const values = this.chartPoints.map(point => point.value);
    return values.length ? Math.max(...values) : null;
  }

  get firstChartValue(): number | null {
    return this.chartPoints[0]?.value ?? null;
  }

  get lastChartValue(): number | null {
    return this.chartPoints[this.chartPoints.length - 1]?.value ?? null;
  }

  get chartChange(): number | null {
    if (this.firstChartValue === null || this.lastChartValue === null) return null;
    return this.lastChartValue - this.firstChartValue;
  }

  get comparisonFrom(): BodyMeasurement | null {
    const first = this.measurements.find(item => item.id === this.compareFromId) ?? null;
    const second = this.measurements.find(item => item.id === this.compareToId) ?? null;
    return this.orderChronologically(first, second)[0];
  }
  get comparisonTo(): BodyMeasurement | null {
    const first = this.measurements.find(item => item.id === this.compareFromId) ?? null;
    const second = this.measurements.find(item => item.id === this.compareToId) ?? null;
    return this.orderChronologically(first, second)[1];
  }

  get comparisonMetrics(): Array<{
    option: MeasurementMetricOption;
    from: number | null;
    to: number | null;
    difference: number | null;
  }> {
    if (!this.comparisonFrom || !this.comparisonTo) return [];

    return this.metricOptions.map(option => {
      const from = this.metricValue(this.comparisonFrom as BodyMeasurement, option.key);
      const to = this.metricValue(this.comparisonTo as BodyMeasurement, option.key);

      return {
        option,
        from,
        to,
        difference: from !== null && to !== null ? to - from : null
      };
    }).filter(item => item.from !== null || item.to !== null);
  }

  metricValue(item: BodyMeasurement, key: BodyMeasurementMetric): number | null {
    const value = item[key];
    if (value === null || value === undefined) return null;

    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : null;
  }

  formatValue(value: number | null, unit: string, decimals = 1): string {
    if (value === null || !Number.isFinite(value)) return '—';

    return `${value.toLocaleString('es-AR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    })} ${unit}`;
  }

  formatDifference(value: number | null, unit: string): string {
    if (value === null) return 'Sin datos comparables';

    const sign = value > 0 ? '+' : value < 0 ? '−' : '';
    return `${sign}${Math.abs(value).toLocaleString('es-AR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    })} ${unit}`;
  }

  formatDate(date: string): string {
    return new Date(`${date}T12:00:00`).toLocaleDateString('es-AR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  }

  formatShortDate(date: string): string {
    return new Date(`${date}T12:00:00`).toLocaleDateString('es-AR', {
      day: '2-digit',
      month: 'short'
    });
  }

  hasAnyMeasurements(item: BodyMeasurement): boolean {
    return this.metricOptions.some(metric => this.metricValue(item, metric.key) !== null);
  }

  latestValue(key: BodyMeasurementMetric): number | null {
    const item = this.measurements.find(row => this.metricValue(row, key) !== null);
    return item ? this.metricValue(item, key) : null;
  }

  latestDateFor(key: BodyMeasurementMetric): string | null {
    const item = this.measurements.find(row => this.metricValue(row, key) !== null);
    return item?.measured_on ?? null;
  }

  previousValue(key: BodyMeasurementMetric): number | null {
    const rows = this.measurements.filter(row => this.metricValue(row, key) !== null);
    return rows.length > 1 ? this.metricValue(rows[1], key) : null;
  }

  differenceFromPrevious(key: BodyMeasurementMetric): number | null {
    const current = this.latestValue(key);
    const previous = this.previousValue(key);
    return current !== null && previous !== null ? current - previous : null;
  }

  setPeriod(value: '3m' | '6m' | '1y' | 'all'): void {
    this.period = value;
    this.hoveredChartDate = null;
    this.selectedChartDate = null;
  }

  setMetric(value: string): void {
    if (this.metricOptions.some(option => option.key === value)) {
      this.selectedMetric = value as BodyMeasurementMetric;
      this.hoveredChartDate = null;
      this.selectedChartDate = null;
    }
  }

  private sameWeek(first: string, second: string): boolean {
    return this.dateString(this.startOfWeek(first)) === this.dateString(this.startOfWeek(second));
  }

  /** La semana comienza el lunes y termina el domingo. */
  private startOfWeek(date: string): Date {
    const result = new Date(`${date}T12:00:00`);
    const day = result.getDay();
    result.setDate(result.getDate() + (day === 0 ? -6 : 1 - day));
    result.setHours(12, 0, 0, 0);
    return result;
  }

  private firstDayOfMonth(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), 1, 12);
  }

  private today(): string {
    return this.dateString(new Date());
  }

  private dateString(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private readError(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) return 'Tu sesión expiró. Volvé a iniciar sesión.';
      if (error.status === 403) return 'Necesitás ser usuario Premium para hacer esto.';

      if (error.error && error.error.error) {
        return error.error.error;
      }
    }

    if (error instanceof Error && error.message) return error.message;
    return fallback;
  }

  openGuide(): void {
    this.currentImageIndex = 0;
    this.showGuideImages = true;
  }

  closeGuide(): void {
    this.showGuideImages = false;
  }

  // ─── Modal compartido de notas ──────────────────────────────

  openNotesModal(target: NotesTarget): void {
    this.notesTarget = target;
    this.notesMaxLength = target === 'measurement' ? 1000 : 500;
    this.notesDraft = this.getNotesControl(target).value ?? '';
    this.showNotesModal = true;
  }

  closeNotesModal(): void {
    this.showNotesModal = false;
  }

  saveNotesDraft(): void {
    const control = this.getNotesControl(this.notesTarget);
    const value = this.notesDraft.slice(0, this.notesMaxLength);

    control.setValue(value);
    control.markAsDirty();
    control.updateValueAndValidity();

    this.showNotesModal = false;
  }

  private getNotesControl(target: NotesTarget): FormControl<string> {
    switch (target) {
      case 'measurement':
        return this.form.controls.notes;
      case 'inbody':
        return this.inbodyForm.controls.notes;
      case 'antro':
        return this.antroForm.controls.notes;
    }
  }

  // ─── InBody 120 y Antropometría ISAK II ─────────────────────

  loadStudies(): void {
    this.service.getInBodyStudies().subscribe({
      next: rows => {
        this.inbodyStudies = [...rows].sort((a, b) => b.measured_on.localeCompare(a.measured_on));
        this.compareInBodyToId = this.inbodyStudies[0]?.id ?? '';
        this.compareInBodyFromId = this.inbodyStudies[this.inbodyStudies.length - 1]?.id ?? '';
        this.cdr.markForCheck();
      },
      error: () => { }
    });

    this.service.getAntroStudies().subscribe({
      next: rows => {
        this.antroStudies = [...rows].sort((a, b) => b.measured_on.localeCompare(a.measured_on));
        this.compareAntroToId = this.antroStudies[0]?.id ?? '';
        this.compareAntroFromId = this.antroStudies[this.antroStudies.length - 1]?.id ?? '';
        this.cdr.markForCheck();
      },
      error: () => { }
    });
  }

  openInBodyModal(): void {
    this.closeNotesModal();
    this.errorMessage = '';
    this.successMessage = '';

    this.inbodyForm.reset({
      measured_on: this.today(),
      weight_kg: null,
      tbw_liters: null,
      protein_kg: null,
      minerals_kg: null,
      body_fat_kg: null,
      smm_kg: null,
      body_fat_pct: null,
      bmi: null,
      inbody_score: null,
      bmr_kcal: null,
      whr: null,
      visceral_fat_level: null,
      notes: ''
    });

    this.showInBodyModal = true;
  }

  closeInBodyModal(): void {
    this.closeNotesModal();
    this.showInBodyModal = false;
  }

  openAntroModal(): void {
    this.closeNotesModal();
    this.errorMessage = '';
    this.successMessage = '';

    this.antroForm.reset({
      measured_on: this.today(),
      adipose_kg: null,
      muscle_kg: null,
      residual_kg: null,
      bone_kg: null,
      skin_kg: null,
      notes: ''
    });

    this.showAntroModal = true;
  }

  closeAntroModal(): void {
    this.closeNotesModal();
    this.showAntroModal = false;
  }

  get antroPreviewTotalKg(): number {
    const raw = this.antroForm.getRawValue();
    return (
      (Number(raw.adipose_kg) || 0) +
      (Number(raw.muscle_kg) || 0) +
      (Number(raw.residual_kg) || 0) +
      (Number(raw.bone_kg) || 0) +
      (Number(raw.skin_kg) || 0)
    );
  }

  saveInBodyStudy(): void {
    if (this.inbodyForm.invalid) {
      this.inbodyForm.markAllAsTouched();
      return;
    }

    const raw = this.inbodyForm.getRawValue();
    const payload: InBodyStudyWrite = {
      measured_on: raw.measured_on,
      weight_kg: Number(raw.weight_kg),
      tbw_liters: Number(raw.tbw_liters),
      protein_kg: Number(raw.protein_kg),
      minerals_kg: Number(raw.minerals_kg),
      body_fat_kg: Number(raw.body_fat_kg),
      smm_kg: Number(raw.smm_kg),
      body_fat_pct: Number(raw.body_fat_pct),
      bmi: raw.bmi !== null ? Number(raw.bmi) : null,
      inbody_score: raw.inbody_score !== null ? Number(raw.inbody_score) : null,
      bmr_kcal: raw.bmr_kcal !== null ? Number(raw.bmr_kcal) : null,
      whr: raw.whr !== null ? Number(raw.whr) : null,
      visceral_fat_level: raw.visceral_fat_level !== null ? Number(raw.visceral_fat_level) : null,
      notes: raw.notes.trim() || null
    };

    this.savingStudy = true;
    this.service.createInBodyStudy(payload)
      .pipe(finalize(() => {
        this.savingStudy = false;
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: saved => {
          this.inbodyStudies = [saved, ...this.inbodyStudies.filter(study => study.id !== saved.id)]
            .sort((a, b) => b.measured_on.localeCompare(a.measured_on));
          this.compareInBodyToId = this.inbodyStudies[0]?.id ?? '';
          this.compareInBodyFromId = this.inbodyStudies[this.inbodyStudies.length - 1]?.id ?? '';

          this.closeNotesModal();
          this.showInBodyModal = false;
          this.compareTab = 'inbody';
          this.successMessage = 'Estudio InBody guardado correctamente.';
        },
        error: err => {
          this.errorMessage = this.readError(err, 'No se pudo guardar el estudio InBody.');
        }
      });
  }

  saveAntroStudy(): void {
    if (this.antroForm.invalid) {
      this.antroForm.markAllAsTouched();
      return;
    }

    const raw = this.antroForm.getRawValue();
    const total = this.antroPreviewTotalKg;
    const payload: AntroStudyWrite = {
      measured_on: raw.measured_on,
      adipose_kg: Number(raw.adipose_kg),
      muscle_kg: Number(raw.muscle_kg),
      residual_kg: Number(raw.residual_kg),
      bone_kg: Number(raw.bone_kg),
      skin_kg: Number(raw.skin_kg),
      total_mass_kg: Number(total.toFixed(3)),
      notes: raw.notes.trim() || null
    };

    this.savingStudy = true;
    this.service.createAntroStudy(payload)
      .pipe(finalize(() => {
        this.savingStudy = false;
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: saved => {
          this.antroStudies = [saved, ...this.antroStudies.filter(study => study.id !== saved.id)]
            .sort((a, b) => b.measured_on.localeCompare(a.measured_on));
          this.compareAntroToId = this.antroStudies[0]?.id ?? '';
          this.compareAntroFromId = this.antroStudies[this.antroStudies.length - 1]?.id ?? '';

          this.closeNotesModal();
          this.showAntroModal = false;
          this.compareTab = 'antro';
          this.successMessage = 'Antropometría ISAK II guardada correctamente.';
        },
        error: err => {
          this.errorMessage = this.readError(err, 'No se pudo guardar la antropometría.');
        }
      });
  }
  private orderChronologically<T extends { measured_on: string }>(
    first: T | null,
    second: T | null
  ): [T | null, T | null] {
    if (first && second && first.measured_on > second.measured_on) {
      return [second, first];
    }
    return [first, second];
  }
  get inbodyFrom(): InBodyStudy | null {
    const first = this.inbodyStudies.find(study => study.id === this.compareInBodyFromId) ?? null;
    const second = this.inbodyStudies.find(study => study.id === this.compareInBodyToId) ?? null;
    return this.orderChronologically(first, second)[0];
  }

  get inbodyTo(): InBodyStudy | null {
    const first = this.inbodyStudies.find(study => study.id === this.compareInBodyFromId) ?? null;
    const second = this.inbodyStudies.find(study => study.id === this.compareInBodyToId) ?? null;
    return this.orderChronologically(first, second)[1];
  }
  get antroFrom(): AntroStudy | null {
    const first = this.antroStudies.find(study => study.id === this.compareAntroFromId) ?? null;
    const second = this.antroStudies.find(study => study.id === this.compareAntroToId) ?? null;
    return this.orderChronologically(first, second)[0];
  }
  get antroTo(): AntroStudy | null {
    const first = this.antroStudies.find(study => study.id === this.compareAntroFromId) ?? null;
    const second = this.antroStudies.find(study => study.id === this.compareAntroToId) ?? null;
    return this.orderChronologically(first, second)[1];
  }

  // Genera las porciones del gráfico de torta para InBody (4 componentes que suman el peso).
  buildInBodyPie(study: InBodyStudy | null): PieSlice[] {
    if (!study) return [];

    const total = (study.tbw_liters + study.protein_kg + study.minerals_kg + study.body_fat_kg) || 1;
    const raw = [
      { key: 'tbw', label: 'Agua Corporal Total', kg: study.tbw_liters, color: '#3b82f6' },
      { key: 'protein', label: 'Proteínas', kg: study.protein_kg, color: '#287249' },
      { key: 'fat', label: 'Masa Grasa Corporal', kg: study.body_fat_kg, color: '#d97706' },
      { key: 'minerals', label: 'Minerales', kg: study.minerals_kg, color: '#64748b' }
    ];

    return raw.map(item => ({ ...item, pct: (item.kg / total) * 100 }));
  }

  // Genera las porciones del gráfico de torta para Antropometría ISAK II (5 masas).
  buildAntroPie(study: AntroStudy | null): PieSlice[] {
    if (!study) return [];

    const total = (
      study.adipose_kg + study.muscle_kg + study.residual_kg + study.bone_kg + study.skin_kg
    ) || 1;

    const raw = [
      { key: 'muscle', label: 'Masa Muscular', kg: study.muscle_kg, color: '#882958' },
      { key: 'adipose', label: 'Masa Adiposa', kg: study.adipose_kg, color: '#8488f5' },
      { key: 'bone', label: 'Masa Ósea', kg: study.bone_kg, color: '#67d8d8' },
      { key: 'residual', label: 'Masa Residual', kg: study.residual_kg, color: '#e6df8a' },
      { key: 'skin', label: 'Masa de la Piel', kg: study.skin_kg, color: '#601868' }
    ];

    return raw.map(item => ({ ...item, pct: (item.kg / total) * 100 }));
  }

  // Genera el conic-gradient CSS para renderizar el gráfico de torta.
  pieGradient(slices: PieSlice[]): string {
    if (!slices.length) return '#e7ede4';

    let acc = 0;
    const stops = slices.map(slice => {
      const start = acc;
      acc += slice.pct;
      return `${slice.color} ${start.toFixed(2)}% ${acc.toFixed(2)}%`;
    });

    return `conic-gradient(${stops.join(', ')})`;
  }

  get inbodyComparisonRows(): Array<{
    label: string;
    unit: string;
    decimals: number;
    invertColor?: boolean;
    from: number | null;
    to: number | null;
    diff: number | null;
  }> {
    if (!this.inbodyFrom || !this.inbodyTo) return [];

    const f = this.inbodyFrom;
    const t = this.inbodyTo;
    const rows = [
      { label: 'Peso Corporal', unit: 'kg', decimals: 1, invertColor: true, from: f.weight_kg, to: t.weight_kg },
      { label: 'Masa Músculo Esquelético (MME)', unit: 'kg', decimals: 1, invertColor: false, from: f.smm_kg, to: t.smm_kg },
      { label: 'Masa Grasa Corporal', unit: 'kg', decimals: 1, invertColor: true, from: f.body_fat_kg, to: t.body_fat_kg },
      { label: 'Porcentaje Grasa Corporal (PGC)', unit: '%', decimals: 1, invertColor: true, from: f.body_fat_pct, to: t.body_fat_pct },
      { label: 'Agua Corporal Total', unit: 'L', decimals: 1, invertColor: false, from: f.tbw_liters, to: t.tbw_liters },
      { label: 'Proteínas', unit: 'kg', decimals: 1, invertColor: false, from: f.protein_kg, to: t.protein_kg },
      { label: 'Minerales', unit: 'kg', decimals: 2, invertColor: false, from: f.minerals_kg, to: t.minerals_kg },
      { label: 'IMC', unit: 'kg/m²', decimals: 1, invertColor: true, from: f.bmi, to: t.bmi },
      { label: 'Puntuación InBody', unit: 'pts', decimals: 0, invertColor: false, from: f.inbody_score, to: t.inbody_score },
      { label: 'Tasa Metabólica Basal (TMB)', unit: 'kcal', decimals: 0, invertColor: false, from: f.bmr_kcal, to: t.bmr_kcal },
      { label: 'Relación Cintura-Cadera', unit: '', decimals: 2, invertColor: true, from: f.whr, to: t.whr },
      { label: 'Nivel de Grasa Visceral', unit: 'niv.', decimals: 0, invertColor: true, from: f.visceral_fat_level, to: t.visceral_fat_level }
    ];

    return rows.map(row => ({
      ...row,
      diff: row.from !== null && row.to !== null ? row.to - row.from : null
    }));
  }

  get antroComparisonRows(): Array<{
    label: string;
    fromKg: number;
    fromPct: number;
    toKg: number;
    toPct: number;
    diffKg: number;
    diffPct: number;
    invertColor?: boolean;
  }> {
    if (!this.antroFrom || !this.antroTo) return [];

    const f = this.antroFrom;
    const t = this.antroTo;
    const fTotal = (f.adipose_kg + f.muscle_kg + f.residual_kg + f.bone_kg + f.skin_kg) || 1;
    const tTotal = (t.adipose_kg + t.muscle_kg + t.residual_kg + t.bone_kg + t.skin_kg) || 1;

    const buildRow = (label: string, fKg: number, tKg: number, invertColor = false) => {
      const fromPct = (fKg / fTotal) * 100;
      const toPct = (tKg / tTotal) * 100;

      return {
        label,
        fromKg: fKg,
        fromPct,
        toKg: tKg,
        toPct,
        diffKg: tKg - fKg,
        diffPct: toPct - fromPct,
        invertColor
      };
    };

    return [
      buildRow('Masa Adiposa', f.adipose_kg, t.adipose_kg, true),
      buildRow('Masa Muscular', f.muscle_kg, t.muscle_kg, false),
      buildRow('Masa Residual', f.residual_kg, t.residual_kg, false),
      buildRow('Masa Ósea', f.bone_kg, t.bone_kg, false),
      buildRow('Masa de la Piel', f.skin_kg, t.skin_kg, false)
    ];
  }
}