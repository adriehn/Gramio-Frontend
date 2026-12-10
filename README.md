<div align="center">
  <img src="public/gramio.png" alt="Gramio Logo" width="88" />
  <h1>Gramio</h1>
  <p><strong>Tu progreso no se adivina. Se comprende.</strong></p>
  <p>
    Aplicación Web Progresiva (PWA) de seguimiento nutricional, gasto energético observado y evolución corporal.
  </p>

  <p>
    <a href="https://gramio.com.ar" target="_blank">
      <img src="https://img.shields.io/badge/Producción-gramio.com.ar-22c55e?style=for-the-badge&logo=vercel&logoColor=white" alt="Producción" />
    </a>
    <img src="https://img.shields.io/badge/Angular-22.2-dd0031?style=for-the-badge&logo=angular&logoColor=white" alt="Angular 22" />
    <img src="https://img.shields.io/badge/TypeScript-6.0-3178c6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Supabase-Auth-3ecf8e?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
    <img src="https://img.shields.io/badge/PWA-Instalable-5a0fc8?style=for-the-badge&logo=pwa&logoColor=white" alt="PWA" />
  </p>
</div>

---

## Acerca del proyecto

**Gramio** es el frontend de una plataforma de nutrición y composición corporal orientada a decisiones basadas en datos reales. A diferencia de los contadores de calorías tradicionales que dependen únicamente de fórmulas teóricas, Gramio cruza el registro diario de comidas con la evolución del peso y estudios corporales (**InBody** y **Antropometría ISAK II**) para calcular el **gasto energético real observado (TDEE)** de cada usuario.

El cliente está construido con **Angular 22** (componentes *standalone*, *lazy loading*, Signals y Service Worker para experiencia PWA), **GSAP** para animaciones, **Supabase** para autenticación y se comunica con una API REST desarrollada en **JavaScript y Express**.

<div align="center">
  <img src="docs/screenshots/home.png" alt="Landing de Gramio" width="100%" />
</div>

---

## Funcionalidades principales

### Diario nutricional y asistente IA
* Registro de comidas agrupadas por momento del día (*Desayuno, Almuerzo, Merienda, Cena*, etc.) con subtotales por grupo y totales acumulados en tiempo real.
* Seguimiento de **calorías, proteínas, carbohidratos, grasas y fibra** frente a los objetivos del perfil metabólico.
* Creador y gestor de **recetas personalizadas** reutilizables.
* **Asistente IA** (*"¿Qué como para completar el día?"*) para sugerir opciones ajustadas a los macros restantes de la jornada.

<div align="center">
  <img src="docs/screenshots/food-diary.png" alt="Diario nutricional de Gramio" width="100%" />
</div>

---

### Historial semanal, quincenal y mapa mensual
* Promedios diarios de calorías y macronutrientes comparados contra el objetivo histórico de cada período.
* **Detalle diario** con tabla de cumplimiento y evaluación de estado proteico (*Óptima / Baja*).
* **Panorama mensual (30 días):** mapa de adherencia visual por código de color (*En objetivo ±10%*, *Desvío leve 10–20%*, *Desvío >20%* y *Sin registro*) con acceso directo al detalle de cada día.

| Vista semanal y detalle diario | Panorama mensual (30 días) |
| :---: | :---: |
| <img src="docs/screenshots/weekly-history.png" alt="Historial semanal" /> | <img src="docs/screenshots/weekly-history-30.png" alt="Panorama mensual de 30 días" /> |

---

### Gasto energético observado (TDEE real)
* Cálculo empírico del mantenimiento calórico cruzando **jornadas cerradas** con **pesajes reales** en ventanas de **14 y 28 días**.
* Diagnóstico automático de déficit o superávit real, comparación contra la fórmula teórica del perfil y tendencia semanal de peso filtrando retención de líquidos.

<div align="center">
  <img src="docs/screenshots/metabolic-tdee.png" alt="Gasto energético observado" width="100%" />
</div>

---

### Progreso corporal, InBody y Antropometría ISAK II
* Evolución temporal de peso y métricas corporales con filtros de rango (*3 meses, 6 meses, 1 año, Todo*) sin interpolación artificial de datos faltantes.
* **Comparador entre fechas** para medidas corporales, estudios **InBody** (agua corporal, proteínas, masa músculo esquelético, grasa visceral, TMB, puntuación InBody) y fraccionamiento **ISAK II**, con gráficos de composición y tabla de variaciones.

| Evolución en el tiempo | Comparación de estudios InBody |
| :---: | :---: |
| <img src="docs/screenshots/body-measurements.png" alt="Evolución de peso corporal" /> | <img src="docs/screenshots/body-measurements-InBody.png" alt="Comparación InBody entre dos fechas" /> |

---

### Experiencia PWA y temas
* Instalable en dispositivos móviles y escritorio mediante `@angular/service-worker` y `manifest.webmanifest`, con banner de instalación integrado.
* Soporte nativo para **modo oscuro y modo claro** con actualización dinámica del tema.

