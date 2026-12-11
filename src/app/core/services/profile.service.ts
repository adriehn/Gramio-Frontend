import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, defer, finalize, from, map, of, switchMap } from 'rxjs';
import { SupabaseService } from './supabase.service';
import { MetabolicTargetRecord } from '../models/target.model';
import { normalizeAppError } from '../utils/error-handler.util';
import { AppError } from '../models/app-error.model';
import { Sex } from '../models/profile.model';

export type SupplementKey = 'protein' | 'creatine';

export interface UserProfile {
  sex: Sex;
  heightCm: number;
  birthDate: string;
  displayName: string;
  trackNetCarbs: boolean;
  trackProteinSupplement: boolean;
  trackCreatineSupplement: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class ProfileService {
  private readonly supabase = inject(SupabaseService).client;

  readonly activeTarget = signal<MetabolicTargetRecord | null>(null);
  readonly isLoading = signal<boolean>(false);
  readonly error = signal<AppError | null>(null);
  readonly trackNetCarbs = signal<boolean>(false);
  readonly trackProteinSupplement = signal<boolean>(false);
  readonly trackCreatineSupplement = signal<boolean>(false);

  /**
   * Obtiene el perfil personal del usuario autenticado.
   */
  loadUserProfile(): Observable<UserProfile | null> {
    return defer(() => from(this.supabase.auth.getUser())).pipe(
      switchMap(({ data: { user }, error: authError }) => {
        if (authError) {
          throw authError;
        }

        if (!user) {
          throw new Error('unauthorized');
        }

        return from(
          this.supabase
            .from('profiles')
            .select(
              'sex, height_cm, birth_date, display_name, track_net_carbs, track_protein_supplement, track_creatine_supplement'
            )
            .eq('id', user.id)
            .maybeSingle()
        ).pipe(
          map(({ data, error }) => {
            if (error) {
              throw error;
            }

            if (!data) {
              this.trackNetCarbs.set(false);
              this.trackProteinSupplement.set(false);
              this.trackCreatineSupplement.set(false);
              return null;
            }

            const trackNetCarbs = Boolean(data.track_net_carbs);
            const trackProteinSupplement = Boolean(data.track_protein_supplement);
            const trackCreatineSupplement = Boolean(data.track_creatine_supplement);

            this.trackNetCarbs.set(trackNetCarbs);
            this.trackProteinSupplement.set(trackProteinSupplement);
            this.trackCreatineSupplement.set(trackCreatineSupplement);

            return {
              sex: data.sex as Sex,
              heightCm: Number(data.height_cm),
              birthDate: data.birth_date,
              displayName: data.display_name,
              trackNetCarbs,
              trackProteinSupplement,
              trackCreatineSupplement
            };
          })
        );
      }),
      catchError((err: unknown) => {
        this.error.set(
          normalizeAppError(err, 'No se pudo cargar el perfil personal.')
        );

        return of(null);
      })
    );
  }

  /**
   * Actualiza los datos antropométricos base del usuario.
   */
  saveUserProfile(sex: Sex, heightCm: number): Observable<boolean> {
    return defer(() => from(this.supabase.auth.getUser())).pipe(
      switchMap(({ data: { user }, error: authError }) => {
        if (authError) {
          throw authError;
        }

        if (!user) {
          throw new Error('unauthorized');
        }

        return from(
          this.supabase
            .from('profiles')
            .update({
              sex,
              height_cm: heightCm,
              updated_at: new Date().toISOString()
            })
            .eq('id', user.id)
        ).pipe(
          map(({ error }) => {
            if (error) {
              throw error;
            }

            return true;
          })
        );
      }),
      catchError((err: unknown) => {
        this.error.set(
          normalizeAppError(err, 'No se pudo guardar el perfil personal.')
        );

        return of(false);
      })
    );
  }

  updatePersonalData(displayName: string, birthDate: string): Observable<boolean> {
    return defer(() => {
      this.isLoading.set(true);
      this.error.set(null);
      return from(this.supabase.auth.getUser());
    }).pipe(
      switchMap(({ data: { user }, error: authError }) => {
        if (authError || !user) throw authError || new Error('unauthorized');

        return from(
          this.supabase
            .from('profiles')
            .update({
              display_name: displayName,
              birth_date: birthDate,
              updated_at: new Date().toISOString()
            })
            .eq('id', user.id)
        ).pipe(
          map(({ error }) => {
            if (error) throw error;
            return true;
          })
        );
      }),
      catchError((err: unknown) => {
        this.error.set(
          normalizeAppError(err, 'No se pudieron guardar los datos personales.')
        );
        return of(false);
      }),
      finalize(() => this.isLoading.set(false))
    );
  }

  /**
   * Carga el objetivo metabólico activo.
   */
  loadActiveTarget(): Observable<void> {
    return defer(() => {
      this.isLoading.set(true);
      this.error.set(null);

      return from(this.supabase.auth.getUser());
    }).pipe(
      switchMap(({ data: { user }, error: authError }) => {
        if (authError) {
          throw authError;
        }

        if (!user) {
          throw new Error('unauthorized');
        }

        return from(
          this.supabase
            .from('metabolic_targets')
            .select('*')
            .eq('user_id', user.id)
            .eq('is_active', true)
            .maybeSingle()
        );
      }),
      map(({ data, error }) => {
        if (error) {
          throw error;
        }

        this.activeTarget.set(data as MetabolicTargetRecord | null);
      }),
      catchError((err: unknown) => {
        this.activeTarget.set(null);

        this.error.set(
          normalizeAppError(
            err,
            'No se pudo obtener el objetivo metabólico activo.'
          )
        );

        return of(undefined);
      }),
      finalize(() => this.isLoading.set(false))
    );
  }

  /**
   * Desactiva el objetivo anterior y guarda el nuevo de forma atómica vía RPC.
   */
  saveTarget(
    target: Omit<MetabolicTargetRecord, 'id' | 'user_id' | 'created_at'>
  ): Observable<boolean> {
    return defer(() => {
      this.isLoading.set(true);
      this.error.set(null);

      return from(
        this.supabase.rpc('save_metabolic_target', {
          p_weight_kg: target.weight_kg,
          p_body_fat_pct: target.body_fat_pct,
          p_age_years: target.age_years,
          p_activity_factor: target.activity_factor,
          p_bmr_formula: target.bmr_formula,
          p_goal_type: target.goal_type,
          p_kcal_adjustment: target.kcal_adjustment,
          p_protein_per_kg: target.protein_per_kg,
          p_fat_mode: target.fat_mode,
          p_fat_value: target.fat_value,
          p_fiber_mode: target.fiber_mode,
          p_fiber_value: target.fiber_value,
          p_bmr_kcal: target.bmr_kcal,
          p_tdee_kcal: target.tdee_kcal,
          p_target_kcal: target.target_kcal,
          p_protein_g: target.protein_g,
          p_fat_g: target.fat_g,
          p_carbs_g: target.carbs_g,
          p_fiber_g: target.fiber_g
        })
      );
    }).pipe(
      map(({ data, error }) => {
        if (error) {
          throw error;
        }

        if (!data) {
          throw new Error('No se recibió el objetivo guardado.');
        }

        this.activeTarget.set(data as MetabolicTargetRecord);
        return true;
      }),
      catchError((err: unknown) => {
        this.error.set(
          normalizeAppError(
            err,
            'No fue posible guardar la configuración metabólica.'
          )
        );

        return of(false);
      }),
      finalize(() => this.isLoading.set(false))
    );
  }

  /**
   * Activa o desactiva el aviso orientativo de carbohidratos netos.
   */
  updateTrackNetCarbs(enabled: boolean): Observable<boolean> {
    return defer(() => {
      this.error.set(null);
      return from(this.supabase.auth.getUser());
    }).pipe(
      switchMap(({ data: { user }, error: authError }) => {
        if (authError || !user) {
          throw authError || new Error('unauthorized');
        }

        return from(
          this.supabase
            .from('profiles')
            .update({
              track_net_carbs: enabled,
              updated_at: new Date().toISOString()
            })
            .eq('id', user.id)
        ).pipe(
          map(({ error }) => {
            if (error) {
              throw error;
            }

            this.trackNetCarbs.set(enabled);
            return true;
          })
        );
      }),
      catchError((err: unknown) => {
        this.error.set(
          normalizeAppError(
            err,
            'No se pudo actualizar la preferencia de carbohidratos netos.'
          )
        );
        return of(false);
      })
    );
  }

  /**
   * Activa o desactiva el seguimiento diario de proteína o creatina.
   */
  updateSupplementPreference(
    supplement: SupplementKey,
    enabled: boolean
  ): Observable<boolean> {
    const column =
      supplement === 'protein'
        ? 'track_protein_supplement'
        : 'track_creatine_supplement';

    return defer(() => {
      this.error.set(null);
      return from(this.supabase.auth.getUser());
    }).pipe(
      switchMap(({ data: { user }, error: authError }) => {
        if (authError || !user) {
          throw authError || new Error('unauthorized');
        }

        return from(
          this.supabase
            .from('profiles')
            .update({
              [column]: enabled,
              updated_at: new Date().toISOString()
            })
            .eq('id', user.id)
        ).pipe(
          map(({ error }) => {
            if (error) {
              throw error;
            }

            if (supplement === 'protein') {
              this.trackProteinSupplement.set(enabled);
            } else {
              this.trackCreatineSupplement.set(enabled);
            }

            return true;
          })
        );
      }),
      catchError((err: unknown) => {
        this.error.set(
          normalizeAppError(
            err,
            'No se pudo actualizar la preferencia de suplementación.'
          )
        );
        return of(false);
      })
    );
  }
}