export type NetCarbsLevel = 'low' | 'medium' | 'high';

export type MealType =
    | 'breakfast'
    | 'lunch'
    | 'snack'
    | 'dinner'
    | 'other';

export interface FoodItem {
    id: string;
    name: string;
    brand: string | null;
    category: string | null;
    kcal_100: number;
    protein_100: number;
    carbs_100: number;
    fat_100: number;
    fiber_100: number;
    user_id?: string;
    is_custom?: boolean;
    is_recipe?: boolean;
    is_custom_food?: boolean;
}

export interface DiarySession {
    id: string;
    user_id: string;
    started_at: string;
    expires_at: string;
    status: 'open' | 'closed' | 'expired';
}

export interface MealGroup {
    id: string;
    session_id: string;
    user_id: string;
    meal_type: MealType;
    label: string;
    group_order: number;
    status: 'open' | 'closed';
    created_at: string;
    closed_at: string | null;
}

export interface DiaryEntry {
    id: string;
    session_id: string | null;
    meal_group_id: string | null;
    food_id: string | null;
    name: string;
    quantity_g: number;
    kcal: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    fiber_g: number;
    log_date: string;
    created_at: string;
}

export interface FoodHistoryItem {
    foodId: string | null;

    name: string;
    category?: string;
    timesEaten: number;
    totalGrams: number;
}
export interface RecipeCreationAccess {
    canCreate: boolean;
    requiresPremium: boolean;
    hasPremiumAccess: boolean;
    remainingFreeRecipes: number | null;
    accessPlan: string;
    trialAvailable: boolean;
    trialActive: boolean;
}

export interface CustomFoodPayload {
    name: string;
    kcal_100: number;
    protein_100: number;
    carbs_100: number;
    fat_100: number;
    fiber_100: number;
}

export interface NetCarbsSummary {
    netCarbs: number;
    level: NetCarbsLevel;
    label: 'Bajo' | 'Medio' | 'Alto';
}