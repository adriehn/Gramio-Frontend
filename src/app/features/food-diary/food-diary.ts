
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, catchError, distinctUntilChanged, finalize, of, switchMap, timer } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RecipeCreatorModal } from './recipe-creator-modal/recipe-creator-modal';
import { ProfileService } from '../../core/services/profile.service';
import { effect } from '@angular/core';
import { FoodDiaryService } from '../../core/services/food-diary.service';
import {
  DiaryEntry,
  FoodItem,
  MealGroup,
  MealType,
  FoodHistoryItem,
  CustomFoodPayload
} from '../../core/models/food-diary.model'; import { SubscriptionService } from '@core/services/subscription.service';
@Component({
  selector: 'app-food-diary',
  standalone: true,
  imports: [CommonModule, FormsModule, RecipeCreatorModal],
  templateUrl: './food-diary.html',
  styleUrl: './food-diary.css'
})

export class FoodDiary {

  readonly diary = inject(FoodDiaryService);
  readonly profileService = inject(ProfileService);
  private readonly destroyRef = inject(DestroyRef);
  // 1. Agregá el signal para controlar la visibilidad del modal
  readonly showRecipeModal = signal(false);
  // Búsqueda de alimentos
  readonly searchTerm = signal('');
  readonly searchResults = signal<FoodItem[]>([]);
  readonly selectedFood = signal<FoodItem | null>(null);
  grams = signal<number | null>(100);
  readonly sessionClosed = signal(false);
  // Grupo de comida activo
  readonly groupType = signal<MealType>('breakfast');
  readonly groupLabel = signal('Desayuno');
  readonly selectedDate = signal<string>(this.getTodayDate());
  // Estados de interfaz
  readonly searching = signal(false);
  readonly localError = signal<string | null>(null);

  // Edición y eliminación de grupos
  readonly editingGroup = signal<MealGroup | null>(null);
  readonly editGroupLabel = signal('');
  readonly editGroupType = signal<MealType>('breakfast');

  readonly deletingGroup = signal<MealGroup | null>(null);
  readonly groupActionBusy = signal(false);

  private readonly searchTerms$ = new Subject<string>();
  // Edición de alimentos
  readonly editingEntry = signal<DiaryEntry | null>(null);
  readonly editSelectedFood = signal<FoodItem | null>(null);
  readonly editSearchTerm = signal('');
  readonly editSearchResults = signal<FoodItem[]>([]);
  readonly editGrams = signal<number | null>(null);
  readonly editSearching = signal(false);
  readonly editSaving = signal(false);
  deleteEntryModal = signal<DiaryEntry | null>(null);
  showFinishDayModal = signal(false);
  readonly trainingNote = signal('');
  readonly closingDay = signal(false);
  private readonly editSearchTerms$ = new Subject<string>();
  readonly deletingCustomRecipe = signal<FoodItem | null>(null);
  readonly recipeActionBusy = signal(false);
  readonly editingRecipeId = signal<string | null>(null);
  readonly showMyRecipesModal = signal(false);
  readonly myRecipes = signal<FoodItem[]>([]);
  readonly loadingMyRecipes = signal(false);
  readonly showHelpModal = signal(false);
  // Mis alimentos y etiquetas personalizadas.
  readonly showMyCustomFoodsModal = signal(false);
  readonly loadingMyCustomFoods = signal(false);
  // Edición y eliminación de etiquetas personalizadas.
  readonly editingCustomFood = signal<FoodItem | null>(null);
  readonly deletingCustomFood = signal<FoodItem | null>(null);

  readonly customFoodActionBusy = signal(false);

  readonly editCustomFoodName = signal('');
  readonly editCustomFoodKcal = signal<number | null>(null);
  readonly editCustomFoodProtein = signal<number | null>(null);
  readonly editCustomFoodCarbs = signal<number | null>(null);
  readonly editCustomFoodFat = signal<number | null>(null);
  readonly editCustomFoodFiber = signal<number | null>(null);
  //señales para el ranking
  readonly showLabelModal = signal(false);
  readonly showHistoryModal = signal(false);
  readonly historyFilter = signal<'count' | 'grams'>('count');
  readonly historyData = signal<FoodHistoryItem[]>([]);
  readonly loadingHistory = signal(false);
  // --- MODAL CARGAR ETIQUETA ---
  readonly manualName = signal('');
  readonly manualQuantity = signal<number | null>(null);
  readonly manualKcal = signal<number | null>(null);
  readonly manualProtein = signal<number | null>(null);
  readonly manualCarbs = signal<number | null>(null);
  readonly manualFat = signal<number | null>(null);
  readonly manualFiber = signal<number | null>(null);
  readonly manualSaving = signal(false);
  // --- Premium ---
  private readonly subscription = inject(SubscriptionService);
  readonly checkingRecipeAccess = signal(false);
  // Gemini
  readonly aiRecommendation = signal<string | null>(null);
  readonly isAILoading = signal(false);
  readonly aiError = signal<string | null>(null);


