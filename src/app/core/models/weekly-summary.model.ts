
export interface WeeklySummaryDay {
  date: string;
  dayName?: string;

  // Consumo real
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fiberG: number | null;

  // Objetivos históricos
  tdeeKcal: number | null;
  targetKcal: number | null;
  targetProteinG: number | null;
  targetCarbsG: number | null;
  targetFatG: number | null;
  targetFiberG: number | null;

  proteinStatus: string | null;
  trainingNotes: string;
  entriesCount: number;

  hasSummary: boolean;
  hasNutritionData: boolean;
}

export interface WeeklyAverages {
  // Promedios de consumo
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fiberG: number | null;

  // Promedios de objetivos
  targetKcal: number | null;
  targetProteinG: number | null;
  targetCarbsG: number | null;
  targetFatG: number | null;
  targetFiberG: number | null;
  tdeeKcal: number | null;
}

export interface WeeklySummaryResponse {
  startDate: string;
  endDate: string;
  days: WeeklySummaryDay[];
  averages: WeeklyAverages;
  progress: {
    registeredDays: number;
    totalDays: number;
    isComplete: boolean;
  };
}export interface DayDetailItem {
  id: string;
  name: string;
  quantity_g: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}

export interface DayDetailGroup {
  id: string;
  label: string;
  meal_type: string;
  group_order: number;
  totals: {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
  };
  items: DayDetailItem[];
}

export interface WeeklyDayDetailResponse {
  date: string;
  groups: DayDetailGroup[];
}
export type HistoryPeriod = 'week' | 'biweekly' | 'month';