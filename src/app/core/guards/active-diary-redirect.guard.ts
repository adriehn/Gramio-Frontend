import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, from, map, of, switchMap } from 'rxjs';
import { SupabaseService } from '../services/supabase.service';
import { FoodDiaryService } from '../services/food-diary.service';

let redirectedOnBoot = false;

export const activeDiaryRedirectGuard: CanActivateFn = () => {
  if (redirectedOnBoot) {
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
        map((hasOpenDiary) => {
          if (!hasOpenDiary) {
            return true;
          }

          redirectedOnBoot = true;
          return router.createUrlTree(['/nutricion']);
        })
      );
    }),
    catchError(() => of(true))
  );
};