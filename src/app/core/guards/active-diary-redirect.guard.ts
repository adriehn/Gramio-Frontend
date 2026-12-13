import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateFn, Router } from '@angular/router';
import { filter, map, of, switchMap, take } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { FoodDiaryService } from '../services/food-diary.service';

let initialEntryEvaluated = false;

export const activeDiaryRedirectGuard: CanActivateFn = () => {
  if (initialEntryEvaluated) {
    return true;
  }

  initialEntryEvaluated = true;

  const authService = inject(AuthService);
  const diaryService = inject(FoodDiaryService);
  const router = inject(Router);

  return toObservable(authService.isLoading).pipe(
    filter((loading) => !loading),
    take(1),
    switchMap(() => {
      const userId = authService.session()?.user?.id;
      if (!userId) {
        return of(true);
      }

      return diaryService.hasOpenDiarySession(userId).pipe(
        map((hasOpenDiary) =>
          hasOpenDiary ? router.createUrlTree(['/nutricion']) : true
        )
      );
    })
  );
};