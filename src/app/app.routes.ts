import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { premiumGuard } from './core/guards/premium.guard';
import { activeDiaryRedirectGuard } from './core/guards/active-diary-redirect.guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./shared/home/home').then(m => m.Home),
    pathMatch: 'full'
  },
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login/login').then(m => m.Login)
  },
  {
    path: 'registro',
    loadComponent: () => import('./features/auth/register/register').then(m => m.RegisterComponent)
  },
  {
    path: 'perfil',
    canActivate: [authGuard],
    loadComponent: () => import('./features/metabolic-profile/metabolic-profile').then(m => m.MetabolicProfile)
  },
  {
    path: 'nutricion',
    canActivate: [authGuard],
    loadComponent: () => import('./features/food-diary/food-diary').then(m => m.FoodDiary)
  },
  {
    path: 'historial-semanal',
    canActivate: [authGuard, premiumGuard('weekly_history')],
    loadComponent: () => import('./features/weekly-history/weekly-history').then(m => m.WeeklyHistoryComponent)
  },
  {
    path: 'tdee-observado',
    canActivate: [authGuard, premiumGuard('observed_tdee')],
    loadComponent: () => import('./features/observed-tdee/observed-tdee').then(m => m.ObservedTdeeComponent)
  },
  {
    path: 'progreso-corporal',
    canActivate: [authGuard, premiumGuard('body_measurements')],
    loadComponent: () => import('./features/body-measurements/body-measurements').then(m => m.BodyMeasurements)
  },
  {
    path: 'planes',
    loadComponent: () => import('./features/subscriptions/subscriptions').then(m => m.SubscriptionsComponent)
  },
  {
    path: 'contacto',
    loadComponent: () => import('./shared/contact/contact').then(m => m.ContactComponent)
  },
  {
    path: '',
    canActivate: [activeDiaryRedirectGuard],
    loadComponent: () => import('./shared/home/home').then(m => m.Home),
    pathMatch: 'full'
  },
  {
    path: '**',
    redirectTo: ''
  }
];