import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  Signal,
  WritableSignal,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  Subject,
  catchError,
  exhaustMap,
  finalize,
  forkJoin,
  from,
  map,
  of,
  retry,
  switchMap,
  tap,
  throwError,
  timer
} from 'rxjs';

import { NutritionApiService } from '../../core/services/nutrition-api.service';
import { ProfileService, SupplementKey } from '../../core/services/profile.service';
import {
  BmrFormula,
  CalculatedTarget,
  ConfigMode,
  GoalType,
  MetabolicInput,
  Sex,
  WizardStepId,
  WizardStep
} from '../../core/models/profile.model';
import { EDUCATION_CONTENT, EducationTopic } from './metabolic-profile-education';
import { AuthService } from '@core/services/auth.service';
import { SupabaseService } from '../../core/services/supabase.service';
import { ActivatedRoute, Router } from '@angular/router';


@Component({
  selector: 'app-metabolic-profile',
  imports: [DecimalPipe, FormsModule],
  templateUrl: './metabolic-profile.html',
  styleUrl: './metabolic-profile.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'handleDocumentKeydown($event)'
  }
})
export class MetabolicProfile implements OnInit {
  private readonly profileService = inject(ProfileService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly nutritionApi = inject(NutritionApiService);
  private readonly authService = inject(AuthService);
  private readonly supabase = inject(SupabaseService).client;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly modalDialog = viewChild<ElementRef<HTMLElement>>('modalDialog');
  private readonly modalCloseButton = viewChild<ElementRef<HTMLButtonElement>>('modalCloseButton');
  private readonly personalDataModalDialog =
    viewChild<ElementRef<HTMLElement>>('personalDataModalDialog');
  private readonly personalDataCloseButton =
    viewChild<ElementRef<HTMLButtonElement>>('personalDataCloseButton');
  private readonly diabetesModalDialog =
    viewChild<ElementRef<HTMLElement>>('diabetesModalDialog');
  private readonly diabetesModalCloseButton =
    viewChild<ElementRef<HTMLButtonElement>>('diabetesModalCloseButton');

  private readonly clearSaveSuccess$ = new Subject<void>();
  private readonly clearPersonalDataMessage$ = new Subject<void>();
  private readonly saveDiabetesPreference$ = new Subject<{
    enabled: boolean;
    closeModal: boolean;
  }>();
  private readonly saveSupplementPreference$ = new Subject<{
    supplement: SupplementKey;
    enabled: boolean;
  }>();

  private lastFocusedElement: HTMLElement | null = null;

  private readonly isSavingTarget = signal(false);
  private readonly isSavingPersonalData = signal(false);

  // Preferencias de diabetes (carbohidratos netos)
  readonly trackNetCarbs = this.profileService.trackNetCarbs;
  readonly isDiabetesModalOpen = signal(false);
  readonly isSavingDiabetesMode = signal(false);

  // Preferencias de suplementación diaria
  readonly trackProteinSupplement = this.profileService.trackProteinSupplement;
  readonly trackCreatineSupplement = this.profileService.trackCreatineSupplement;
  readonly isSavingSupplements = signal(false);

  // Proveedor Google
  readonly isGoogleAuth = toSignal(
    from(this.supabase.auth.getUser()).pipe(
      map(({ data }) => data?.user?.app_metadata?.provider === 'google'),
      catchError(() => of(false))
    ),
    { initialValue: false }
  );

  readonly isCalculating = signal(false);
  readonly calcFeedback = signal<string | null>(null);

  // Señales de entrada del usuario (null permite borrar el input sin inyectar 0)
  readonly sex = signal<Sex>('male');
  readonly age = signal<number | null>(null);
  readonly weightKg = signal<number | null>(null);
  readonly heightCm = signal<number | null>(null);
  readonly bodyFatPct = signal<number | undefined>(undefined);

  // Señales de actividad, fórmula y objetivo
  readonly activityFactor = signal<number>(1.2);
  readonly formula = signal<BmrFormula>('mifflin');
  readonly goalType = signal<GoalType>('deficit');
  readonly kcalAdjustment = signal<number | null>(-300);

  // Señales de nutrientes en modo fórmula (g/kg para proteínas/grasas, g/1000 kcal para fibra)
  readonly proteinValue = signal<number | null>(1.8);
  readonly fatValue = signal<number | null>(0.8);
  readonly fiberValue = signal<number | null>(14);

  // Modo de configuración: 'formula' (automático) o 'manual' (gramos directos)
  readonly configMode = signal<ConfigMode>('formula');
  readonly manualProteinG = signal<number | null>(160);
  readonly manualCarbsG = signal<number | null>(200);
  readonly manualFatG = signal<number | null>(60);
  readonly manualFiberG = signal<number | null>(28);

  readonly saveSuccess = signal(false);
  readonly activeModal = signal<EducationTopic | null>(null);
  readonly educationContent = EDUCATION_CONTENT;

  readonly activeTarget = this.profileService.activeTarget;
  readonly serviceError = this.profileService.error;
  readonly isLoading = computed(
    () =>
      this.profileService.isLoading() ||
      this.isSavingTarget() ||
      this.isSavingPersonalData()
  );

  // Señales para el modal de edición de datos personales
  readonly isPersonalDataModalOpen = signal(false);
  readonly editName = signal<string>('');
  readonly editEmail = signal<string>('');
  readonly editBirthDate = signal<string>('');
  readonly personalDataMessage = signal<string>('');
  readonly personalDataError = signal<string>('');
  // Wizard paso a paso en mobile (solo primera configuración)
  readonly initialProfileResolved = signal(Boolean(this.profileService.activeTarget()));
  readonly isMobileWizardActive = signal(false);
  readonly currentWizardStepId = signal<WizardStepId>('anthropometry');
  readonly wizardStepError = signal<string | null>(null);
  readonly wizardSteps = computed<WizardStep[]>(() => {
    const steps: WizardStep[] = [
      { id: 'anthropometry', shortLabel: 'Datos', title: 'Antropometría' },
      { id: 'preferences', shortLabel: 'Salud', title: 'Diabetes y suplementos' }
    ];

    if (this.configMode() === 'formula') {
      steps.push({ id: 'activity', shortLabel: 'Actividad', title: 'Actividad y objetivo' });
    }

    steps.push(
      { id: 'nutrients', shortLabel: 'Macros', title: 'Macronutrientes y fibra' },
      { id: 'summary', shortLabel: 'Resumen', title: 'Tu objetivo diario' }
    );

    return steps;
  });

  readonly currentWizardStepIndex = computed(() => {
    const steps = this.wizardSteps();
    const index = steps.findIndex(step => step.id === this.currentWizardStepId());
    return index >= 0 ? index : 0;
  });

  readonly currentWizardStep = computed<WizardStep>(
    () => this.wizardSteps()[this.currentWizardStepIndex()]
  );

  readonly wizardProgressPct = computed(() => {
    const total = this.wizardSteps().length;
    return total > 0 ? Math.round(((this.currentWizardStepIndex() + 1) / total) * 100) : 100;
  });

  readonly isFirstWizardStep = computed(() => this.currentWizardStepIndex() === 0);
  readonly isBeforeSummaryStep = computed(
    () => this.currentWizardStepIndex() === this.wizardSteps().length - 2
  );

  readonly currentInput = computed<MetabolicInput>(() => {
    const base = {
      sex: this.sex(),
      age: this.age() ?? Number.NaN,
      weightKg: this.weightKg() ?? Number.NaN,
      heightCm: this.heightCm() ?? Number.NaN
    };

    if (this.configMode() === 'manual') {
      return {
        ...base,
        mode: 'manual',
        proteinG: this.manualProteinG() ?? Number.NaN,
        carbsG: this.manualCarbsG() ?? Number.NaN,
        fatG: this.manualFatG() ?? Number.NaN,
        fiberG: this.manualFiberG() ?? 0
      };
    }

    const proteinPerKg = this.proteinValue() ?? Number.NaN;

    return {
      ...base,
      mode: 'formula',
      bodyFatPct: this.bodyFatPct(),
      activityFactor: this.activityFactor(),
      formula: this.formula(),
      goalType: this.goalType(),
      kcalAdjustment: this.kcalAdjustment() ?? Number.NaN,
      proteinMode: 'per_kg',
      proteinValue: proteinPerKg,
      proteinRatioPerKg: proteinPerKg,
      fatMode: 'per_kg',
      fatValue: this.fatValue() ?? Number.NaN,
      fiberMode: 'per_1000kcal',
      fiberValue: this.fiberValue() ?? Number.NaN
    };
  });

  /**
   * Vista previa asíncrona emparejada con el snapshot exacto de inputs que la generó.
   */
  private readonly previewState = toSignal<{
    input: MetabolicInput;
    target: CalculatedTarget;
  } | null>(
    toObservable(this.currentInput).pipe(
      switchMap(input => {
        this.calcFeedback.set(null);

        if (!this.isValidInput(input)) {
          this.isCalculating.set(false);
          return of(null);
        }

        this.isCalculating.set(true);

        return timer(400).pipe(
          switchMap(() =>
            this.nutritionApi.calculateTarget(input).pipe(
              retry({
                count: 2,
                delay: (err: any, retryCount) => {
                  const status = Number(err?.status ?? err?.error?.status ?? 0);
                  if (status >= 400 && status < 500) {
                    return throwError(() => err);
                  }
                  return timer(1000 * retryCount);
                }
              }),
              map(target => {
                this.isCalculating.set(false);
                this.calcFeedback.set(null);
                return { input, target };
              }),
              catchError((err: unknown) => {
                this.isCalculating.set(false);
                const body = (err as any)?.error;
                const code = body?.code;

                if (code === 'NEGATIVE_CARBS') {
                  this.calcFeedback.set(
                    'Con este ajuste calórico no queda margen de carbohidratos sin superar las calorías objetivo. Subí el ajuste o reducí proteínas/grasas.'
                  );
                } else if (Array.isArray(body?.errors) && body.errors.length > 0) {
                  const messages = body.errors
                    .map((e: any) => e?.message)
                    .filter(Boolean);
                  this.calcFeedback.set(
                    messages.length > 0
                      ? messages.join(' · ')
                      : (body?.message || 'Revisá los valores ingresados para calcular tu objetivo.')
                  );
                } else if (body?.message) {
                  this.calcFeedback.set(body.message);
                } else {
                  this.calcFeedback.set(null);
                }

                return of(null);
              })
            )
          )
        );
      })
    ),
    { initialValue: null }
  );

  readonly preview = computed<CalculatedTarget | null>(
    () => this.previewState()?.target ?? null
  );

  readonly nutritionalWarnings: Signal<string[]> = computed<string[]>(() => {
    const target = this.preview();
    const weight = this.weightKg() ?? 0;
    if (!target || weight <= 0) return [];

    const warnings: string[] = [];

    if (target.wasClampedToMinKcal) {
      warnings.push(
        'Aplicamos el piso de seguridad de 1.000 kcal/día porque el ajuste ingresado quedaba por debajo de ese mínimo.'
      );
    }

    const proteinPerKg = target.proteinG / weight;
    if (proteinPerKg < 1.0) {
      warnings.push(
        `Proteínas bajas (${proteinPerKg.toFixed(2)} g/kg): como referencia general, se suele sugerir al menos 0,8–1,0 g/kg de peso corporal (y más si entrenás).`
      );
    }

    const fatPerKg = target.fatG / weight;
    if (fatPerKg < 0.5) {
      warnings.push(
        `Grasas bajas (${fatPerKg.toFixed(2)} g/kg): sostenerlas por debajo de 0,5 g/kg puede dificultar la regulación hormonal y la absorción de vitaminas.`
      );
    }

    return warnings;
  });

  readonly hasWarnings = computed<boolean>(
    () => this.nutritionalWarnings().length > 0 || Boolean(this.calcFeedback())
  );

  ngOnInit(): void {
    this.clearSaveSuccess$
      .pipe(
        switchMap(() => timer(3000)),
        tap(() => this.saveSuccess.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();

    this.clearPersonalDataMessage$
      .pipe(
        switchMap(() => timer(5000)),
        tap(() => this.personalDataMessage.set('')),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();

    this.saveDiabetesPreference$
      .pipe(
        exhaustMap(({ enabled, closeModal }) => {
          this.isSavingDiabetesMode.set(true);

          return this.profileService.updateTrackNetCarbs(enabled).pipe(
            tap(saved => {
              if (saved && closeModal) {
                this.isDiabetesModalOpen.set(false);
                this.restoreFocus();
              }
            }),
            finalize(() => this.isSavingDiabetesMode.set(false))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();

    this.saveSupplementPreference$
      .pipe(
        exhaustMap(({ supplement, enabled }) => {
          this.isSavingSupplements.set(true);

          return this.profileService
            .updateSupplementPreference(supplement, enabled)
            .pipe(finalize(() => this.isSavingSupplements.set(false)));
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();

    forkJoin({
      profile: this.profileService.loadUserProfile(),
      target: this.profileService.loadActiveTarget()
    })
      .pipe(
        tap(({ profile }) => {
          let profileAge: number | null = null;

          if (profile) {
            this.sex.set(profile.sex);
            this.heightCm.set(profile.heightCm);
            this.editBirthDate.set(profile.birthDate);
            this.editName.set(
              profile.displayName || this.authService.userProfile()?.displayName || ''
            );
            this.editEmail.set(this.authService.userProfile()?.email || '');

            profileAge = this.computeAgeFromBirthDate(profile.birthDate);
            if (profileAge !== null) {
              this.age.set(profileAge);
            }
          }

          this.applyActiveTarget(profileAge);

          const forceWizard =
            this.route.snapshot.queryParamMap.get('wizard') === '1';

          if (forceWizard || (!this.activeTarget() && !this.profileService.error())) {
            this.isMobileWizardActive.set(true);
            this.currentWizardStepId.set('anthropometry');
          } else {
            this.isMobileWizardActive.set(false);
          }
        }),
        finalize(() => this.initialProfileResolved.set(true)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  setNumericSignal(
    target: WritableSignal<number | null>,
    value: string | number | null | undefined
  ): void {
    this.wizardStepError.set(null);
    target.set(this.parseNumeric(value));
  }

  onBodyFatChange(value: string | number | null | undefined): void {
    this.wizardStepError.set(null);
    const parsed = this.parseNumeric(value);
    this.bodyFatPct.set(parsed ?? undefined);
  }

  setGoalType(value: GoalType): void {
    this.wizardStepError.set(null);
    this.wizardStepError.set(null);
    this.goalType.set(value);
    const adjustment = Math.abs(this.kcalAdjustment() ?? 0);

    if (value === 'deficit') {
      this.kcalAdjustment.set(-(adjustment || 300));
    } else if (value === 'surplus') {
      this.kcalAdjustment.set(adjustment || 200);
    } else {
      this.kcalAdjustment.set(0);
    }
  }

  onKcalAdjustmentChange(value: string | number | null | undefined): void {
    this.wizardStepError.set(null);
    const parsed = this.parseNumeric(value);
    this.kcalAdjustment.set(parsed);

    if (parsed === null) return;

    if (parsed < 0) {
      this.goalType.set('deficit');
    } else if (parsed > 0) {
      this.goalType.set('surplus');
    } else {
      this.goalType.set('maintain');
    }
  }

  openModal(topic: EducationTopic, event: Event): void {
    this.lastFocusedElement = event.currentTarget as HTMLElement;
    this.activeModal.set(topic);
    this.focusCloseButton(this.modalCloseButton);
  }

  closeModal(): void {
    this.activeModal.set(null);
    this.restoreFocus();
  }

  openPersonalDataModal(event: Event): void {
    this.lastFocusedElement = event.currentTarget as HTMLElement;
    this.personalDataError.set('');
    this.isPersonalDataModalOpen.set(true);
    this.focusCloseButton(this.personalDataCloseButton);
  }

  closePersonalDataModal(force = false): void {
    if (!force && this.isSavingPersonalData()) return;
    this.isPersonalDataModalOpen.set(false);
    this.restoreFocus();
  }

  onDiabetesCheckboxClick(event: MouseEvent): void {
    event.preventDefault();

    if (this.isSavingDiabetesMode()) return;

    if (!this.trackNetCarbs()) {
      this.lastFocusedElement = event.currentTarget as HTMLElement;
      this.isDiabetesModalOpen.set(true);
      this.focusCloseButton(this.diabetesModalCloseButton);
      return;
    }

    this.saveDiabetesPreference$.next({ enabled: false, closeModal: false });
  }

  confirmDiabetesMode(): void {
    this.saveDiabetesPreference$.next({ enabled: true, closeModal: true });
  }

  cancelDiabetesModal(): void {
    if (this.isSavingDiabetesMode()) return;
    this.isDiabetesModalOpen.set(false);
    this.restoreFocus();
  }

  onSupplementCheckboxClick(supplement: SupplementKey, event: MouseEvent): void {
    event.preventDefault();

    if (this.isSavingSupplements()) return;

    const currentValue =
      supplement === 'protein'
        ? this.trackProteinSupplement()
        : this.trackCreatineSupplement();

    this.saveSupplementPreference$.next({
      supplement,
      enabled: !currentValue
    });
  }

  handleDocumentKeydown(event: KeyboardEvent): void {
    const isEducationOpen = Boolean(this.activeModal());
    const isPersonalOpen = this.isPersonalDataModalOpen();
    const isDiabetesOpen = this.isDiabetesModalOpen();
    if (!isEducationOpen && !isPersonalOpen && !isDiabetesOpen) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      if (isEducationOpen) {
        this.closeModal();
      } else if (isPersonalOpen) {
        this.closePersonalDataModal();
      } else {
        this.cancelDiabetesModal();
      }
      return;
    }

    const dialog = isEducationOpen
      ? this.modalDialog()?.nativeElement
      : isPersonalOpen
        ? this.personalDataModalDialog()?.nativeElement
        : this.diabetesModalDialog()?.nativeElement;

    if (event.key !== 'Tab' || !dialog) return;

    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter(element => element.offsetParent !== null);

    if (focusable.length === 0) {
      event.preventDefault();
      dialog.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (
      event.shiftKey &&
      (document.activeElement === first || !dialog.contains(document.activeElement))
    ) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (document.activeElement === last || !dialog.contains(document.activeElement))
    ) {
      event.preventDefault();
      first.focus();
    }
  }

  savePersonalData(): void {
    if (this.isLoading()) return;

    if (!this.editName().trim() || !this.editBirthDate()) {
      this.personalDataError.set('Completá tu nombre y fecha de nacimiento antes de guardar.');
      return;
    }

    this.personalDataError.set('');
    this.isSavingPersonalData.set(true);

    const currentEmail = this.authService.userProfile()?.email;
    const shouldUpdateEmail =
      !this.isGoogleAuth() && this.editEmail() !== currentEmail;

    const emailUpdate$ = shouldUpdateEmail
      ? from(this.authService.updateEmail(this.editEmail())).pipe(
        map(emailSuccess => ({
          requiresEmailConfirmation: emailSuccess,
          emailErrorMsg: emailSuccess
            ? ''
            : (this.authService.currentError()?.userMessage ||
              'No se pudo procesar el cambio de email.')
        })),
        catchError(() =>
          of({
            requiresEmailConfirmation: false,
            emailErrorMsg: 'No se pudo procesar el cambio de email.'
          })
        )
      )
      : of({ requiresEmailConfirmation: false, emailErrorMsg: '' });

    emailUpdate$
      .pipe(
        switchMap(emailResult =>
          this.profileService
            .updatePersonalData(this.editName(), this.editBirthDate())
            .pipe(map(profileSaved => ({ ...emailResult, profileSaved })))
        ),
        tap(({ profileSaved, requiresEmailConfirmation, emailErrorMsg }) => {
          if (!profileSaved) {
            this.personalDataError.set('Ocurrió un error al guardar tu nombre y fecha.');
            return;
          }

          const updatedAge = this.computeAgeFromBirthDate(this.editBirthDate());
          if (updatedAge !== null) {
            this.age.set(updatedAge);
          }

          if (emailErrorMsg) {
            this.personalDataError.set(`Nombre guardado, pero: ${emailErrorMsg}`);
            return;
          }

          this.closePersonalDataModal(true);
          this.personalDataMessage.set(
            requiresEmailConfirmation
              ? 'Datos guardados. Revisá tu nueva casilla para confirmar el cambio de email.'
              : 'Tus datos personales se actualizaron correctamente.'
          );
          this.clearPersonalDataMessage$.next();
        }),
        finalize(() => this.isSavingPersonalData.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  save(): void {
    const state = this.previewState();

    if (!state || this.isLoading() || this.isCalculating()) {
      return;
    }

    const { input, target: result } = state;

    this.isSavingTarget.set(true);
    this.saveSuccess.set(false);

    const isManual = input.mode === 'manual';
    const safeWeight = input.weightKg > 0 ? input.weightKg : 70;
    const safeAge = input.age > 0 ? input.age : 30;
    const safeHeight = input.heightCm > 0 ? input.heightCm : 170;

    const rawActivity = Number(isManual ? this.activityFactor() : input.activityFactor);
    const safeActivity =
      Number.isFinite(rawActivity) && rawActivity >= 1.0 && rawActivity <= 2.5
        ? rawActivity
        : 1.2;

    const manualProteinPerKg = Math.min(
      999.99,
      Math.max(0, Math.round((result.proteinG / safeWeight) * 100) / 100)
    );

    const manualFatPerKg = Math.min(
      9999.99,
      Math.max(0, Math.round((result.fatG / safeWeight) * 100) / 100)
    );

    const manualFiberPer1000 =
      result.targetKcal > 0
        ? Math.min(
          9999.9,
          Math.max(
            0,
            Math.round((result.fiberG / (result.targetKcal / 1000)) * 10) / 10
          )
        )
        : 14;

    this.profileService
      .saveUserProfile(input.sex, safeHeight)
      .pipe(
        switchMap(profileSaved => {
          if (!profileSaved) return EMPTY;

          return this.profileService.saveTarget({
            is_active: true,
            weight_kg: safeWeight,
            body_fat_pct: isManual ? null : (input.bodyFatPct ?? null),
            age_years: Math.round(safeAge),
            activity_factor: safeActivity,
            bmr_formula: isManual ? 'mifflin' : (input.formula ?? 'mifflin'),
            goal_type: isManual ? this.goalType() : (input.goalType ?? 'deficit'),
            kcal_adjustment: isManual ? 0 : Math.round(input.kcalAdjustment ?? 0),
            protein_per_kg: isManual
              ? manualProteinPerKg
              : (input.proteinValue ?? 1.8),
            fat_mode: 'per_kg',
            fat_value: isManual
              ? manualFatPerKg
              : (input.fatValue ?? 0.8),
            fiber_mode: 'per_1000kcal',
            fiber_value: isManual
              ? manualFiberPer1000
              : (input.fiberValue ?? 14),
            bmr_kcal: result.bmr,
            tdee_kcal: result.tdee,
            target_kcal: result.targetKcal,
            protein_g: result.proteinG,
            fat_g: result.fatG,
            carbs_g: result.carbsG,
            fiber_g: result.fiberG
          });
        }),
        switchMap(saved => {
          if (!saved) return EMPTY;

          if (this.isMobileWizardActive()) {
            this.isMobileWizardActive.set(false);
            return from(this.router.navigate(['/nutricion']));
          }

          this.saveSuccess.set(true);
          this.clearSaveSuccess$.next();
          return EMPTY;
        }),
        catchError((error: unknown) => {
          console.error('Error al guardar el objetivo metabólico:', error);
          return EMPTY;
        }),
        finalize(() => this.isSavingTarget.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  private parseNumeric(value: string | number | null | undefined): number | null {
    if (value === '' || value === null || value === undefined) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private focusCloseButton(buttonRef: Signal<ElementRef<HTMLButtonElement> | undefined>): void {
    timer(0)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        buttonRef()?.nativeElement.focus();
      });
  }

  private restoreFocus(): void {
    timer(0)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.lastFocusedElement?.focus();
        this.lastFocusedElement = null;
      });
  }

  private applyActiveTarget(profileAge?: number | null): void {
    const current = this.activeTarget();
    if (!current) return;

    const isManual = Number(current.bmr_kcal ?? 0) === 0;
    this.configMode.set(isManual ? 'manual' : 'formula');

    if (current.weight_kg != null) {
      this.weightKg.set(Number(current.weight_kg));
    }

    if (profileAge !== undefined && profileAge !== null) {
      this.age.set(profileAge);
    } else if (current.age_years != null) {
      this.age.set(Number(current.age_years));
    }

    if (current.activity_factor != null) {
      this.activityFactor.set(Number(current.activity_factor));
    }

    if (current.bmr_formula) {
      this.formula.set(current.bmr_formula);
    }

    if (current.goal_type) {
      this.goalType.set(current.goal_type);
    }

    if (current.kcal_adjustment != null) {
      this.kcalAdjustment.set(Number(current.kcal_adjustment));
    }

    this.bodyFatPct.set(
      current.body_fat_pct != null ? Number(current.body_fat_pct) : undefined
    );

    if (!isManual) {
      this.proteinValue.set(Number(current.protein_per_kg ?? 1.8));
      this.fatValue.set(Number(current.fat_value ?? 0.8));
      this.fiberValue.set(Number(current.fiber_value ?? 14));
    }

    this.manualProteinG.set(Math.round(Number(current.protein_g ?? 160)));
    this.manualCarbsG.set(Math.round(Number(current.carbs_g ?? 200)));
    this.manualFatG.set(Math.round(Number(current.fat_g ?? 60)));
    this.manualFiberG.set(Math.round(Number(current.fiber_g ?? 25)));
  }

  private isValidInput(input: MetabolicInput): boolean {
    const validAnthropometry =
      Number.isInteger(input.age) && input.age >= 14 && input.age <= 120 &&
      Number.isFinite(input.weightKg) && input.weightKg >= 20 && input.weightKg <= 500 &&
      Number.isFinite(input.heightCm) && input.heightCm >= 80 && input.heightCm <= 250;

    if (input.mode === 'manual') {
      const p = Number(input.proteinG);
      const c = Number(input.carbsG);
      const f = Number(input.fatG);
      const fib = Number(input.fiberG ?? 0);

      return Boolean(
        validAnthropometry &&
        Number.isFinite(p) && p >= 10 && p <= 600 &&
        Number.isFinite(c) && c >= 0 && c <= 1200 &&
        Number.isFinite(f) && f >= 10 && f <= 400 &&
        Number.isFinite(fib) && fib >= 0 && fib <= 150
      );
    }

    const activity = Number(input.activityFactor);
    const adjustment = Number(input.kcalAdjustment);
    const protein = Number(input.proteinValue);
    const fat = Number(input.fatValue);
    const fiber = Number(input.fiberValue);

    const validActivity = Number.isFinite(activity) && activity >= 1 && activity <= 2.5;
    const validAdjustment = Number.isInteger(adjustment) && adjustment >= -3000 && adjustment <= 3000;
    const validProtein = Number.isFinite(protein) && protein >= 0.8 && protein <= 3.5;
    const validFat = Number.isFinite(fat) && fat >= 0.4 && fat <= 2.5;
    const validFiber = Number.isFinite(fiber) && fiber >= 0 && fiber <= 50;

    const hasBodyFat = input.bodyFatPct !== undefined;
    const validBodyFatRange =
      !hasBodyFat ||
      (Number.isFinite(input.bodyFatPct) && input.bodyFatPct! >= 3 && input.bodyFatPct! <= 60);
    const validBodyFat =
      (input.formula !== 'katch' || hasBodyFat) && validBodyFatRange;

    return Boolean(
      validAnthropometry && validActivity && validAdjustment &&
      validProtein && validFat && validFiber && validBodyFat
    );
  }

  private computeAgeFromBirthDate(birthDateStr?: string | null): number | null {
    if (!birthDateStr) return null;
    const birthDate = new Date(`${birthDateStr}T00:00:00`);
    if (Number.isNaN(birthDate.getTime())) return null;

    const today = new Date();
    let calculatedAge = today.getFullYear() - birthDate.getFullYear();
    const birthdayHasNotOccurred =
      today.getMonth() < birthDate.getMonth() ||
      (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate());

    if (birthdayHasNotOccurred) {
      calculatedAge--;
    }

    return calculatedAge >= 0 && calculatedAge <= 120 ? calculatedAge : null;
  }

  setConfigMode(mode: ConfigMode): void {
    this.configMode.set(mode);
    this.wizardStepError.set(null);

    if (mode === 'manual' && this.currentWizardStepId() === 'activity') {
      this.currentWizardStepId.set('nutrients');
    }
  }

  nextWizardStep(): void {
    const error = this.validateCurrentWizardStep();
    if (error) {
      this.wizardStepError.set(error);
      return;
    }

    this.wizardStepError.set(null);
    const steps = this.wizardSteps();
    const nextIndex = this.currentWizardStepIndex() + 1;

    if (nextIndex < steps.length) {
      this.currentWizardStepId.set(steps[nextIndex].id);
      this.scrollToTop();
    }
  }

  prevWizardStep(): void {
    this.wizardStepError.set(null);
    const steps = this.wizardSteps();
    const prevIndex = this.currentWizardStepIndex() - 1;

    if (prevIndex >= 0) {
      this.currentWizardStepId.set(steps[prevIndex].id);
      this.scrollToTop();
    }
  }

  goToWizardStep(stepId: WizardStepId): void {
    const steps = this.wizardSteps();
    const targetIndex = steps.findIndex(step => step.id === stepId);

    if (targetIndex < 0 || targetIndex > this.currentWizardStepIndex()) {
      return;
    }

    this.wizardStepError.set(null);
    this.currentWizardStepId.set(stepId);
    this.scrollToTop();
  }

  exitMobileWizard(): void {
    this.wizardStepError.set(null);
    this.isMobileWizardActive.set(false);
    this.scrollToTop();
  }

  private validateCurrentWizardStep(): string | null {
    switch (this.currentWizardStep().id) {
      case 'anthropometry': {
        const age = this.age();
        const weight = this.weightKg();
        const height = this.heightCm();

        const validBase =
          age !== null && Number.isInteger(age) && age >= 14 && age <= 120 &&
          weight !== null && Number.isFinite(weight) && weight >= 20 && weight <= 500 &&
          height !== null && Number.isFinite(height) && height >= 80 && height <= 250;

        if (!validBase) {
          return 'Completá tu edad (14–120), peso (20–500 kg) y altura (80–250 cm) para continuar.';
        }

        if (this.configMode() === 'formula') {
          const bf = this.bodyFatPct();
          if (
            this.formula() === 'katch' &&
            (bf === undefined || !Number.isFinite(bf) || bf < 3 || bf > 60)
          ) {
            return 'Para usar Katch-McArdle necesitás ingresar tu porcentaje de grasa corporal (3% a 60%).';
          }
          if (bf !== undefined && (!Number.isFinite(bf) || bf < 3 || bf > 60)) {
            return 'El porcentaje de grasa corporal debe estar entre 3% y 60%.';
          }
        }
        return null;
      }

      case 'activity': {
        const activity = Number(this.activityFactor());
        const adjustment = this.kcalAdjustment();

        if (!Number.isFinite(activity) || activity < 1 || activity > 2.5) {
          return 'Seleccioná un nivel de actividad válido.';
        }

        if (
          adjustment === null ||
          !Number.isInteger(adjustment) ||
          adjustment < -3000 ||
          adjustment > 3000
        ) {
          return 'Ingresá un ajuste calórico entero entre -3.000 y 3.000 kcal.';
        }
        return null;
      }

      case 'nutrients': {
        if (this.configMode() === 'manual') {
          const p = this.manualProteinG();
          const c = this.manualCarbsG();
          const f = this.manualFatG();
          const fib = this.manualFiberG() ?? 0;

          const validManual =
            p !== null && Number.isFinite(p) && p >= 10 && p <= 600 &&
            c !== null && Number.isFinite(c) && c >= 0 && c <= 1200 &&
            f !== null && Number.isFinite(f) && f >= 10 && f <= 400 &&
            Number.isFinite(fib) && fib >= 0 && fib <= 150;

          if (!validManual) {
            return 'Revisá los gramos de proteínas (10–600), carbohidratos (0–1200), grasas (10–400) y fibra (0–150).';
          }
          return null;
        }

        const p = this.proteinValue();
        const f = this.fatValue();
        const fib = this.fiberValue();

        const validFormula =
          p !== null && Number.isFinite(p) && p >= 0.8 && p <= 3.5 &&
          f !== null && Number.isFinite(f) && f >= 0.4 && f <= 2.5 &&
          fib !== null && Number.isFinite(fib) && fib >= 0 && fib <= 50;

        if (!validFormula) {
          return 'Revisá proteínas (0,8–3,5 g/kg), grasas (0,4–2,5 g/kg) y fibra (0–50 g/1.000 kcal).';
        }
        return null;
      }

      default:
        return null;
    }
  }

  private scrollToTop(): void {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
}