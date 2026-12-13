import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, filter, map, of, switchMap, take, tap } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { FoodDiaryService } from '../services/food-diary.service';

let initialEntryEvaluated = false;

export const activeDiaryRedirectGuard: CanActivateFn = () => {
  if (initialEntryEvaluated) {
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
        initialEntryEvaluated = true;
        return of(true);
      }

      return diaryService.hasOpenDiarySession(userId).pipe(
        tap(() => {
          initialEntryEvaluated = true;
        }),
        map((hasOpenDiary) =>
          hasOpenDiary ? router.createUrlTree(['/nutricion']) : true
        ),
        catchError(() => {
          initialEntryEvaluated = true;
          return of(true);
        })
      );
    })
  );
};