---

## Stack tecnológico

| Categoría | Tecnología |
| :--- | :--- |
| **Framework** | Angular `^22.2.0` (Standalone Components + Lazy Loading) |
| **Lenguaje** | TypeScript `~6.0.2` |
| **Programación Reactiva** | RxJS `~7.8.0` + Angular Signals |
| **Autenticación** | Supabase Auth (`@supabase/supabase-js ^2.118.0`) |
| **Animaciones** | GSAP `^3.15.0` |
| **PWA** | `@angular/service-worker ^22.2.3` |
| **Testing & Calidad** | Vitest `^5.0.0`, JSDOM `^30.0.0`, Prettier `^3.8.1` |
| **Backend (API)** | Node.js / JavaScript + Express |
| **Despliegue** | Vercel (`vercel.json`) |

---

## Rutas y control de acceso

Todas las vistas se cargan de forma diferida (*lazy loading*) y están protegidas por guards funcionales (`authGuard` y `premiumGuard`):

| Ruta | Vista | Acceso |
| :--- | :--- | :--- |
| `/` | Home / Landing | Público |
| `/login` | Inicio de sesión | Público |
| `/registro` | Registro de cuenta | Público |
| `/planes` | Suscripciones y planes | Público |
| `/contacto` | Contacto | Público |
| `/perfil` | Perfil metabólico y objetivos | Autenticado (`authGuard`) |
| `/nutricion` | Diario nutricional y recetas | Autenticado (`authGuard`) |
| `/historial-semanal` | Historial semanal, quincenal y mensual | Premium (`authGuard` + `premiumGuard`) |
| `/tdee-observado` | Gasto energético observado (TDEE) | Premium (`authGuard` + `premiumGuard`) |
| `/progreso-corporal` | Peso, medidas, InBody y Antropometría | Premium (`authGuard` + `premiumGuard`) |

---

## Estructura del proyecto

```text
GramioFrontend/
├── docs/
│   └── screenshots/              # Capturas utilizadas en la documentación
├── public/                       # Assets estáticos, íconos PWA y manifest.webmanifest
├── src/
│   ├── app/
│   │   ├── core/
│   │   │   ├── guards/           # auth.guard, premium.guard
│   │   │   ├── interceptors/     # auth.interceptor, error.interceptor
│   │   │   ├── models/           # Interfaces de dominio (nutrición, TDEE, InBody, planes)
│   │   │   ├── services/         # Servicios HTTP, Supabase, PWA, tema y notificaciones
│   │   │   └── utils/            # Manejo centralizado de errores
│   │   ├── features/
│   │   │   ├── auth/             # Login y registro
│   │   │   ├── body-measurements/# Progreso corporal, InBody e ISAK II
│   │   │   ├── food-diary/       # Diario nutricional y modal de recetas
│   │   │   ├── metabolic-profile/# Perfil metabólico y educación nutricional
│   │   │   ├── observed-tdee/    # Cálculo y diagnóstico de TDEE observado
│   │   │   ├── subscriptions/    # Gestión de planes y suscripciones
│   │   │   └── weekly-history/   # Vistas semanal, quincenal y mapa mensual
│   │   └── shared/               # Home, Navbar, Footer, Contacto, modales y banner PWA
│   └── environments/             # Configuración de entornos (API y Supabase)
├── angular.json
├── ngsw-config.json              # Configuración de caché del Service Worker
├── vercel.json                   # Reglas de enrutamiento SPA en Vercel
└── package.json
```

---

## Instalación y ejecución local

### Requisitos previos
* **Node.js** (versión LTS compatible con Angular 22)
* **npm** (`11.x` recomendado)
* Instancia del backend de Gramio (Express) en ejecución local o remota

### 1. Clonar el repositorio e instalar dependencias
```bash
git clone <URL_DEL_REPOSITORIO>
cd GramioFrontend
npm install
```

### 2. Configurar variables de entorno
Editá `src/environments/environment.ts` con la URL de tu API Express y las credenciales públicas de tu proyecto en Supabase:

```ts
export const environment = {
  production: false,
  apiUrl: 'http://localhost:3000',
  supabaseUrl: 'https://tu-proyecto.supabase.co',
  supabaseAnonKey: 'tu-supabase-anon-key'
};
```

### 3. Levantar el servidor de desarrollo
```bash
npm start
```
La aplicación quedará disponible en `http://localhost:4200`.

---

## Scripts disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm start` | Inicia el servidor de desarrollo de Angular (`ng serve`). |
| `npm run build` | Genera el build de producción optimizado con Service Worker (`ng build`). |
| `npm run watch` | Compila en modo desarrollo observando cambios (`ng build --watch --configuration development`). |
| `npm test` | Ejecuta la suite de pruebas unitarias con Vitest (`ng test`). |

---

<div align="center">
  <sub>Desarrollado en Mar del Plata, Argentina · <a href="https://gramio.com.ar">gramio.com.ar</a></sub>
</div>