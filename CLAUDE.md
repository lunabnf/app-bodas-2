# App Bodas · Continuar el trabajo con Claude Code

Luis puede cambiar de asistente a mitad de una tarea. No hace falta recuperar el chat anterior. GitHub conserva las decisiones y el trabajo publicado. Responde a Luis en español.

## Al empezar o retomar

1. Lee [AGENTS.md](AGENTS.md), [EQUIPO.md](EQUIPO.md), [ESTADO-ACTUAL.md](ESTADO-ACTUAL.md) y [ROADMAP.md](ROADMAP.md). Consulta las [tareas](https://github.com/lunabnf/app-bodas-2/issues) y los [PR abiertos](https://github.com/lunabnf/app-bodas-2/pulls), incluidos los borradores. Comprueba qué cambió desde el último informe.
2. Ejecuta `git status -sb`, `git worktree list` y `git fetch origin`. Si falta esta documentación en develop y el [PR 10](https://github.com/lunabnf/app-bodas-2/pull/10) sigue abierto, consulta sus archivos desde GitHub o con `git show origin/codex/develop-respaldo-local:ROADMAP.md`. Usa la rama de documentación solo como referencia.
3. Identifica la última entrega, rama, commit, pruebas y siguiente paso. Si Luis delega una continuación concreta, retoma esa tarea sin duplicar el trabajo ya publicado. Si hay un PR en curso, revisa su último commit y los comentarios antes de editar. No sobrescribas trabajo local ni uses el mismo directorio que otro agente.
4. Para tareas nuevas usa una rama claude/ desde origin/develop en un directorio independiente. Coordina el alcance según EQUIPO.md. Si Luis solo dice «continúa», empieza por la primera tarea libre asignada a Claude en el roadmap. Si Codex está ausente, puedes avanzar en diagnóstico y pruebas locales de los bloqueos pendientes. Deja los cambios de arquitectura para revisión.

## Reparto y decisiones vigentes al preparar el relevo

- Claude lleva alojamientos, transporte y archivos. Primero reproduce la edición de un alojamiento y prueba que actualizar por ID conserva un solo registro al recargar. Después aborda ida y vuelta sin perder el perfil, ocupación, edición y baja de trayectos. Para fotos y archivos verifica apertura y descarga en Chromium y liberación de URL temporales. Trabaja por entregas pequeñas con pruebas de regresión. Si una corrección exige SQL o persistencia general, documenta la dependencia para Codex.
- Codex coordina integración, autenticación, permisos, base de datos, simultaneidad, alta y publicación de bodas. Para el reparto detallado consulta la [auditoría funcional](AUDITORIA-FUNCIONAL.md). Las secciones históricas de 51c2be7 describen una rama antigua.
- Referencia inicial de develop 0b8cfae, 53 pruebas correctas. [PR 9](https://github.com/lunabnf/app-bodas-2/pull/9) en 9499cee, 59 pruebas correctas en copia aislada. Revisar su estado actual antes de continuar. El [PR 7](https://github.com/lunabnf/app-bodas-2/pull/7) se solapa y contiene una expectativa obsoleta. Un sí sin asistentes debe mostrar un error sin guardar ni rechazar. Si solo asisten menores, el titular conserva acceso y debe liberar su plaza y capitanía. No reintentar un guardado con datos obsoletos.
- Mantener separados demo, bodas reales y backoffice. Conservar rutas y TypeScript estricto. Revisar [seguridad](AUDITORIA-SEGURIDAD.md), [arquitectura](AUDITORIA-TECNICA.md), [staging](PLAN-SUPABASE.md) y [copias](docs/respaldo.md) según corresponda. La primera copia real queda para hacerla con Luis.

## Límites y entrega

Presupuesto de 0 €. No activar suscripciones, pruebas de pago ni servicios facturables. Usar datos ficticios. Sin autorización expresa de Luis, no escribir en Supabase remoto, ejecutar migraciones reales, fusionar PR ni desplegar. Un push a develop puede publicar la demo. No subir secretos, datos de invitados, enlaces de invitación, entornos, claves ni copias.

Usa Node 22 actualizado y el lockfile. Ejecuta `npm test`, `npm run lint` y `npm run build`. Informa de los fallos y distingue pruebas locales de pruebas en staging. Antes de cambiar de asistente o terminar un bloque, deja un punto de continuidad en GitHub con estos datos:

- Tarea, responsable, rama, commit y enlace al PR en borrador hacia develop.
- Cambios realizados, archivos afectados y decisiones tomadas.
- Pruebas ejecutadas, resultados y límites de la validación.
- Riesgos, bloqueos y siguiente acción concreta.

Actualiza la documentación afectada en la rama de trabajo y verifica que el commit publicado coincide con el local. Si el mismo documento está reservado por otro agente, deja la actualización en el PR para consolidarla sin pisar cambios. Si no puedes publicar, indica a Luis qué queda solo en local. No des por compartidos mensajes privados ni archivos sin publicar.
