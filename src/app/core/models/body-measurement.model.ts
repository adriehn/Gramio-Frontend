export interface BodyMeasurement {
  id: string;
  user_id: string;
  measured_on: string;
  weight_kg: number | null;
  body_fat_pct: number | null;
  neck_cm: number | null;
  shoulders_cm: number | null;
  chest_cm: number | null;
  arm_relaxed_cm: number | null;
  arm_flexed_cm: number | null;
  waist_cm: number | null;
  hip_cm: number | null;
  thigh_cm: number | null;
  calf_cm: number | null;
  notes: string | null;
  created_at: string;
}

export type BodyMeasurementWrite = Omit<
  BodyMeasurement,
  'id' | 'user_id' | 'created_at'
>;

export type BodyMeasurementMetric =
  | 'weight_kg'
  | 'body_fat_pct'
  | 'neck_cm'
  | 'shoulders_cm'
  | 'chest_cm'
  | 'arm_relaxed_cm'
  | 'arm_flexed_cm'
  | 'waist_cm'
  | 'hip_cm'
  | 'thigh_cm'
  | 'calf_cm';

export interface MeasurementMetricOption {
  key: BodyMeasurementMetric;
  label: string;
  shortLabel: string;
  unit: 'kg' | '%' | 'cm';
}
export interface ChartPoint {
  x: number;
  y: number;
  label: string;
  date: string;
  value: number;
}

export interface ChartTick {
  value: number;
  y: number;
  label: string;
}
export interface InBodyStudy {
  id: string;
  user_id?: string;
  measured_on: string;
  weight_kg: number;            // Peso (ej. 71.4 kg)
  tbw_liters: number;           // Agua Corporal Total (ej. 41.4 L)
  protein_kg: number;           // Proteínas (ej. 11.2 kg)
  minerals_kg: number;          // Minerales (ej. 3.79 kg)
  body_fat_kg: number;          // Masa Grasa Corporal (ej. 15.0 kg)
  smm_kg: number;               // MME - Masa Músculo Esquelético (ej. 31.7 kg)
  bmi: number | null;           // IMC (ej. 24.7)
  body_fat_pct: number;         // PGC - Porcentaje Grasa Corporal (ej. 21.1 %)
  inbody_score: number | null;  // Puntuación InBody (ej. 77)
  bmr_kcal: number | null;      // Tasa Metabólica Basal (ej. 1587 kcal)
  whr: number | null;           // Relación Cintura-Cadera (ej. 0.89)
  visceral_fat_level: number | null; // Nivel Grasa Visceral (ej. 6)
  notes: string | null;
}

export type InBodyStudyWrite = Omit<InBodyStudy, 'id' | 'user_id'>;

export interface AntroStudy {
  id: string;
  user_id?: string;
  measured_on: string;
  adipose_kg: number;           // Masa Adiposa (ej. 23.005 kg)
  muscle_kg: number;            // Masa Muscular (ej. 29.397 kg)
  residual_kg: number;          // Masa Residual (ej. 7.358 kg)
  bone_kg: number;              // Masa Ósea (ej. 7.444 kg)
  skin_kg: number;              // Masa de la Piel (ej. 3.396 kg)
  total_mass_kg: number;        // Masa Total (ej. 70.600 kg)
  notes: string | null;
}

export type AntroStudyWrite = Omit<AntroStudy, 'id' | 'user_id'>;

export interface PieSlice {
  key: string;
  label: string;
  kg: number;
  pct: number;
  color: string;
}