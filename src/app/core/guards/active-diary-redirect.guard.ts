import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, filter, map, of, switchMap, take } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { FoodDiaryService } from '../services/food-diary.service';

let redirectedOnBoot = false;

export const activeDiaryRedirectGuard: CanActivateFn = () => {
  if (redirectedOnBoot) {
    return true;
  }

  const auth = inject(AuthService);
  const diaryService = inject(FoodDiaryService);
  const router = inject(Router);

  const authReady$ = auth.isLoading()
    ? toObservable(auth.isLoading).pipe(
        filter((isLoading) => !isLoading),
        take(1)
      )
    : of(false);

  return authReady$.pipe(
    switchMap(() => {
      const userId = auth.session()?.user?.id;
      if (!userId) {
        return of(true);
      }

      return diaryService.hasOpenDiarySession(userId).pipe(
        map((hasOpenDiary) => {
          if (!hasOpenDiary) {
            return true;
          }

          redirectedOnBoot = true;
          return router.createUrlTree(['/nutricion']);
        }),
        catchError(() => of(true))
      );
    })
  );
};