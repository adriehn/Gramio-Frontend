export type ObservedTdeeModalTopic =
  | 'general'
  | 'ingesta'
  | 'tdee'
  | 'balance'
  | 'tendencia';

export interface ObservedTdeeHelpStep {
  heading?: string;
  body: string;
}

export interface ObservedTdeeHelpContent {
  title: string;
  steps: ObservedTdeeHelpStep[];
}

export const OBSERVED_TDEE_EDUCATION: Record<ObservedTdeeModalTopic, ObservedTdeeHelpContent> = {
  general: {
    title: '¿Cómo funciona el TDEE observado?',
    steps: [
      {
        heading: '1. Datos reales, no fórmulas teóricas',
        body: 'Las ecuaciones de metabolismo son estimaciones iniciales. Esta herramienta analiza lo que realmente comiste y cómo respondió tu balanza para calcular tu gasto energético real.'
      },
      {
        heading: '2. ¿Por qué conviene mirar 28 días?',
        body: 'El peso diario sube y baja por agua, glucógeno y digestión. Una ventana de 28 días (con hasta 3 pesajes por semana) filtra ese ruido y muestra tu tendencia verdadera.'
      },
      {
        heading: '3. Solo días con jornada cerrada',
        body: 'Si un día no registraste comidas o dejaste la jornada abierta, el sistema lo ignora automáticamente en lugar de contarlo como 0 kcal.'
      },
      {
        heading: '4. Un exceso aislado no arruina tu progreso',
        body: 'La estadística demuestra que una comida social puntual se diluye en el promedio semanal y mensual. Lo que define tus resultados es tu constancia acumulada.'
      }
    ]
  },
  ingesta: {
    title: 'Ingesta media diaria',
    steps: [
      {
        body: 'Es el promedio real de calorías consumidas por día considerando únicamente las jornadas cerradas dentro del período. Los días sin registro se excluyen para no distorsionar el promedio.'
      }
    ]
  },
  tdee: {
    title: 'TDEE observado (tu mantenimiento real)',
    steps: [
      {
        body: 'Representa las calorías diarias con las que hoy mantendrías tu peso estable. Se obtiene combinando tu ingesta media con la energía equivalente al ritmo al que subiste o bajaste de peso.'
      }
    ]
  },
  balance: {
    title: 'Balance energético diario real',
    steps: [
      {
        body: 'Es la diferencia real entre las calorías que ingeriste y las que tu cuerpo gastó cada día. Un valor negativo indica déficit calórico real; uno positivo indica superávit.'
      }
    ]
  },
  tendencia: {
    title: 'Tendencia semanal de peso',
    steps: [
      {
        body: 'Proyecta cuántos kilos por semana estás bajando o subiendo. En lugar de restar solo el primer y último día, traza una recta estadística (regresión lineal) sobre todos tus pesajes para ignorar picos falsos de líquidos.'
      }
    ]
  }
};