# AVISENS — Frontend

Interfaz web del sistema AVISENS. Panel de control para monitoreo de sensores IoT, alertas, granjas, inventario y finanzas.

> **Estado:** Aplicación activa conectada al backend NestJS; incluye pruebas con Vitest.

> 📖 **¿Nuevo en el proyecto?** Empieza por el [README principal](../README.md) y revisa las rutas en `src/app/routes.tsx`.

---

## Stack

- **Framework:** React 19
- **Lenguaje:** TypeScript (modo estricto)
- **Build tool:** Vite 6
- **Routing:** React Router DOM v7
- **Estilos:** CSS Vanilla (sin Tailwind, sin CSS-in-JS)
- **Gestor de paquetes:** **npm** (no usar pnpm ni yarn)

---

## Cómo correr el proyecto

> ⚠️ Este proyecto usa **npm**. El lockfile válido es `package-lock.json`. No uses pnpm ni yarn para no generar lockfiles cruzados.

```bash
npm ci            # instalar las versiones del lockfile
npm run dev       # servidor de desarrollo en http://localhost:5173
```

### Otros comandos

```bash
npm run build     # tsc -b && vite build (compilar para producción)
npm run lint      # ESLint
npm run preview   # previsualizar el build de producción
npm test          # suite de pruebas Vitest
```

CI ejecuta `npm test` y `npm run build` en cada Pull Request.

---

## Arquitectura — Screaming Architecture

La estructura de carpetas **grita de qué trata la app, no de qué tecnología usa**. Está organizada en 3 capas.

**Regla de oro:** si borras un feature, el resto sigue funcionando.

```
src/
├── app/        ← infraestructura pura (rutas, layout, punto de entrada)
├── features/   ← módulos de negocio independientes
└── shared/     ← código que usan 2+ features
```

### `app/` — infraestructura

- `routes.tsx` — define 3 grupos de rutas:
  - `/login` → standalone, sin layout
  - `/` → bajo `AppLayout` (Navbar + Footer + FloatChat) — la landing pública
  - `/dashboard` y demás rutas de app → bajo `PanelLayout` (Sidebar de navegación)
- `layout/` — `AppLayout` (Navbar, Footer, FloatChat de la web pública) y `PanelLayout` (Sidebar + shell de la app interna)

### `features/` — módulos de negocio

Cada feature es autocontenido y tiene:

```
features/[nombre]/
├── [Nombre]Page.tsx     ← página principal
├── [Nombre]Page.css     ← estilos de la página
└── components/          ← componentes propios del feature
```

`model.ts` y `logic.ts` se crean dentro de un feature **solo si tienen contenido real**; nunca vacíos.

### `shared/` — código compartido

- `styles/index.css` — variables CSS globales (tema oscuro), reset, keyframes, utilidades (`.fade-up`, `.grad-text`, `.bg-layer`, `.grid-layer`)
- `types/index.ts` — interfaces globales (barrel exports)
- `data/farm.ts` — datos mock de granjas y galpones (`GALPONES`, `GRANJAS`)
- `hooks/` — `useFadeUp`, `useDismissable`, `usePauseOnHidden`
- `utils/formato.ts` — `formatCurrency`, `formatNumber` (locale `es-CO`)
- `ui/Ic/Ic.tsx` — icono SVG genérico (recibe `d` y `size`) · `ui/icons/icons.tsx` — catálogo de iconos con nombre

---

## Path Aliases

Configurados en `vite.config.ts` y `tsconfig.app.json`. **Usar siempre aliases**, nunca rutas relativas que atraviesen capas (`../../`).

| Alias        | Resuelve a      |
|--------------|-----------------|
| `@app`       | `src/app/`      |
| `@features`  | `src/features/` |
| `@shared`    | `src/shared/`   |

---

## Convenciones

### ¿Dónde va un componente nuevo?

| Ubicación                       | Cuándo usarla                |
|---------------------------------|------------------------------|
| `features/[nombre]/components/` | Solo ese feature lo usa      |
| `shared/ui/`                    | 2+ features lo usan          |
| `app/layout/`                   | Es parte del layout global   |

### CSS

- **Solo CSS Vanilla.** Sin Tailwind, sin CSS-in-JS.
- Cada componente tiene su `.css` co-located al lado del `.tsx`.
- Las variables del tema viven en `shared/styles/index.css`. El tema es **dark exclusivamente** (`--bg: #0a1612`, acento `--success: #10b981`).
- Estilos de negocio van en el `.css` del feature, no en los globales.
- `.bg-layer` y `.grid-layer` son `position: fixed; z-index: 0` — para el fondo con gradiente + grid en páginas standalone (landing, login).

### TypeScript

- Modo estricto con `noUnusedLocals` y `noUnusedParameters` activos.
- Importar tipos con `import type`.
- No usar la extensión en imports: `import Foo from './Foo'`, no `'./Foo.tsx'`.

---

## Módulos

Las rutas y sus permisos se mantienen en `src/app/routes.tsx`. Cada área de
negocio vive en `src/features/`; revisa sus páginas y clientes API para conocer
su estado actual.

## Datos y API

El cliente HTTP compartido está en `src/shared/api/`; las funciones de cada
feature se organizan en `src/features/[nombre]/api/`. El CRM y la bitácora de
auditoría consultan el backend y mantienen sus transformaciones de vista y
filtros en carpetas `model/`. Algunos componentes conservan datos de ejemplo
para vistas que aún no consultan una API.
