import {
  Component,
  computed,
  inject,
} from '@angular/core';
import { Router } from '@angular/router';

import { SubscriptionService } from '../../core/services/subscription.service';

@Component({
  selector: 'app-premium-access-modal',
  standalone: true,
  templateUrl: './premium-access-modal.html',
  styleUrl: './premium-access-modal.css',
})
export class PremiumAccessModal {
  readonly subscription = inject(SubscriptionService);
  private readonly router = inject(Router);

  readonly isOpen = this.subscription.premiumModalOpen;

  readonly featureTitle = computed(() => {
    const feature = this.subscription.premiumFeature();

    const titles: Record<string, string> = {
      weekly_history: 'Historial semanal',
      observed_tdee: 'TDEE observado',
      body_measurements: 'Progreso corporal',
      measurements: 'Progreso corporal',
      additional_recipes: 'Recetas personalizadas',
      recipes: 'Recetas personalizadas',
      custom_foods: 'Alimentos personalizados',
      ai_assistant: 'Asistente nutricional IA',
    };

    return titles[feature ?? ''] ?? 'Esta función';
  });

  readonly featureDescription = computed(() => {
    const feature = this.subscription.premiumFeature();

    const descriptions: Record<string, string> = {
      weekly_history:
        'Consultá tu evolución nutricional y compará tus semanas para entender mejor tu progreso.',
      observed_tdee:
        'Descubrí tu gasto energético real a partir de tus registros de alimentación y evolución del peso.',
      body_measurements:
        'Registrá y visualizá los cambios de tus medidas corporales a lo largo del tiempo.',
      measurements:
        'Registrá y visualizá los cambios de tus medidas corporales a lo largo del tiempo.',
      additional_recipes:
        'Con Gramio Premium podés crear todas las recetas personalizadas que necesites.',
      recipes:
        'Creá y administrá tus recetas personalizadas sin límites.',
      custom_foods:
        'Creá y administrá tus propios alimentos a partir de la información nutricional de sus etiquetas. Esta función está disponible con Gramio Premium.',
      ai_assistant:
        'Recibí sugerencias personalizadas de comidas y combinaciones reales en base a los macros que te faltan completar en el día.',
    };

    return descriptions[feature ?? ''] ??
      'Desbloqueá esta herramienta y aprovechá todas las funciones de Gramio.';
  });

  close(): void {
    this.subscription.closePremiumModal();
  }

  goToPlans(): void {
    this.close();
    void this.router.navigate(['/planes']);
  }
}