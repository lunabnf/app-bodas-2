# Estado de App Bodas · 17 de diciembre de 2026

[Demo pública](https://lunabnf.github.io/app-bodas-2/) · [Acuerdo de equipo](EQUIPO.md) · [CI y despliegues](https://github.com/lunabnf/app-bodas-2/actions)

La rama conjunta es develop. Incluye los cambios acumulados hasta 6cc5371 sobre panel, formularios, invitados, persistencia y control de acceso. main se mantiene separada.

- PR #3 de Claude (d1af605). Se adaptaron pruebas, CI, tratamiento de invitados y redirección RSVP. Se mantiene la separación por boda. Las claves antiguas sin identificador no se importan automáticamente.
- PR #4 de Claude (c8c495d). Se admite la clave pública alternativa. Se conserva el acceso de servidor por get_admin_access y las tablas privadas de permisos. No aplicar el SQL alternativo ni los accesos demo de la PR. Ver [permisos](docs/auth-permissions.md) y [persistencia](docs/persistence-isolation.md).
- Las PR originales se conservan como referencia. No fusionarlas en main.

## Pendiente

Claude amplía la cobertura en la tarea #5. Codex revisa la integración y el despliegue. Luis valida la experiencia de la demo. Antes de usar datos reales falta validar un proyecto Supabase de staging separado con dos bodas ficticias y cuentas de prueba. GitHub Pages sirve la demo estática, sin permisos administrativos locales ni datos compartidos.
