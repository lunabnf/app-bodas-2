# App Bodas

Aplicación web para organizar bodas: web pública de cada boda para los invitados (programa, confirmación de asistencia, alojamientos, desplazamientos, mesas, música, fotos y chat), panel de administración para los novios y un backoffice interno de la plataforma.

## Stack

- [Vite](https://vite.dev) + [React 19](https://react.dev) + TypeScript (modo estricto)
- [React Router](https://reactrouter.com) para el enrutado
- [Tailwind CSS 4](https://tailwindcss.com) para los estilos
- [Zustand](https://zustand.docs.pmnd.rs) para el estado de sesión
- [Zod](https://zod.dev) para validar los datos guardados
- [Supabase](https://supabase.com) (integración en curso; hoy casi todo funciona con `localStorage`)
- [Vitest](https://vitest.dev) + jsdom para los tests

## Empezar

Requisitos: Node.js 22 o superior y npm.

```bash
npm install
cp .env.example .env   # ajusta las variables si vas a usar Supabase
npm run dev            # http://localhost:5173
```

### Scripts

| Comando              | Qué hace                                         |
| -------------------- | ------------------------------------------------ |
| `npm run dev`        | Servidor de desarrollo con recarga en caliente   |
| `npm run build`      | Comprobación de tipos (`tsc -b`) y build de producción en `dist/` |
| `npm run preview`    | Sirve el build de producción en local            |
| `npm run lint`       | ESLint sobre todo el proyecto                    |
| `npm test`           | Ejecuta los tests una vez                        |
| `npm run test:watch` | Tests en modo observación                        |

## Zonas de la app

| Zona               | Rutas principales                                   | Para quién                     |
| ------------------ | --------------------------------------------------- | ------------------------------ |
| Marketing          | `/`, `/demo`, `/pricing`                            | Público general                |
| Web de la boda     | `/w/:slug`, `/w/:slug/rsvp`, `/w/:slug/rsvp/:token`, `/w/:slug/programa`, `/w/:slug/mesas`… | Invitados |
| Panel de la boda   | `/w/:slug/admin/*` (invitados, mesas, programa, presupuesto, ajustes…) | Novios u organizadores |
| Backoffice         | `/backoffice/*`                                     | Equipo interno de la plataforma |

La boda de ejemplo vive en `/w/demo`. Las rutas antiguas (`/evento/demo/...`, `/rsvp/:token`, etc.) redirigen a las nuevas conservando el token de invitado.

En desarrollo local (`npm run dev`) la web pública y el panel de la boda se abren sin identificación para poder revisar la app; ver `src/services/devAccessService.ts`. Ese atajo no se activa en staging ni en producción.

## Estructura del código

```
src/
  domain/        Tipos y esquemas Zod del dominio (invitado, RSVP, mesa, programa…)
  services/      Acceso a datos (localStorage hoy, Supabase en migración) y flujos como el RSVP
  application/   Lógica que combina servicios para las pantallas del panel
  pages/         Pantallas públicas e invitado
  admin/         Panel de administración de la boda
  backoffice/    Backoffice interno
  features/      Módulos autocontenidos (p. ej. transporte)
  layouts/       Layouts compartidos
  components/    Componentes reutilizables
  eventSite/     Construcción de rutas de la web de la boda
  store/         Estado global (Zustand)
supabase/        Migraciones SQL
```

Los datos de cada boda se guardan en claves de `localStorage` con el sufijo `::<eventId>` (ver `src/services/eventScopeService.ts`), para no mezclar bodas distintas ni la demo con bodas reales.

## Supabase

_Pendiente de documentar junto con la configuración de autenticación y RLS._ Las variables necesarias están en `.env.example`.

## Tests y CI

Los tests están junto al código (`*.test.ts`) y cubren la lógica crítica del RSVP: guardado de respuestas, reglas de acceso del invitado, confirmación y rechazo de invitaciones, persistencia de invitados y redirecciones de rutas antiguas.

Cada push a `main` y cada pull request ejecutan en GitHub Actions `lint`, `test` y `build` (`.github/workflows/ci.yml`). Antes de abrir un PR conviene lanzar lo mismo en local:

```bash
npm run lint && npm test && npm run build
```

## Más documentación

- `AGENTS.md`: reglas de trabajo y estructura funcional para agentes de código.
- `ESTADO-ACTUAL.md`: estado y prioridades del proyecto.
