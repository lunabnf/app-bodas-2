# Estado de App Bodas · 27 de diciembre de 2026

[Demo pública](https://lunabnf.github.io/app-bodas-2/) · [Acuerdo de equipo](EQUIPO.md) · [CI y despliegues](https://github.com/lunabnf/app-bodas-2/actions)

La demo conjunta de develop reúne la versión local d805e6d y la entrega de Claude 231b373. [Alcance y pruebas](docs/demo-pages.md). La rama main y Supabase quedan separados. Para continuar, consultar ROADMAP.md y partir de origin/develop actualizado.

## Histórico anterior a la demo conjunta

- PR #3 de Claude (d1af605). Se adaptaron pruebas, CI, tratamiento de invitados y redirección RSVP. Se mantiene la separación por boda. Las claves antiguas sin identificador no se importan automáticamente.
- PR #4 de Claude (c8c495d). Se admite la clave pública alternativa. Se conserva el acceso de servidor por get_admin_access y las tablas privadas de permisos. No aplicar el SQL alternativo ni los accesos demo de la PR. Ver [permisos](docs/auth-permissions.md) y [persistencia](docs/persistence-isolation.md).
- Las PR originales se conservan como referencia. No fusionarlas en main.

## Situación verificada

La rama local de preparación parte de origin/develop en 0b8cfae. La versión anterior 51c2be7 estaba doce commits por detrás. Para cualquier trabajo nuevo seguir EQUIPO.md y comprobar la referencia de origen. No fusionar la rama antigua ni publicar automáticamente en develop.

- Node 22.23.1. Pasaron 53 pruebas, lint y build. El SQL suelto de permisos de la fase 001 necesita adaptación para la 002.
- El inventario de staging coincide en nombres de tablas y funciones con las tres migraciones. Falta comparar definiciones y validar sesiones independientes.
- Copia cifrada y restauración probadas localmente con datos ficticios. La primera copia real queda para una sesión con Luis. No hay copias programadas.
- Auditoría de Claude recibida. PR 9 en revisión con 59 pruebas correctas, sin fusionar. Pendientes RSVP y simultaneidad. Codex coordina integración, permisos y recuperación. GitHub Pages sigue reservado a la demo.

## Guía de revisión

[Plan de trabajo](ROADMAP.md) · [Inventario de staging](PLAN-SUPABASE.md) · [Copia y restauración](docs/respaldo.md)

[Informe técnico](AUDITORIA-TECNICA.md) · [Informe funcional](AUDITORIA-FUNCIONAL.md) · [Acceso y privacidad](AUDITORIA-SEGURIDAD.md)

El piloto sigue pendiente de recuperación real, aislamiento entre cuentas y validación de los flujos de invitación. No se han autorizado despliegues ni cambios en la base remota.

## Continuidad después de integrar el PR 10

Base compartida a41204c. El [PR 13](https://github.com/lunabnf/app-bodas-2/pull/13) reúne el 9 y las pruebas adaptadas del 7, con 80 pruebas locales. La rama codex/guardado-invitados aborda el bloqueo simultáneo de chat y RSVP, con 56 pruebas locales. Aplicando ambos cambios en una copia independiente pasan 83 pruebas, lint y build. El SQL nuevo se probó solo con PGlite. Siguiente paso: revisar ambos PR antes de integrarlos y verificar dos sesiones independientes en staging con Luis. No fusionar por duplicado los PR 7 y 9.
