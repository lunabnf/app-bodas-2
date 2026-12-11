# Autenticación y permisos de administración

Esta fase sustituye el acceso simulado a los paneles por Supabase Auth y permisos
comprobados en PostgreSQL. No migra la persistencia de invitados, RSVP, fotos,
presupuesto ni otros módulos locales.

## Comportamiento

- `/login` y `/w/:slug/admin/login`: email y contraseña de una cuenta de Supabase
  Auth, más autorización para esa boda.
- `/backoffice/login`: cuenta de Auth incluida en `app_private.platform_admins`.
- No se restauran roles desde `wedding.auth`, ni se aceptan credenciales demo,
  contraseñas de `owner.events` o un bypass por estar en localhost/desarrollo.
- Cada navegación protegida comprueba `auth.getUser()` y `get_admin_access` antes
  de montar el panel. Los cambios de sesión invalidan la autorización en memoria.
- El acceso falla cerrado si falta configuración, permisos o conectividad. El
  cierre de sesión bloquea la restauración en esa pestaña incluso si falla la
  petición remota; un nuevo inicio de sesión explícito levanta ese bloqueo.
- Los permisos de base de datos se comprueban en cada operación mediante RLS.
  Cambiar el estado de React o localStorage no concede permisos en PostgreSQL.
- Los contextos de invitado siguen siendo locales y no conceden permisos admin.
  Su autenticación/persistencia real queda para la fase de invitados.
- El alta de boda existente crea solo un borrador local, no una cuenta ni una
  asignación de permisos. Ya no solicita, guarda ni muestra contraseñas. En el
  arranque se eliminan los campos `adminPassword` de los eventos locales antiguos.

## Preparación en staging

1. Aplicar primero la migración existente `20260320_001_phase_1_1_public_weddings.sql`
   si todavía no se ha aplicado.
2. Revisar y aplicar `20261211_001_admin_auth_permissions.sql`. Se ejecuta en una
   transacción y se detiene si encuentra políticas previas en las tres tablas:
   hay que conciliarlas expresamente, pues combinar políticas permisivas puede
   ampliar los permisos. No eliminar políticas de un despliegue a ciegas.
3. Mantener `app_private` fuera de los esquemas expuestos por la Data API.
4. Crear/verificar las cuentas en Supabase Auth mediante administración confiable.
   No hay autorregistro de administradores desde esta aplicación.
5. Asignar los UUID reales mediante SQL administrativo. Por ejemplo, sustituir
   los marcadores antes de ejecutar:

   ```sql
   -- Una cuenta puede administrar varias bodas.
   insert into app_private.wedding_admins (user_id, wedding_id)
   values ('UUID_USUARIO_AUTH'::uuid, 'UUID_BODA'::uuid);

   -- Solo si esa cuenta debe administrar toda la plataforma.
   insert into app_private.platform_admins (user_id)
   values ('UUID_USUARIO_AUTH'::uuid);
   ```

6. Configurar `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. Nunca colocar una
   clave `service_role` en una variable VITE ni en código de navegador.
7. Probar con dos bodas y cuentas distintas: administrador asignado, usuario sin
   permisos, administrador de plataforma e invitado sin sesión. Verificar los
   accesos HTTP directos a la base, no solo el menú o las rutas del navegador.

La migración habilita lectura pública de bodas activas; ajustes solo con inicio
público habilitado, y programa solo si está habilitado además `mostrar_programa`.
Los administradores pueden gestionar únicamente sus bodas; los de plataforma,
todas. Anónimos no pueden escribir. Las tablas de asignaciones no tienen permisos
de lectura/escritura para clientes y no pueden autoasignarse roles.

Para revocar acceso, eliminar la asignación desde administración confiable:

```sql
delete from app_private.wedding_admins
where user_id = 'UUID_USUARIO_AUTH'::uuid and wedding_id = 'UUID_BODA'::uuid;
```

La revocación se aplica en la siguiente petición a la base de datos; no necesita
esperar a la caducidad del JWT. El panel abierto puede seguir mostrándose hasta
la siguiente navegación/cambio de sesión, pero RLS protege las operaciones.

## Validación reproducible

- `npm run test:auth`: pruebas con Node y Vite ya presentes, sin dependencias
  nuevas de la aplicación. Simula la API de Auth/RPC, almacenamiento manipulado,
  denegaciones, errores y carreras durante cierre de sesión.
- `npm run build`: TypeScript y compilación de producción.
- `npm run lint`: conserva los problemas previos no relacionados con esta fase.
- `supabase/tests/admin_permissions.sql`: ejecutar en PostgreSQL/Supabase de
  pruebas, con migraciones aplicadas, desde una conexión administrativa. Crea
  usuarios sintéticos en una transacción y termina con `rollback`. No ejecutar
  en producción. Verifica anon, miembros, no miembros, plataforma, revocación,
  escrituras cruzadas, autoasignación, truncate y visibilidad del programa.

La revisión local ejecutó el SQL en PostgreSQL embebido (PGlite temporal, fuera
de las dependencias del repositorio), con `auth.uid()`/roles de prueba. Esto
valida sintaxis y políticas pero no sustituye la comprobación de Auth, PostgREST,
configuración y asignaciones en el proyecto real de Supabase.

## Continuación de persistencia

La fase siguiente está documentada en [persistence-isolation.md](persistence-isolation.md). Al aplicar la migración 002, utilizar su suite de pruebas conjunta y su procedimiento de staging. Los límites siguientes describen únicamente la fase de autenticación 001.

## Límites de esta entrega

La migración no está aplicada a ningún entorno remoto y no se han creado cuentas.
Activar Supabase también activa actualmente ramas sin implementar en servicios
como invitados/RSVP/fotos. Por eso este cambio es para revisión/staging antes de
continuar con persistencia; no es una declaración de preparación para producción.
Los datos de esos módulos que siguen en localStorage no obtienen seguridad
servidor por proteger las rutas: deben migrarse en la siguiente fase.
