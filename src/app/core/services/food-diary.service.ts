import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Observable, from, of, throwError } from 'rxjs';
import { catchError, finalize, map, switchMap, tap } from 'rxjs/operators';
import { SupabaseService } from './supabase.service';
import { environment } from '../../../environments/environment';
import { CreateRecipePayload } from '../models/recipe.model';
import {
    RecipeCreationAccess,
    CustomFoodPayload,
    MealType,
    FoodItem,
    DiarySession,
    MealGroup,
    DiaryEntry,
    FoodHistoryItem
} from '../models/food-diary.model';
import { AuthService } from './auth.service';

export interface DailySupplementsPayload {
    protein: boolean | null;
    creatine: boolean | null;
}

@Injectable({ providedIn: 'root' })
export class FoodDiaryService {
    private readonly supabase = inject(SupabaseService);
    private readonly authService = inject(AuthService);
    private cachedUserId: string | null = null;
    readonly session = signal<DiarySession | null>(null);
    readonly groups = signal<MealGroup[]>([]);
    readonly entries = signal<DiaryEntry[]>([]);
    readonly loading = signal(false);
    readonly error = signal<string | null>(null);
    private readonly openDiaryStorageKey = 'gramio_open_diary_user';

    // Caché en memoria de etiquetas personalizadas y recetas.
    customFoodsCacheUpdatedAt = 0;
    customFoodsCacheTtlMs = 300_000; // 5 minutos
    myCustomFoods = signal<FoodItem[]>([]);

    private myRecipesCacheUpdatedAt = 0;
    private readonly myRecipesCache = signal<FoodItem[]>([]);

    constructor() {
        effect(() => {
            const currentUserId = this.authService.userProfile()?.id ?? null;

            if (currentUserId !== this.cachedUserId) {
                this.cachedUserId = currentUserId;
                this.session.set(null);
                this.groups.set([]);
                this.entries.set([]);
                this.myCustomFoods.set([]);
                this.customFoodsCacheUpdatedAt = 0;
                this.myRecipesCache.set([]);
                this.myRecipesCacheUpdatedAt = 0;

                if (!currentUserId && typeof localStorage !== 'undefined') {
                    localStorage.removeItem(this.openDiaryStorageKey);
                }
            }
        });
    }

    readonly activeGroup = computed(
        () => this.groups().find(group => group.status === 'open') ?? null
    );

