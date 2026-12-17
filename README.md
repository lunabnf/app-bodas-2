# App Bodas

Aplicación Vite + React + TypeScript para organizar bodas: web pública para invitados
(`/w/:slug`), panel de novios (`/w/:slug/admin`) y backoffice interno (`/backoffice`).

## Arrancar en local

```bash
npm install
cp .env.example .env.local
npm run dev
```

## Modo demo y modo Supabase

La app funciona de dos maneras según las variables de entorno:

| | Modo demo (sin claves) | Modo Supabase (con claves) |
|---|---|---|
| Datos | `localStorage` del navegador | Base de datos Supabase (bodas, ajustes, programa) |
| Login backoffice | `backoffice@demo.com` / `backoffice` | Usuario real con rol `backoffice` |
| Login novios (`/w/:slug/login`) | Email y contraseña guardados al crear la boda en este navegador (`demo@demo.com` / `demo` para la boda `demo`) | Usuario real que sea miembro de esa boda |
| Panel `/w/:slug/admin` en `npm run dev` | Abierto sin login (bypass de desarrollo) | Siempre exige login y que la boda sea tuya |

Las credenciales demo **no existen** en cuanto configuras Supabase.

## Configurar Supabase (plan gratuito)

El plan Free de Supabase es suficiente para desarrollar y probar. Ten en cuenta que pausa
los proyectos tras una semana sin actividad (se reactivan desde el panel).

### 1. Crear el proyecto

1. Entra en <https://supabase.com> y crea una cuenta.
2. **New project**: elige un nombre (por ejemplo `app-bodas`), una contraseña de base de
   datos (guárdala) y la región más cercana (por ejemplo `West EU`).
3. Espera a que termine de crearse.

### 2. Aplicar las migraciones

Las migraciones están en `supabase/migrations/` y hay que aplicarlas **en orden**:

1. `20260320_001_phase_1_1_public_weddings.sql` (tablas de bodas, ajustes y programa).
2. `20261217_001_auth_roles_rls.sql` (perfiles, miembros de boda, roles y RLS).

Desde el panel: **SQL Editor > New query**, pega el contenido de cada archivo y pulsa
**Run**. (Si prefieres la CLI: `npx supabase link --project-ref <ref>` y
`npx supabase db push`.)

### 3. Variables de entorno

En **Project Settings > API Keys** copia la URL del proyecto y la clave pública
(*Publishable key*, o *anon public* en proyectos antiguos) a `.env.local`:

```bash
VITE_SUPABASE_URL=https://<tu-proyecto>.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
```

Reinicia `npm run dev`. En la consola del navegador verás `[Supabase health] OK`.
Si despliegas (Vercel, Netlify...), añade las mismas variables en su panel.

> Nunca pongas la *secret key* / *service_role* en el frontend: salta todas las reglas de
> seguridad.

### 4. Crear usuarios y roles

En **Authentication > Users > Add user** crea los usuarios (marca *Auto Confirm User*).
Cada usuario recibe automáticamente un perfil con rol `user`.

Dar acceso al backoffice (solo se puede hacer desde el SQL Editor, nunca desde la app):

```sql
update public.profiles set platform_role = 'backoffice'
where email = 'tu-email@ejemplo.com';
```

Crear una boda y asignarla a los novios:

```sql
-- 1) La boda (status 'active' para que los invitados puedan verla)
insert into public.weddings (slug, event_name, couple_label, status)
values ('ana-y-luis', 'Boda de Ana y Luis', 'Ana & Luis', 'active');

insert into public.wedding_settings (wedding_id)
select id from public.weddings where slug = 'ana-y-luis';

-- 2) Los novios como propietarios
insert into public.wedding_members (wedding_id, user_id, role)
select w.id, p.id, 'owner'
from public.weddings w, public.profiles p
where w.slug = 'ana-y-luis' and p.email = 'novios@ejemplo.com';
```

Después los novios entran en `/w/ana-y-luis/login`.

## Seguridad: qué protege cada cosa

- **Row Level Security (RLS)** en todas las tablas. Es la protección real: aunque alguien
  manipule el navegador, la base de datos solo deja:
  - Leer bodas publicadas (`status = 'active'`), sus ajustes y su programa a cualquiera.
  - Leer bodas en borrador y modificar datos solo a los miembros de esa boda o a backoffice.
  - Gestionar miembros de una boda solo a su `owner` o a backoffice.
  - Cambiar el propio rol: nadie (solo desde el SQL Editor).
- **Guards de rutas** en `src/App.tsx`: ocultan pantallas a quien no tiene permiso
  (`/w/:slug/admin` comprueba que la boda pertenece al usuario).
- `create_wedding(slug, event_name, ...)`: función para que un usuario con sesión cree una
  boda y quede como `owner` (lista para conectar el alta de bodas más adelante).

## Pendiente

Invitados, RSVP, mesas y el resto de módulos siguen guardándose en `localStorage`.
Se irán pasando a Supabase por fases (ver `ESTADO-ACTUAL.md`).

## Scripts

- `npm run dev`: servidor de desarrollo.
- `npm run build`: comprobación de tipos y build de producción.
- `npm run lint`: ESLint.
