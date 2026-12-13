import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, from, map, of, switchMap, tap } from 'rxjs';
import { SupabaseService } from '../services/supabase.service';
import { FoodDiaryService } from '../services/food-diary.service';

let initialEntryEvaluated = false;

export const activeDiaryRedirectGuard: CanActivateFn = () => {
  if (initialEntryEvaluated) {
    return true;
  }

  const supabase = inject(SupabaseService).client;
  const diaryService = inject(FoodDiaryService);
  const router = inject(Router);

  return from(supabase.auth.getSession()).pipe(
    switchMap(({ data, error }) => {
      const userId = data.session?.user?.id;
      if (error || !userId) {
        return of(true);
      }

      return diaryService.hasOpenDiarySession(userId).pipe(
        map((hasOpenDiary) =>
          hasOpenDiary ? router.createUrlTree(['/nutricion']) : true
        )
      );
    }),
    tap(() => {
      initialEntryEvaluated = true;
    }),
    catchError(() => {
      initialEntryEvaluated = true;
      return of(true);
    })
  );
};