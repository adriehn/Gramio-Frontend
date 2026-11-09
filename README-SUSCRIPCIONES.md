# Integración de suscripciones en Gramio

Esta versión agrega la primera interfaz Angular para consultar planes, contratar Premium y administrar la renovación mediante el backend existente.

## Qué se incorporó

- `src/app/core/models/subscription.model.ts`: contratos TypeScript de planes, suscripción, checkout y cancelación.
- `src/app/core/services/subscription.service.ts`: cliente HTTP para `/api/subscriptions/plans`, `/me`, `/checkout` y `/cancel`.
- `src/app/features/subscriptions/`: página standalone de planes y gestión de suscripción.
- Ruta pública `/planes`.
- Acceso a Planes / Mi suscripción desde el navbar.
- Retorno a `/planes` después del login por email o Google y al completar el registro Google.

No se agrega ningún SDK de Mercado Pago al navegador. El backend sigue siendo responsable de crear el checkout, verificar la sesión y administrar la suscripción. El interceptor HTTP existente adjunta el Bearer Token de Supabase automáticamente a las llamadas `/api/`.

## Contrato esperado del backend

La interfaz consume estos endpoints:

- `GET /api/subscriptions/plans` → `{ success: true, data: SubscriptionPlan[] }`
- `GET /api/subscriptions/me` → `{ success: true, data: { accessPlan, status, subscription, planDetails, hasPremiumAccess?, accessUntil? } }`
- `POST /api/subscriptions/checkout` con `{ planId }` → `{ success: true, data: { subscriptionId, checkoutUrl, status } }`
- `POST /api/subscriptions/cancel` con `{}` → `{ success: true, data: { message, status, accessUntil? } }`

`hasPremiumAccess` y `accessUntil` se leen de manera compatible con respuestas donde esos campos todavía no existen. Para conservar Premium tras cancelar la renovación, el backend debe guardar `access_until` y devolver el `accessPlan` vigente hasta esa fecha. El frontend no concede acceso por cuenta propia: representa el resultado que devuelve el backend.

## Retorno desde Mercado Pago

Actualmente el backend utiliza `FRONTEND_URL` como `back_url`. Para que el comprador vuelva directamente a esta pantalla después del checkout, configurá en Vercel:

```env
FRONTEND_URL=https://www.gramio.com.ar/planes
```

En desarrollo local, el valor equivalente sería `http://localhost:4200/planes`.

## Ejecutar

Se conserva el `package.json` y el `package-lock.json` originales. Ejecutá `npm ci` y luego `npm start` desde la raíz del frontend.

La versión de Angular incluida en el proyecto requiere una versión de Node compatible con Angular 22.2 (Node `22.22.3` o superior dentro de la rama 22, o una versión compatible de la rama 24). Verificá `node -v` si la instalación o compilación informa un error de versión.

## Alcance de esta primera entrega

La página muestra dinámicamente los planes y sus descripciones desde Supabase/backend. No se inventó una lista de beneficios Premium porque todavía no hay un catálogo de funcionalidades por plan compartido para construir esa comparación.