  readonly filteredHistory = computed(() => {
    const filter = this.historyFilter();
    const items = [...this.historyData()];

    if (filter === 'count') {
      return items.sort((a, b) => b.timesEaten - a.timesEaten);
    } else {
      return items.sort((a, b) => b.totalGrams - a.totalGrams);
    }
  });

  //Modal Etiqueta Manual
  openLabelModal(): void {
    if (!this.subscription.hasPremiumAccess()) {
      this.subscription.openPremiumModal('custom_foods');
      return;
    }

    this.manualName.set('');
    this.manualQuantity.set(100);
    this.manualKcal.set(0);
    this.manualProtein.set(0);
    this.manualCarbs.set(0);
    this.manualFat.set(0);
    this.manualFiber.set(0);
    this.localError.set(null);
    this.showLabelModal.set(true);
  }

  toNullableNumber(value: unknown): number | null {
    if (value === '' || value === null || value === undefined) return null;
    if (typeof value === 'string') {
      value = value.replace(',', '.');
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }

  saveManualLabel(): void {
    if (this.manualSaving()) return;

    const name = this.manualName().trim();
    const portion = this.manualQuantity();

    if (!name) {
      this.localError.set('Ingresá el nombre del alimento.');
      return;
    }

    if (portion === null || !Number.isFinite(portion) || portion <= 0) {
      this.localError.set('La porción debe ser mayor que cero.');
      return;
    }

    const factor = 100 / portion;

    const to100g = (value: number | null): number =>
      Math.round((value ?? 0) * factor * 10) / 10;

    const payload = {
      name,
      kcal_100: to100g(this.manualKcal()),
      protein_100: to100g(this.manualProtein()),
      carbs_100: to100g(this.manualCarbs()),
      fat_100: to100g(this.manualFat()),
      fiber_100: to100g(this.manualFiber()),
    };

    this.manualSaving.set(true);
    this.localError.set(null);

    this.diary.createCustomFood(payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.manualSaving.set(false))
      )
      .subscribe({
        next: (createdFood) => {
          this.showLabelModal.set(false);
          this.localError.set(null);
          this.selectFood(createdFood);
        },
        error: (error: unknown) => {
          console.error('Error creando alimento personalizado:', error);

          if (
            typeof error === 'object' &&
            error !== null &&
            'code' in error &&
            error.code === 'PREMIUM_REQUIRED'
          ) {
            this.subscription.openPremiumModal('custom_foods');
            return;
          }

          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo crear el alimento personalizado.'
            )
          );
        }
      });
  }


  //Modal Ver Historial
  openHistoryModal(): void {
    this.localError.set(null);
    this.loadingHistory.set(true);
    this.showHistoryModal.set(true);

    this.diary.getFoodHistory()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingHistory.set(false))
      )
      .subscribe({
        next: (history) => {
          this.historyData.set(history);
        },
        error: (error: unknown) => {
          this.localError.set(
            this.getErrorMessage(error, 'No se pudo cargar el historial.')
          );
          this.showHistoryModal.set(false);
        }
      });
  }

  // Señal computada que cruza el consumo con el objetivo
  // Señal computada que cruza el consumo con el objetivo
  readonly macroProgress = computed(() => {
    const totals = this.diary.dailyTotals();
    const target = this.profileService.activeTarget();

    if (!target) return null;

    // Función auxiliar para sacar el porcentaje sin pasarse del 100% en la barra visual
    const calcPct = (current: number, max: number) =>
      max > 0 ? Math.min(Math.round((current / max) * 100), 100) : 0;

    return {
      kcal: {
        current: Math.round(totals.kcal),
        max: Math.round(target.target_kcal),
        pct: calcPct(totals.kcal, target.target_kcal)
      },
      protein: {
        current: Math.round(totals.protein),
        max: Math.round(target.protein_g),
        pct: calcPct(totals.protein, target.protein_g)
      },
      carbs: {
        current: Math.round(totals.carbs),
        max: Math.round(target.carbs_g),
        pct: calcPct(totals.carbs, target.carbs_g)
      },
      fat: {
        current: Math.round(totals.fat),
        max: Math.round(target.fat_g),
        pct: calcPct(totals.fat, target.fat_g)
      },
      fiber: {
        current: Math.round(totals.fiber),
        max: Math.round(target.fiber_g),
        pct: calcPct(totals.fiber, target.fiber_g)
      }
    };
  });

  readonly editNutrientPreview = computed(() => {
    const food = this.editSelectedFood();
    const grams = this.editGrams();

    if (!food || grams === null || !Number.isFinite(grams) || grams <= 0 || grams > 10000) {
      return null;
    }

    const factor = grams / 100;

    return {
      kcal: Math.round(food.kcal_100 * factor * 10) / 10,
      protein: Math.round(food.protein_100 * factor * 10) / 10,
      carbs: Math.round(food.carbs_100 * factor * 10) / 10,
      fat: Math.round(food.fat_100 * factor * 10) / 10,
      fiber: Math.round(food.fiber_100 * factor * 10) / 10
    };
  });
  // Vista previa nutricional según la cantidad ingresada
  readonly nutrientPreview = computed(() => {
    const food = this.selectedFood();
    const grams = this.grams();

    if (!food || grams === null || !Number.isFinite(grams) || grams <= 0) {
      return null;
    }

    const factor = grams / 100;

    return {
      kcal: food.kcal_100 * factor,
      protein: food.protein_100 * factor,
      carbs: food.carbs_100 * factor,
      fat: food.fat_100 * factor,
      fiber: food.fiber_100 * factor
    };
  });

  constructor() {
    this.initializeDiary();
    this.initializeFoodSearch();
    this.profileService.loadActiveTarget().subscribe();
    // Efecto para reaccionar si el objetivo cambia en otra pantalla o pestaña
    effect(() => {
      const target = this.profileService.activeTarget();
    });
  }

  // =========================================================
  // Inicialización
  // =========================================================

  private initializeDiary(): void {
    this.diary.initialize()
      .pipe(
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        error: (error: unknown) => {
          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo cargar la información de la jornada.'
            )
          );
        }
      });
  }

  private initializeFoodSearch(): void {
    this.searchTerms$
      .pipe(
        distinctUntilChanged(),
        switchMap(term => {
          const normalizedTerm = term.trim();

          if (normalizedTerm.length < 2) {
            this.searching.set(false);
            this.searchResults.set([]);

            return of([] as FoodItem[]);
          }

          this.searching.set(true);
          this.localError.set(null);

          return timer(250).pipe(
            switchMap(() => this.diary.searchFoods(normalizedTerm)),

            catchError((error: unknown) => {
              this.localError.set(
                this.getErrorMessage(
                  error,
                  'No se pudieron buscar los alimentos.'
                )
              );

              return of([] as FoodItem[]);
            }),

            finalize(() => this.searching.set(false))
          );
        }),

        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(results => {
        this.searchResults.set(results);
      });
    this.editSearchTerms$
      .pipe(
        distinctUntilChanged(),
        switchMap(term => {
          const query = term.trim();

          if (query.length < 2) {
            this.editSearching.set(false);
            this.editSearchResults.set([]);
            return of([] as FoodItem[]);
          }

          this.editSearching.set(true);

          return timer(250).pipe(
            switchMap(() => this.diary.searchFoods(query)),
            catchError((error: unknown) => {
              this.localError.set(
                this.getErrorMessage(
                  error,
                  'No se pudieron buscar alimentos para editar.'
                )
              );
              return of([] as FoodItem[]);
            }),
            finalize(() => this.editSearching.set(false))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(results => this.editSearchResults.set(results));
  }
  retryInitialize(): void {
    this.localError.set(null);
    this.diary.error.set(null);
    this.sessionClosed.set(false);

    this.diary.initialize()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: (error: unknown) => {
          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo volver a cargar la jornada.'
            )
          );
        }
      });
  }
  openEditEntry(entry: DiaryEntry): void {
    const group = this.diary.groups().find(
      item => item.id === entry.meal_group_id
    );

    if (!group) {
      this.localError.set(
        'No se encontró el grupo al que pertenece el alimento.'
      );
      return;
    }

    if (!entry.food_id) {
      this.localError.set(
        'Esta entrada no tiene un alimento asociado que se pueda editar.'
      );
      return;
    }

    this.localError.set(null);
    this.editingEntry.set(entry);
    this.editSelectedFood.set(null);
    this.editSearchTerm.set(entry.name);
    this.editSearchResults.set([]);
    this.editGrams.set(Number(entry.quantity_g));

    this.diary.getFoodById(entry.food_id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: food => {
          if (this.editingEntry()?.id === entry.id) {
            this.editSelectedFood.set(food);
          }
        },
        error: (error: unknown) => {
          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo cargar el alimento para editar.'
            )
          );
        }
      });
  }

  onEditSearchChange(value: string): void {
    this.editSearchTerm.set(value);
    this.editSelectedFood.set(null);
    this.editSearchResults.set([]);
    this.editSearchTerms$.next(value);
  }

  selectEditFood(food: FoodItem): void {
    this.editSelectedFood.set(food);
    this.editSearchTerm.set(food.name);
    this.editSearchResults.set([]);
  }

  cancelEditEntry(): void {
    if (this.editSaving()) {
      return;
    }

    this.editingEntry.set(null);
    this.editSelectedFood.set(null);
    this.editSearchResults.set([]);
    this.editSearchTerm.set('');
  }
  saveEntryEdit(): void {
    if (this.editSaving()) {
      return;
    }

    const entry = this.editingEntry();
    const food = this.editSelectedFood();
    const grams = this.editGrams();

    if (!entry || !food) {
      this.localError.set('Seleccioná un alimento de los resultados.');
      return;
    }

    if (grams === null || !Number.isFinite(grams) || grams <= 0 || grams > 10000) {
      this.localError.set(
        'Ingresá una cantidad válida entre 0,1 y 10.000 gramos.'
      );
      return;
    }

    this.editSaving.set(true);
    this.localError.set(null);

    this.diary.updateEntry(entry.id, food, grams)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.editSaving.set(false))
      )
      .subscribe({
        next: () => {
          this.editingEntry.set(null);
          this.editSelectedFood.set(null);
          this.editSearchResults.set([]);
          this.editSearchTerm.set('');
        },
        error: (error: unknown) => {
          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo guardar la edición del alimento.'
            )
          );
        }
      });
  }


  removeEntry(entry: DiaryEntry): void {
    const group = this.diary.groups().find(
      item => item.id === entry.meal_group_id
    );

    if (!group) {
      this.localError.set(
        'No se encontró el grupo al que pertenece el alimento.'
      );
      return;
    }

    this.localError.set(null);
    this.deleteEntryModal.set(entry);
  }

  cancelDeleteEntry(): void {
    this.deleteEntryModal.set(null);
  }

  confirmDeleteEntry(): void {
    const entry = this.deleteEntryModal();

    if (!entry) {
      return;
    }

    this.localError.set(null);

    this.diary.deleteEntry(entry.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deleteEntryModal.set(null);
        },
        error: (error: unknown) => {
          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo eliminar el alimento.'
            )
          );
        }
      });
  }


  finishDay(): void {
    this.localError.set(null);
    this.diary.error.set(null);
    this.trainingNote.set('');
    this.showFinishDayModal.set(true);
  }

  cancelFinishDay(): void {
    if (this.closingDay()) return;
    this.showFinishDayModal.set(false);
  }

  confirmFinishDay(): void {
    if (this.closingDay() || !this.diary.session()) return;

    this.localError.set(null);
    this.closingDay.set(true);

    this.diary.closeSession(this.trainingNote().trim(), this.selectedDate()).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.closingDay.set(false))
    ).subscribe({
      next: () => {
        this.showFinishDayModal.set(false);
        this.trainingNote.set('');
        this.selectedDate.set(this.getTodayDate());
        this.sessionClosed.set(true);
      },
      error: (error: unknown) => {
        this.localError.set(
          this.getErrorMessage(error, 'No se pudo cerrar la jornada.')
        );
      }
    });
  }




  // =========================================================
  // Búsqueda y selección de alimentos
  // =========================================================

  onSearchChange(value: string): void {
    this.searchTerm.set(value);
    this.selectedFood.set(null);
    this.searchResults.set([]);
    this.localError.set(null);

    if (value.trim().length < 2) {
      this.searching.set(false);
    }

    this.searchTerms$.next(value);
  }

  selectFood(food: FoodItem): void {
    this.selectedFood.set(food);
    this.searchTerm.set(food.name);
    this.searchResults.set([]);
    this.searching.set(false);
    this.grams.set(100);
    this.localError.set(null);
  }

  // =========================================================
  // Registrar alimentos
  // =========================================================

  addFood(): void {
    const food = this.selectedFood();
    const grams = this.grams();

    if (!food) {
      this.localError.set(
        'Seleccioná un alimento de los resultados.'
      );
      return;
    }
    if (
      grams === null ||
      !Number.isFinite(grams) ||
      grams <= 0 ||
      grams > 10000
    ) {
      this.localError.set(
        'Ingresá una cantidad válida entre 0 y 10.000 gramos.'
      );
      return;
    }

    if (!this.diary.activeGroup()) {
      this.localError.set(
        'Primero creá un grupo de comida.'
      );
      return;
    }

    this.localError.set(null);
    this.diary.addFood(food, grams)
      .pipe(
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.selectedFood.set(null);
          this.searchTerm.set('');
          this.searchResults.set([]);
          this.searching.set(false);
          this.grams.set(100);
        },

        error: (error: unknown) => {
          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo registrar el alimento.'
            )
          );
        }
      });
  }
  // =========================================================
  // Crear y finalizar grupos
  // =========================================================

  createGroup(): void {
    const label = this.groupLabel().trim();

    if (!label || label.length > 80) {
      this.localError.set(
        'El nombre del grupo debe tener entre 1 y 80 caracteres.'
      );
      return;
    }

    this.localError.set(null);

    this.diary.createGroup(
      this.groupType(),
      label
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.groupLabel.set(this.getDefaultGroupLabel(this.groupType()));
        },

        error: (error: unknown) => {
          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo crear el grupo.'
            )
          );
        }
      });
  }

  private getDefaultGroupLabel(type: MealType): string {
    const labels: Record<MealType, string> = {
      breakfast: 'Desayuno',
      lunch: 'Almuerzo',
      snack: 'Merienda / colación',
      dinner: 'Cena',
      other: 'Otra comida'
    };

    return labels[type];
  }

  onGroupTypeChange(type: MealType): void {
    const labels: Record<MealType, string> = {
      breakfast: 'Desayuno',
      lunch: 'Almuerzo',
      snack: 'Merienda / colación',
      dinner: 'Cena',
      other: 'Otra comida'
    };

    this.groupType.set(type);
    this.groupLabel.set(labels[type]);
  }

  finishGroup(): void {
    this.localError.set(null);

    this.diary.closeActiveGroup()
      .pipe(
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        error: (error: unknown) => {
          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo finalizar el grupo.'
            )
          );
        }
      });
  }



  // =========================================================
  // Cálculos por grupo
  // =========================================================

  entriesForGroup(groupId: string) {
    return this.diary.entries().filter(
      entry => entry.meal_group_id === groupId
    );
  }

  totalsForGroup(groupId: string) {
    return this.entriesForGroup(groupId).reduce(
      (total, entry) => ({
        kcal: total.kcal + Number(entry.kcal || 0),
        protein: total.protein + Number(entry.protein_g || 0),
        carbs: total.carbs + Number(entry.carbs_g || 0),
        fat: total.fat + Number(entry.fat_g || 0),
        fiber: total.fiber + Number(entry.fiber_g || 0)
      }),
      {
        kcal: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        fiber: 0
      }
    );
  }

  formatNumber(value: number): string {
    return value.toLocaleString('es-AR', {
      maximumFractionDigits: 1
    });
  }

  // =========================================================
  // Editar grupos
  // =========================================================

  openEditGroup(group: MealGroup): void {
    if (this.groupActionBusy()) {
      return;
    }

    this.editingGroup.set(group);
    this.editGroupLabel.set(group.label);
    this.editGroupType.set(group.meal_type);
    this.localError.set(null);
  }

  cancelEditGroup(): void {
    if (!this.groupActionBusy()) {
      this.editingGroup.set(null);
    }
  }

  saveGroupEdit(): void {
    if (this.groupActionBusy()) {
      return;
    }

    const group = this.editingGroup();
    const label = this.editGroupLabel().trim();

    if (!group || !label || label.length > 80) {
      this.localError.set(
        'El nombre debe tener entre 1 y 80 caracteres.'
      );
      return;
    }

    this.groupActionBusy.set(true);
    this.localError.set(null);

    this.diary.updateGroup(
      group.id,
      this.editGroupType(),
      label
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.groupActionBusy.set(false))
      )
      .subscribe({
        next: () => {
          this.editingGroup.set(null);
        },

        error: (error: unknown) => {
          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo editar el grupo.'
            )
          );
        }
      });
  }

  // =========================================================
  // Eliminar grupos
  // =========================================================

  requestDeleteGroup(group: MealGroup): void {
    if (this.groupActionBusy()) {
      return;
    }

    this.deletingGroup.set(group);
    this.localError.set(null);
  }

  cancelDeleteGroup(): void {
    if (!this.groupActionBusy()) {
      this.deletingGroup.set(null);
    }
  }

  confirmDeleteGroup(): void {
    if (this.groupActionBusy()) {
      return;
    }

    const group = this.deletingGroup();

    if (!group) {
      return;
    }

    this.groupActionBusy.set(true);
    this.localError.set(null);

    this.diary.deleteGroup(group.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.groupActionBusy.set(false))
      )
      .subscribe({
        next: () => {
          this.deletingGroup.set(null);
        },

        error: (error: unknown) => {
          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo eliminar el grupo.'
            )
          );
        }
      });
  }

  // =========================================================
  // Manejo de errores
  // =========================================================

  private getErrorMessage(
    error: unknown,
    fallback: string
  ): string {
    if (error instanceof Error && error.message) {
      return error.message;
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'message' in error &&
      typeof error.message === 'string' &&
      error.message.length > 0
    ) {
      return error.message;
    }

    return fallback;
  }

  openRecipeModal(foodId: string | null = null): void {
    if (this.checkingRecipeAccess()) return;
    if (!this.ensureSubscriptionLoaded(
      () => this.openRecipeModal(foodId)
    )) {
      return;
    }

    if (foodId) {
      if (!this.subscription.hasPremiumAccess()) {
        this.subscription.openPremiumModal('additional_recipes');
        return;
      }

      this.editingRecipeId.set(foodId);
      this.showRecipeModal.set(true);
      return;
    }

    this.checkingRecipeAccess.set(true);
    this.localError.set(null);

    this.diary.getRecipeCreationAccess()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.checkingRecipeAccess.set(false))
      )
      .subscribe({
        next: (access) => {
          if (!access.canCreate) {
            this.subscription.openPremiumModal('additional_recipes');
            return;
          }

          this.editingRecipeId.set(null);
          this.showRecipeModal.set(true);
        },
        error: (error: unknown) => {
          console.error('Error consultando el acceso a recetas:', error);

          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo comprobar el acceso a recetas.'
            )
          );
        }
      });
  }
  closeMyCustomFoodsModal(): void {
    this.showMyCustomFoodsModal.set(false);
  }

  // =========================================================
  // EDITAR ETIQUETAS PERSONALIZADAS
  // =========================================================

  beginEditCustomFood(food: FoodItem): void {
    if (this.customFoodActionBusy()) return;

    if (!this.subscription.hasPremiumAccess()) {
      this.subscription.openPremiumModal('custom_foods');
      return;
    }

    this.localError.set(null);
    this.deletingCustomFood.set(null);
    this.editingCustomFood.set(food);

    this.editCustomFoodName.set(food.name);
    this.editCustomFoodKcal.set(food.kcal_100);
    this.editCustomFoodProtein.set(food.protein_100);
    this.editCustomFoodCarbs.set(food.carbs_100);
    this.editCustomFoodFat.set(food.fat_100);
    this.editCustomFoodFiber.set(food.fiber_100);
  }

  cancelEditCustomFood(): void {
    if (this.customFoodActionBusy()) return;

    this.editingCustomFood.set(null);
    this.localError.set(null);
  }

  saveCustomFoodChanges(): void {
    const food = this.editingCustomFood();

    if (!food || this.customFoodActionBusy()) return;

    if (!this.subscription.hasPremiumAccess()) {
      this.subscription.openPremiumModal('custom_foods');
      return;
    }

    const name = this.editCustomFoodName().trim();

    const values = [
      this.editCustomFoodKcal(),
      this.editCustomFoodProtein(),
      this.editCustomFoodCarbs(),
      this.editCustomFoodFat(),
      this.editCustomFoodFiber()
    ];

    if (!name) {
      this.localError.set('Ingresá el nombre de la etiqueta.');
      return;
    }

    if (
      values.some(
        value =>
          value === null ||
          !Number.isFinite(value) ||
          value < 0
      )
    ) {
      this.localError.set(
        'Completá todos los valores nutricionales con números iguales o mayores a cero.'
      );
      return;
    }

    const payload: CustomFoodPayload = {
      name,
      kcal_100: this.editCustomFoodKcal()!,
      protein_100: this.editCustomFoodProtein()!,
      carbs_100: this.editCustomFoodCarbs()!,
      fat_100: this.editCustomFoodFat()!,
      fiber_100: this.editCustomFoodFiber()!
    };

    this.customFoodActionBusy.set(true);
    this.localError.set(null);

    this.diary.updateCustomFood(food.id, payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.customFoodActionBusy.set(false))
      )
      .subscribe({
        next: updatedFood => {
          this.diary.myCustomFoods.update(foods =>
            foods.map(item =>
              item.id === food.id
                ? {
                  ...item,
                  ...updatedFood,
                  id: food.id,
                  brand: food.brand,
                  category: food.category,
                  user_id: food.user_id,
                  is_custom: true,
                  is_custom_food: true
                }
                : item
            )
          );
          this.diary.customFoodsCacheUpdatedAt = Date.now();
          // Si el alimento también estaba seleccionado, actualizarlo.
          if (this.selectedFood()?.id === food.id) {
            this.selectedFood.update(current =>
              current
                ? {
                  ...current,
                  ...updatedFood,
                  id: food.id,
                  is_custom: true,
                  is_custom_food: true
                }
                : null
            );
          }

          this.editingCustomFood.set(null);
          this.localError.set(null);
        },
        error: (error: unknown) => {
          console.error('Error actualizando etiqueta personalizada:', error);

          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo actualizar la etiqueta personalizada.'
            )
          );
        }
      });
  }


  // =========================================================
  // ELIMINAR ETIQUETAS PERSONALIZADAS
  // =========================================================

  requestDeleteCustomFood(food: FoodItem): void {
    if (this.customFoodActionBusy()) return;

    if (!this.subscription.hasPremiumAccess()) {
      this.subscription.openPremiumModal('custom_foods');
      return;
    }

    this.localError.set(null);
    this.editingCustomFood.set(null);
    this.deletingCustomFood.set(food);
  }

  cancelDeleteCustomFood(): void {
    if (this.customFoodActionBusy()) return;

    this.deletingCustomFood.set(null);
    this.localError.set(null);
  }

  confirmDeleteCustomFood(): void {
    const food = this.deletingCustomFood();

    if (!food || this.customFoodActionBusy()) return;

    if (!this.subscription.hasPremiumAccess()) {
      this.subscription.openPremiumModal('custom_foods');
      return;
    }

    this.customFoodActionBusy.set(true);
    this.localError.set(null);

    this.diary.deleteCustomFood(food.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.customFoodActionBusy.set(false))
      )
      .subscribe({
        next: () => {
          this.diary.myCustomFoods.update(foods =>
            foods.filter(item => item.id !== food.id)
          );

          // Evitar conservar una selección de un alimento archivado.
          if (this.selectedFood()?.id === food.id) {
            this.selectedFood.set(null);
            this.grams.set(100);
          }

          this.searchResults.update(foods =>
            foods.filter(item => item.id !== food.id)
          );
          this.diary.customFoodsCacheUpdatedAt = Date.now();
          this.deletingCustomFood.set(null);
          this.editingCustomFood.set(null);
          this.localError.set(null);
        },
        error: (error: unknown) => {
          console.error('Error eliminando etiqueta personalizada:', error);

          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo eliminar la etiqueta personalizada.'
            )
          );
        }
      });
  }

  // Modificá onRecipeCreated (sirve para ambos, crear y editar)
  onRecipeCreated(food: FoodItem): void {
    this.showRecipeModal.set(false);
    this.editingRecipeId.set(null);
    this.selectFood(food);
  }

  // =========================================================
  // Eliminar Recetas Personalizadas
  // =========================================================

  requestDeleteCustomRecipe(food: FoodItem): void {
    if (this.recipeActionBusy()) return;

    // Verificamos si es Premium antes de mostrar la confirmación
    if (!this.subscription.hasPremiumAccess()) {
      this.subscription.openPremiumModal('additional_recipes');
      return;
    }

    this.localError.set(null);
    this.deletingCustomRecipe.set(food);
  }

  cancelDeleteCustomRecipe(): void {
    if (!this.recipeActionBusy()) {
      this.deletingCustomRecipe.set(null);
    }
  }

  confirmDeleteCustomRecipe(): void {
    const food = this.deletingCustomRecipe();

    if (!food || this.recipeActionBusy()) {
      return;
    }

    this.recipeActionBusy.set(true);
    this.localError.set(null);

    this.diary.deleteCustomRecipe(food.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.recipeActionBusy.set(false))
      )
      .subscribe({
        next: () => {
          // Limpiamos el modal y la selección actual de la pantalla
          this.deletingCustomRecipe.set(null);
          this.selectedFood.set(null);
          this.searchTerm.set('');
          this.searchResults.set([]);
        },
        error: (error: unknown) => {
          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo eliminar la receta personalizada.'
            )
          );
        }
      });
  }
  // Funciones para manejar el modal de editar mis recetas
  openMyRecipes(): void {
    this.localError.set(null);
    this.loadingMyRecipes.set(true);
    this.showMyRecipesModal.set(true);

    this.diary.getMyRecipes()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingMyRecipes.set(false))
      )
      .subscribe({
        next: (recipes) => {
          this.myRecipes.set(recipes);
        },
        error: (error: unknown) => {
          this.localError.set(
            this.getErrorMessage(error, 'No se pudieron cargar tus recetas.')
          );
          this.showMyRecipesModal.set(false);
        }
      });
  }

  selectMyRecipe(recipe: FoodItem): void {
    this.showMyRecipesModal.set(false);
    this.selectFood(recipe); // Reutilizamos tu función existente
  }
  private getTodayDate(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }


  openMyCustomFoods(): void {
    if (this.loadingMyCustomFoods()) return;

    // Si el estado local no indica Premium, volver a verificar
    // contra el backend antes de abrir el modal.
    if (!this.subscription.hasPremiumAccess()) {

      // No iniciar consultas duplicadas.
      if (this.subscription.subscriptionLoading()) {
        this.localError.set(
          'Estamos verificando tu suscripción. Volvé a intentarlo en unos segundos.'
        );
        return;
      }

      this.subscription.refreshSubscription()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (state) => {

            // El backend confirma que no tiene Premium.
            if (!state.hasPremiumAccess) {
              this.subscription.openPremiumModal('custom_foods');
              return;
            }

            // El backend confirma que sí tiene Premium.
            // Continuamos con la apertura normal.
            this.openMyCustomFoods();
          },

          error: (error: unknown) => {
            console.error(
              'Error verificando acceso Premium:',
              error
            );

            // Ante un error de verificación no mostrar
            // un falso mensaje de que necesita Premium.
            this.localError.set(
              this.getErrorMessage(
                error,
                'No se pudo verificar tu suscripción. Intentá nuevamente.'
              )
            );
          }
        });

      return;
    }

    // Ya tiene Premium.
    this.showMyCustomFoodsModal.set(true);
    this.localError.set(null);

    // Si ya hay una petición en curso, no duplicarla.
    if (this.loadingMyCustomFoods()) return;

    // Comprobar si la caché sigue vigente.
    const cacheIsValid =
      this.diary.customFoodsCacheUpdatedAt > 0 &&
      Date.now() - this.diary.customFoodsCacheUpdatedAt <
      this.diary.customFoodsCacheTtlMs;

    if (cacheIsValid) return;

    // Obtener etiquetas.
    this.loadingMyCustomFoods.set(true);

    this.diary.getMyCustomFoods()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loadingMyCustomFoods.set(false);
        })
      )
      .subscribe({
        next: (foods) => {
          this.diary.myCustomFoods.set(foods);
          this.diary.customFoodsCacheUpdatedAt = Date.now();
        },

        error: (error: unknown) => {
          console.error(
            'Error obteniendo alimentos personalizados:',
            error
          );

          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudieron cargar tus etiquetas.'
            )
          );
        }
      });
  }
  // Evita falsos bloqueos de la interfaz mientras se espera la respuesta del backend sobre el estado de suscripción.
  private ensureSubscriptionLoaded(onReady: () => void): boolean {
    // Ya tenemos una respuesta del backend.
    if (this.subscription.subscriptionState() !== null) {
      return true;
    }

    // Ya hay una consulta en curso. No asumir que es una cuenta Free.
    if (this.subscription.subscriptionLoading()) {
      this.localError.set(
        'Estamos verificando tu suscripción. Volvé a intentarlo en unos segundos.'
      );
      return false;
    }

    // No hay estado cargado ni consulta en curso: intentar nuevamente.
    this.subscription.refreshSubscription()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => onReady(),
        error: (error: unknown) => {
          console.error('Error verificando la suscripción:', error);

          this.localError.set(
            this.getErrorMessage(
              error,
              'No se pudo verificar tu suscripción. Intentá nuevamente.'
            )
          );
        }
      });

    return false;
  }

  // Consulta a Gemini
  askAI(): void {
    const progress = this.macroProgress();
    if (!progress || this.isAILoading()) return;

    // Calculamos qué le falta (si se pasó de largo, queda en 0)
    const missing = {
      missingKcal: Math.max(0, progress.kcal.max - progress.kcal.current),
      missingProtein: Math.max(0, progress.protein.max - progress.protein.current),
      missingCarbs: Math.max(0, progress.carbs.max - progress.carbs.current),
      missingFat: Math.max(0, progress.fat.max - progress.fat.current),
    };

    this.isAILoading.set(true);
    this.aiError.set(null);
    this.aiRecommendation.set(null);

    // Acá llamamos al historial, y luego a la IA
    this.diary.getFoodHistory().pipe(
      switchMap(history => {
        const topFoods = history
          .sort((a, b) => b.timesEaten - a.timesEaten)
          .slice(0, 10);

        const payload = { ...missing, favoriteFoods: topFoods };
        return this.diary.getAIRecommendation(payload);
      }),
      catchError(() => this.diary.getAIRecommendation(missing)),
      finalize(() => this.isAILoading.set(false))
    ).subscribe({
      next: (recommendation) => this.aiRecommendation.set(recommendation),
      error: () => this.aiError.set('La inteligencia artificial está descansando. Intentá de nuevo en un ratito.')
    });
  }

}