    readonly dailyTotals = computed(() =>
        this.entries().reduce(
            (total, entry) => ({
                kcal: total.kcal + Number(entry.kcal || 0),
                protein: total.protein + Number(entry.protein_g || 0),
                carbs: total.carbs + Number(entry.carbs_g || 0),
                fat: total.fat + Number(entry.fat_g || 0),
                fiber: total.fiber + Number(entry.fiber_g || 0)
            }),
            { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
        )
    );

    // Obtener el userId desde la sesión activa o el token local sin hacer request extra a Auth.
    private resolveUserId(): Observable<string> {
        const activeUserId = this.session()?.user_id;
        if (activeUserId) {
            return of(activeUserId);
        }

        return from(this.supabase.client.auth.getSession()).pipe(
            map(({ data, error }) => {
                const userId = data.session?.user?.id;
                if (error || !userId) {
                    throw new Error('No se pudo verificar tu sesión.');
                }
                return userId;
            })
        );
    }

    searchFoods(term: string): Observable<FoodItem[]> {
        const query = term.trim();

        if (query.length < 2) {
            return from([[] as FoodItem[]]);
        }

        const currentUserId =
            this.authService.userProfile()?.id ??
            this.session()?.user_id ??
            null;

        return from(
            this.supabase.client.rpc('search_foods', {
                p_term: query
            })
        ).pipe(
            map(({ data, error }) => {
                if (error) {
                    throw new Error(`No se pudieron buscar alimentos: ${error.message}`);
                }

                const items = (data ?? []).map((item: FoodItem) => {
                    const isOwnedByUser = Boolean(
                        currentUserId && item.user_id === currentUserId
                    );
                    const isRecipe = item.category === 'recipe' && isOwnedByUser;
                    const isCustomFood =
                        !isRecipe && (isOwnedByUser || Boolean(item.is_custom_food));

                    return {
                        ...item,
                        is_recipe: isRecipe,
                        is_custom_food: isCustomFood,
                        is_custom: isRecipe || isCustomFood
                    };
                }) as FoodItem[];

                return items.slice(0, 10);
            })
        );
    }

    getFoodById(foodId: string): Observable<FoodItem> {
        const currentUserId =
            this.authService.userProfile()?.id ??
            this.session()?.user_id ??
            null;

        return from(
            this.supabase.client
                .from('foods')
                .select(
                    'id,name,brand,category,kcal_100,protein_100,carbs_100,fat_100,fiber_100,user_id'
                )
                .eq('id', foodId)
                .maybeSingle()
        ).pipe(
            map(({ data, error }) => {
                if (error) {
                    throw new Error(`No se pudo recuperar el alimento: ${error.message}`);
                }

                if (!data) {
                    throw new Error('No se encontró el alimento original.');
                }

                const rawItem = data as FoodItem;
                const isOwnedByUser = Boolean(
                    currentUserId && rawItem.user_id === currentUserId
                );
                const isRecipe = rawItem.category === 'recipe' && isOwnedByUser;
                const isCustomFood =
                    !isRecipe && (isOwnedByUser || Boolean(rawItem.is_custom_food));

                return {
                    ...rawItem,
                    is_recipe: isRecipe,
                    is_custom_food: isCustomFood,
                    is_custom: isRecipe || isCustomFood
                } as FoodItem;
            })
        );
    }

    // Inicializar o recuperar la jornada actual a través del backend en Express.
    initialize(): Observable<void> {
        this.loading.set(true);
        this.error.set(null);

        return this.nutritionApiRequest<DiarySession>('/start-session', 'POST').pipe(
            tap(session => {
                this.session.set(session);
                if (typeof localStorage !== 'undefined' && session.status === 'open') {
                    localStorage.setItem(this.openDiaryStorageKey, session.user_id);
                }
            }), switchMap(() => this.reloadSessionData()),
            catchError(error => this.handleError(error)),
            finalize(() => this.loading.set(false))
        );
    }

    // Crear un grupo nuevo y finalizar el anterior si estaba abierto.
    createGroup(mealType: MealType, label: string): Observable<void> {
        const session = this.session();

        if (!session) {
            return throwError(
                () => new Error('No hay una jornada activa. Actualizá el registro para iniciar una.')
            );
        }

        if (session.status !== 'open') {
            return throwError(
                () => new Error('La jornada ya está cerrada. Actualizá el registro para iniciar una nueva.')
            );
        }

        this.loading.set(true);
        this.error.set(null);

        const currentGroup = this.activeGroup();
        const nextOrder =
            Math.max(0, ...this.groups().map(group => group.group_order)) + 1;

        const closePrevious$ = currentGroup
            ? from(
                this.supabase.client
                    .from('meal_groups')
                    .update({
                        status: 'closed',
                        closed_at: new Date().toISOString()
                    })
                    .eq('id', currentGroup.id)
                    .eq('session_id', session.id)
            ).pipe(
                map(({ error }) => {
                    if (error) {
                        throw error;
                    }
                })
            )
            : from([undefined]);

        return closePrevious$.pipe(
            switchMap(() =>
                from(
                    this.supabase.client
                        .from('meal_groups')
                        .insert({
                            session_id: session.id,
                            user_id: session.user_id,
                            meal_type: mealType,
                            label: label.trim() || this.defaultLabel(mealType),
                            group_order: nextOrder,
                            status: 'open'
                        })
                        .select('*')
                        .single()
                )
            ),
            map(({ data, error }) => {
                if (error) {
                    throw error;
                }

                return data as MealGroup;
            }),
            tap(newGroup => {
                this.groups.update(groups => [
                    ...groups.map(group =>
                        group.status === 'open'
                            ? { ...group, status: 'closed' as const }
                            : group
                    ),
                    newGroup
                ]);
            }),
            map(() => undefined),
            catchError(error => this.handleError(error)),
            finalize(() => this.loading.set(false))
        );
    }

    // Registrar un alimento en el grupo activo.
    addFood(food: FoodItem, grams: number): Observable<void> {
        const session = this.session();
        const group = this.activeGroup();

        if (!session || !group) {
            return throwError(
                () => new Error('Primero creá un grupo de comida.')
            );
        }

        if (!Number.isFinite(grams) || grams <= 0 || grams > 10000) {
            return throwError(
                () => new Error('Ingresá una cantidad válida de gramos.')
            );
        }

        this.loading.set(true);
        this.error.set(null);

        const factor = grams / 100;
        const round = (value: number) =>
            Math.round((value || 0) * factor * 10) / 10;

        return from(
            this.supabase.client.from('daily_logs').insert({
                user_id: session.user_id,
                session_id: session.id,
                meal_group_id: group.id,
                log_date: this.localDate(),
                entry_type: 'food',
                food_id: food.id,
                name: food.name,
                quantity_g: grams,
                kcal: round(food.kcal_100),
                protein_g: round(food.protein_100),
                carbs_g: round(food.carbs_100),
                fat_g: round(food.fat_100),
                fiber_g: round(food.fiber_100)
            })
        ).pipe(
            map(({ error }) => {
                if (error) {
                    throw error;
                }
            }),
            switchMap(() => this.reloadEntries(session.id)),
            catchError(error => this.handleError(error)),
            finalize(() => this.loading.set(false))
        );
    }

    // Editar un alimento existente y recalcular sus nutrientes.
    updateEntry(
        entryId: string,
        food: FoodItem,
        grams: number
    ): Observable<void> {
        const session = this.session();

        if (!session || session.status !== 'open') {
            return throwError(
                () => new Error('La jornada ya está cerrada.')
            );
        }

        const entry = this.entries().find(item => item.id === entryId);

        if (!entry) {
            return throwError(
                () => new Error('No se encontró la entrada del alimento.')
            );
        }

        const group = this.groups().find(
            item => item.id === entry.meal_group_id
        );

        if (!group) {
            return throwError(
                () => new Error('No se encontró el grupo del alimento.')
            );
        }

        if (!Number.isFinite(grams) || grams <= 0 || grams > 10000) {
            return throwError(
                () => new Error(
                    'Ingresá una cantidad entre 0,1 y 10.000 gramos.'
                )
            );
        }

        this.loading.set(true);
        this.error.set(null);

        const factor = grams / 100;
        const round = (value: number) =>
            Math.round((value || 0) * factor * 10) / 10;

        return from(
            this.supabase.client
                .from('daily_logs')
                .update({
                    food_id: food.id,
                    name: food.name,
                    quantity_g: grams,
                    kcal: round(food.kcal_100),
                    protein_g: round(food.protein_100),
                    carbs_g: round(food.carbs_100),
                    fat_g: round(food.fat_100),
                    fiber_g: round(food.fiber_100)
                })
                .eq('id', entryId)
                .eq('session_id', session.id)
                .eq('user_id', session.user_id)
                .select('id')
                .single()
        ).pipe(
            map(({ data, error }) => {
                if (error) {
                    throw new Error(
                        `No se pudo actualizar el alimento: ${error.message}`
                    );
                }

                if (!data) {
                    throw new Error(
                        'No se encontró la entrada que querías editar.'
                    );
                }
            }),
            switchMap(() => this.reloadEntries(session.id)),
            catchError(error => this.handleError(error)),
            finalize(() => this.loading.set(false))
        );
    }

    // Eliminar un alimento mientras la jornada completa siga abierta.
    deleteEntry(entryId: string): Observable<void> {
        const session = this.session();

        if (!session || session.status !== 'open') {
            return throwError(
                () => new Error('La jornada ya está cerrada.')
            );
        }

        const entry = this.entries().find(item => item.id === entryId);

        if (!entry) {
            return throwError(
                () => new Error('No se encontró el alimento.')
            );
        }

        const group = this.groups().find(
            item => item.id === entry.meal_group_id
        );

        if (!group) {
            return throwError(
                () => new Error('No se encontró el grupo del alimento.')
            );
        }

        this.loading.set(true);
        this.error.set(null);

        return from(
            this.supabase.client
                .from('daily_logs')
                .delete()
                .eq('id', entryId)
                .eq('session_id', session.id)
                .eq('user_id', session.user_id)
                .select('id')
                .single()
        ).pipe(
            map(({ data, error }) => {
                if (error) {
                    throw new Error(
                        `No se pudo eliminar el alimento: ${error.message}`
                    );
                }

                if (!data) {
                    throw new Error(
                        'No se encontró la entrada que querías eliminar.'
                    );
                }
            }),
            switchMap(() => this.reloadEntries(session.id)),
            catchError(error => this.handleError(error)),
            finalize(() => this.loading.set(false))
        );
    }

    // Finalizar el grupo activo.
    closeActiveGroup(): Observable<void> {
        const group = this.activeGroup();
        const session = this.session();

        if (!group || !session) {
            return from([undefined]);
        }

        const closedAt = new Date().toISOString();

        return from(
            this.supabase.client
                .from('meal_groups')
                .update({
                    status: 'closed',
                    closed_at: closedAt
                })
                .eq('id', group.id)
                .eq('session_id', session.id)
        ).pipe(
            map(({ error }) => {
                if (error) {
                    throw error;
                }
            }),
            tap(() =>
                this.groups.update(groups =>
                    groups.map(item =>
                        item.id === group.id
                            ? {
                                ...item,
                                status: 'closed',
                                closed_at: closedAt
                            }
                            : item
                    )
                )
            ),
            catchError(error => this.handleError(error))
        );
    }

    // Cerrar la jornada completa mediante el backend en Express.
    closeSession(
        trainingNote: string,
        logDate: string,
        supplementsTaken?: DailySupplementsPayload
    ): Observable<void> {
        const session = this.session();

        if (!session) {
            return throwError(() => new Error('No hay una jornada activa para cerrar.'));
        }

        this.loading.set(true);
        this.error.set(null);

        return this.nutritionApiRequest<void>('/close-session', 'POST', {
            sessionId: session.id,
            logDate,
            trainingNote: trainingNote.trim() || null,
            tookProteinSupplement: supplementsTaken?.protein ?? null,
            tookCreatineSupplement: supplementsTaken?.creatine ?? null
        }).pipe(
            tap(() => {
                this.session.set(null);
                this.groups.set([]);
                this.entries.set([]);
                if (typeof localStorage !== 'undefined') {
                    localStorage.removeItem(this.openDiaryStorageKey);
                }
            }),
            map(() => undefined),
            catchError(error => this.handleError(error)),
            finalize(() => this.loading.set(false))
        );
    }

    createRecipe(payload: CreateRecipePayload): Observable<FoodItem> {
        return from(this.supabase.client.auth.getSession()).pipe(
            switchMap(({ data, error }) => {
                const token = data.session?.access_token;

                if (error || !token) {
                    return throwError(
                        () => new Error('Tu sesión expiró. Iniciá sesión nuevamente.')
                    );
                }

                return from(
                    fetch(`${environment.apiUrl}/api/nutrition/recipes`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${token}`
                        },
                        body: JSON.stringify(payload)
                    }).then(async response => {
                        const body = await response.json().catch(() => null);

                        if (!response.ok || !body?.success || !body?.data) {
                            throw new Error(
                                body?.message || 'No se pudo guardar la receta.'
                            );
                        }

                        const recipe = body.data;
                        this.myRecipesCacheUpdatedAt = 0;

                        return {
                            id: recipe.food_id,
                            name: recipe.name,
                            brand: null,
                            category: 'recipe',
                            kcal_100: Number(recipe.kcal_100),
                            protein_100: Number(recipe.protein_100),
                            carbs_100: Number(recipe.carbs_100),
                            fat_100: Number(recipe.fat_100),
                            fiber_100: Number(recipe.fiber_100),
                            is_custom: true
                        } as FoodItem;
                    })
                );
            })
        );
    }

    // Obtener los detalles de una receta para editar
    getCustomRecipe(foodId: string): Observable<any> {
        return from(this.supabase.client.auth.getSession()).pipe(
            switchMap(({ data, error }) => {
                const token = data.session?.access_token;
                if (error || !token) throw new Error('Tu sesión expiró. Iniciá sesión nuevamente.');

                return from(
                    fetch(`${environment.apiUrl}/api/nutrition/recipes/${foodId}`, {
                        headers: { Authorization: `Bearer ${token}` }
                    }).then(async response => {
                        const body = await response.json().catch(() => null);
                        if (!response.ok || !body?.success) {
                            throw new Error(body?.message || 'No se pudo cargar la receta.');
                        }
                        return body.data;
                    })
                );
            })
        );
    }

    // Actualizar una receta existente
    updateCustomRecipe(foodId: string, payload: CreateRecipePayload): Observable<FoodItem> {
        return from(this.supabase.client.auth.getSession()).pipe(
            switchMap(({ data, error }) => {
                const token = data.session?.access_token;
                if (error || !token) throw new Error('Tu sesión expiró.');

                return from(
                    fetch(`${environment.apiUrl}/api/nutrition/recipes/${foodId}`, {
                        method: 'PUT',
                        headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${token}`
                        },
                        body: JSON.stringify(payload)
                    }).then(async response => {
                        const body = await response.json().catch(() => null);
                        if (!response.ok || !body?.success || !body?.data) {
                            throw new Error(body?.message || 'No se pudo actualizar la receta.');
                        }

                        const recipe = body.data;
                        this.myRecipesCacheUpdatedAt = 0;

                        return {
                            id: recipe.food_id,
                            name: recipe.name,
                            brand: null,
                            category: 'recipe',
                            kcal_100: Number(recipe.kcal_100),
                            protein_100: Number(recipe.protein_100),
                            carbs_100: Number(recipe.carbs_100),
                            fat_100: Number(recipe.fat_100),
                            fiber_100: Number(recipe.fiber_100),
                            is_custom: true
                        } as FoodItem;
                    })
                );
            })
        );
    }

    // Actualizar el nombre o tipo de un grupo directamente.
    updateGroup(
        groupId: string,
        mealType: MealType,
        label: string
    ): Observable<void> {
        const session = this.session();

        if (!session || session.status !== 'open') {
            return throwError(
                () => new Error('La jornada ya está cerrada.')
            );
        }

        if (!this.groups().some(group => group.id === groupId)) {
            return throwError(
                () => new Error('No se encontró el subgrupo.')
            );
        }

        const cleanLabel = label.trim();

        if (!cleanLabel) {
            return throwError(
                () => new Error('El nombre del subgrupo es obligatorio.')
            );
        }

        this.loading.set(true);
        this.error.set(null);

        return from(
            this.supabase.client
                .from('meal_groups')
                .update({
                    meal_type: mealType,
                    label: cleanLabel
                })
                .eq('id', groupId)
                .eq('session_id', session.id)
                .eq('user_id', session.user_id)
        ).pipe(
            map(({ error }) => {
                if (error) {
                    throw error;
                }
            }),
            switchMap(() => this.reloadSessionData()),
            catchError(error => this.handleError(error)),
            finalize(() => this.loading.set(false))
        );
    }

    // Eliminar un grupo y sus alimentos asociados mientras la jornada siga abierta.
    deleteGroup(groupId: string): Observable<void> {
        const session = this.session();

        if (!session || session.status !== 'open') {
            return throwError(
                () => new Error('La jornada ya está cerrada.')
            );
        }

        const group = this.groups().find(item => item.id === groupId);

        if (!group) {
            return throwError(
                () => new Error('No se encontró el subgrupo.')
            );
        }

        this.loading.set(true);
        this.error.set(null);

        // 1. Borramos primero las entradas de daily_logs asociadas al grupo
        return from(
            this.supabase.client
                .from('daily_logs')
                .delete()
                .eq('meal_group_id', groupId)
                .eq('session_id', session.id)
                .eq('user_id', session.user_id)
        ).pipe(
            map(({ error }) => {
                if (error) {
                    throw new Error(`No se pudieron eliminar los alimentos del grupo: ${error.message}`);
                }
            }),
            // 2. Borramos el grupo en sí
            switchMap(() =>
                from(
                    this.supabase.client
                        .from('meal_groups')
                        .delete()
                        .eq('id', groupId)
                        .eq('session_id', session.id)
                        .eq('user_id', session.user_id)
                )
            ),
            map(({ error }) => {
                if (error) {
                    throw new Error(`No se pudo eliminar el grupo: ${error.message}`);
                }
            }),
            switchMap(() => this.reloadSessionData()),
            catchError(error => this.handleError(error)),
            finalize(() => this.loading.set(false))
        );
    }

    // Recargar grupos y entradas de la jornada.
    private reloadSessionData(): Observable<void> {
        const session = this.session();

        if (!session) {
            return from([undefined]);
        }

        return from(
            this.supabase.client
                .from('meal_groups')
                .select('*')
                .eq('session_id', session.id)
                .order('group_order')
        ).pipe(
            map(({ data, error }) => {
                if (error) {
                    throw error;
                }

                this.groups.set((data ?? []) as MealGroup[]);
            }),
            switchMap(() => this.reloadEntries(session.id))
        );
    }

    // Recargar las entradas de una jornada.
    private reloadEntries(sessionId: string): Observable<void> {
        return from(
            this.supabase.client
                .from('daily_logs')
                .select(
                    'id, session_id, meal_group_id, log_date, entry_type, food_id, name, quantity_g, kcal, protein_g, carbs_g, fat_g, fiber_g, created_at'
                )
                .eq('session_id', sessionId)
                .order('created_at')
        ).pipe(
            map(({ data, error }) => {
                if (error) {
                    throw error;
                }

                this.entries.set((data ?? []) as DiaryEntry[]);
            })
        );
    }

    private localDate(): string {
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');

        return `${year}-${month}-${day}`;
    }

    private defaultLabel(type: MealType): string {
        const labels: Record<MealType, string> = {
            breakfast: 'Desayuno',
            lunch: 'Almuerzo',
            snack: 'Merienda',
            dinner: 'Cena',
            other: 'Otra comida'
        };

        return labels[type];
    }

    private getErrorMessage(error: unknown): string {
        if (error instanceof Error) {
            return error.message;
        }

        if (
            typeof error === 'object' &&
            error !== null &&
            'message' in error
        ) {
            return String(error.message);
        }

        return 'Ocurrió un error inesperado al gestionar el registro diario.';
    }

    private handleError(error: unknown): Observable<never> {
        const message = this.getErrorMessage(error);
        this.error.set(message);

        return throwError(() => new Error(message));
    }

    // Eliminar una receta personalizada.
    deleteCustomRecipe(foodId: string): Observable<void> {
        return from(this.supabase.client.auth.getSession()).pipe(
            switchMap(({ data, error }) => {
                const token = data.session?.access_token;

                if (error || !token) {
                    return throwError(() => new Error('Tu sesión expiró. Iniciá sesión nuevamente.'));
                }

                return from(
                    fetch(`${environment.apiUrl}/api/nutrition/recipes/${foodId}`, {
                        method: 'DELETE',
                        headers: {
                            Authorization: `Bearer ${token}`
                        }
                    }).then(async response => {
                        const body = await response.json().catch(() => null);

                        if (!response.ok || !body?.success) {
                            throw new Error(body?.message || 'No se pudo eliminar la receta.');
                        }

                        this.myRecipesCacheUpdatedAt = 0;
                    })
                );
            })
        );
    }

    // Obtener todas las recetas personalizadas del usuario (con caché de 5 min)
    getMyRecipes(forceRefresh = false): Observable<FoodItem[]> {
        const now = Date.now();
        if (
            !forceRefresh &&
            this.myRecipesCacheUpdatedAt > 0 &&
            now - this.myRecipesCacheUpdatedAt < this.customFoodsCacheTtlMs
        ) {
            return of(this.myRecipesCache());
        }

        return this.resolveUserId().pipe(
            switchMap(userId =>
                from(
                    this.supabase.client
                        .from('foods')
                        .select('id,name,brand,category,kcal_100,protein_100,carbs_100,fat_100,fiber_100,user_id')
                        .eq('is_archived', false)
                        .eq('category', 'recipe')
                        .eq('user_id', userId)
                        .order('name')
                )
            ),
            map(({ data, error }) => {
                if (error) {
                    throw new Error(`No se pudieron cargar tus recetas: ${error.message}`);
                }

                const recipes = (data ?? []).map(item => ({
                    ...item,
                    is_custom: true
                })) as FoodItem[];

                this.myRecipesCache.set(recipes);
                this.myRecipesCacheUpdatedAt = Date.now();

                return recipes;
            })
        );
    }

    // Obtener el historial/ranking de comidas del usuario
    getFoodHistory(): Observable<FoodHistoryItem[]> {
        return this.resolveUserId().pipe(
            switchMap(userId =>
                from(
                    this.supabase.client
                        .from('daily_logs')
                        .select('name, quantity_g, food_id')
                        .eq('user_id', userId)
                )
            ),
            map(({ data, error }) => {
                if (error) {
                    throw new Error(`Error al cargar el historial: ${error.message}`);
                }

                if (!data || data.length === 0) return [];

                const historyMap = new Map<string, FoodHistoryItem>();

                data.forEach(log => {
                    const itemName = log.name.trim();
                    const foodId = log.food_id ?? null;

                    const key = foodId
                        ? `food:${foodId}`
                        : `manual:${itemName.toLowerCase()}`;

                    const existing = historyMap.get(key);

                    if (existing) {
                        existing.timesEaten += 1;
                        existing.totalGrams += Number(log.quantity_g);
                    } else {
                        historyMap.set(key, {
                            foodId,
                            name: itemName,
                            category: foodId
                                ? 'Alimento guardado'
                                : 'Registro manual',
                            timesEaten: 1,
                            totalGrams: Number(log.quantity_g)
                        });
                    }
                });

                return Array.from(historyMap.values());
            })
        );
    }

    //*************************************************************/
    // Funciones para comunicación con el backend de Nutrición
    //*************************************************************/
    private nutritionApiRequest<T>(
        path: string,
        method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
        payload?: unknown,
    ): Observable<T> {
        return from(this.supabase.client.auth.getSession()).pipe(
            switchMap(({ data, error: sessionError }) => {
                if (sessionError) {
                    return throwError(() => sessionError);
                }

                const token = data.session?.access_token;

                if (!token) {
                    return throwError(
                        () => new Error('Tu sesión expiró. Iniciá sesión nuevamente.')
                    );
                }

                return from(
                    fetch(`${environment.apiUrl}/api/nutrition${path}`, {
                        method,
                        headers: {
                            Authorization: `Bearer ${token}`,
                            'Content-Type': 'application/json',
                        },
                        ...(payload !== undefined
                            ? { body: JSON.stringify(payload) }
                            : {}),
                    }).then(async (response) => {
                        const body = await response.json().catch(() => null);

                        if (!response.ok || !body?.success) {
                            const error = new Error(
                                body?.message || 'No se pudo completar la operación.'
                            );

                            Object.assign(error, {
                                status: response.status,
                                code: body?.code,
                                feature: body?.feature,
                                data: body?.data,
                            });

                            throw error;
                        }

                        return (body.data ?? true) as T;
                    })
                );
            })
        );
    }

    getRecipeCreationAccess(): Observable<RecipeCreationAccess> {
        return this.nutritionApiRequest<RecipeCreationAccess>(
            '/recipes/creation-access'
        );
    }

    createCustomFood(payload: CustomFoodPayload): Observable<FoodItem> {
        return this.nutritionApiRequest<{
            id: string;
            food_id: string;
            name: string;
            kcal_100: number;
            protein_100: number;
            carbs_100: number;
            fat_100: number;
            fiber_100: number;
        }>('/custom-foods', 'POST', payload).pipe(
            tap(() => {
                this.customFoodsCacheUpdatedAt = 0;
            }),
            map((food) => ({
                id: food.food_id || food.id,
                name: food.name,
                kcal_100: Number(food.kcal_100),
                protein_100: Number(food.protein_100),
                carbs_100: Number(food.carbs_100),
                fat_100: Number(food.fat_100),
                fiber_100: Number(food.fiber_100),
                category: 'other',
                is_custom: true,
            } as FoodItem))
        );
    }

    getCustomFood(foodId: string): Observable<FoodItem> {
        return this.nutritionApiRequest<any>(
            `/custom-foods/${encodeURIComponent(foodId)}`
        ).pipe(
            map((food) => ({
                id: food.id,
                name: food.name,
                kcal_100: Number(food.kcal_100),
                protein_100: Number(food.protein_100),
                carbs_100: Number(food.carbs_100),
                fat_100: Number(food.fat_100),
                fiber_100: Number(food.fiber_100),
                category: food.category,
                is_custom: true,
            } as FoodItem))
        );
    }

    getMyCustomFoods(forceRefresh = false): Observable<FoodItem[]> {
        const now = Date.now();
        if (
            !forceRefresh &&
            this.customFoodsCacheUpdatedAt > 0 &&
            now - this.customFoodsCacheUpdatedAt < this.customFoodsCacheTtlMs
        ) {
            return of(this.myCustomFoods());
        }

        return this.nutritionApiRequest<any[]>(
            '/custom-foods'
        ).pipe(
            map((foods) =>
                (foods ?? []).map((food) => ({
                    id: food.food_id || food.id,
                    name: food.name,
                    brand: food.brand ?? null,
                    category: food.category ?? 'other',
                    kcal_100: Number(food.kcal_100),
                    protein_100: Number(food.protein_100),
                    carbs_100: Number(food.carbs_100),
                    fat_100: Number(food.fat_100),
                    fiber_100: Number(food.fiber_100),
                    user_id: food.user_id,
                    is_custom: true,
                    is_custom_food: true,
                } as FoodItem))
            ),
            tap((items) => {
                this.myCustomFoods.set(items);
                this.customFoodsCacheUpdatedAt = Date.now();
            })
        );
    }

    updateCustomFood(
        foodId: string,
        payload: CustomFoodPayload
    ): Observable<FoodItem> {
        return this.nutritionApiRequest<any>(
            `/custom-foods/${encodeURIComponent(foodId)}`,
            'PUT',
            payload
        ).pipe(
            tap(() => {
                this.customFoodsCacheUpdatedAt = 0;
            }),
            map((food) => ({
                id: food.food_id || food.id,
                name: food.name,
                kcal_100: Number(food.kcal_100),
                protein_100: Number(food.protein_100),
                carbs_100: Number(food.carbs_100),
                fat_100: Number(food.fat_100),
                fiber_100: Number(food.fiber_100),
                category: 'other',
                is_custom: true,
            } as FoodItem))
        );
    }

    deleteCustomFood(foodId: string): Observable<boolean> {
        return this.nutritionApiRequest<boolean>(
            `/custom-foods/${encodeURIComponent(foodId)}`,
            'DELETE'
        ).pipe(
            tap(() => {
                this.customFoodsCacheUpdatedAt = 0;
            })
        );
    }

    // Consultar a Gemini pasándole los macros faltantes y favoritos
    getAIRecommendation(payload: any): Observable<string> {
        return this.nutritionApiRequest<string>(
            '/ai-recommendation',
            'POST',
            payload
        );
    }
    // Verifica si el usuario tiene una jornada abierta sin crear una nueva.
    // Reemplazá hasOpenDiarySession():
    hasOpenDiarySession(userId: string): Observable<boolean> {
        const currentSession = this.session();
        if (currentSession && currentSession.user_id === userId && currentSession.status === 'open') {
            return of(true);
        }

        if (
            typeof localStorage !== 'undefined' &&
            localStorage.getItem(this.openDiaryStorageKey) === userId
        ) {
            return of(true);
        }

        return from(
            this.supabase.client
                .from('diary_sessions')
                .select('id')
                .eq('user_id', userId)
                .eq('status', 'open')
                .limit(1)
                .maybeSingle()
        ).pipe(
            map(({ data, error }) => {
                const hasOpen = !error && Boolean(data?.id);
                if (hasOpen && typeof localStorage !== 'undefined') {
                    localStorage.setItem(this.openDiaryStorageKey, userId);
                }
                return hasOpen;
            }),
            catchError(() => of(false))
        );
    }
}