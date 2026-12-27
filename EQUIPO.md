# App Bodas · Guía de trabajo

[Demo conjunta](https://lunabnf.github.io/app-bodas-2/) · [Tareas](https://github.com/lunabnf/app-bodas-2/issues) · [Revisiones](https://github.com/lunabnf/app-bodas-2/pulls) · [Comprobaciones](https://github.com/lunabnf/app-bodas-2/actions)

Luis decide las prioridades y aprueba el paso a producción. Codex integra y revisa los cambios de acceso, datos y despliegue. Claude empieza por las pruebas de invitaciones y RSVP de la [tarea 5](https://github.com/lunabnf/app-bodas-2/issues/5).

1. Leer AGENTS.md y ESTADO-ACTUAL.md. Consultar las tareas y PR abiertas. Reservar en una tarea los archivos, responsable y alcance antes de editar. Si coinciden con otra tarea, acordar el reparto allí.
2. Actualizar las referencias con git fetch origin. Crear una rama nueva desde origin/develop con prefijo claude/ o codex/ y usar un directorio de trabajo independiente. No reutilizar las ramas de las PR 3 y 4.
3. Ejecutar npm ci con Node 22 actualizado. Comprobar npm test, npm run lint y npm run build. Usar solo datos ficticios. No subir secretos, registros privados ni ficheros de entorno.
4. Abrir PR hacia develop con la tarea, cambios, riesgos y comprobaciones. Actualizar la tarea con el enlace y dejarla en revisión. Coordinar cambios de alcance en la tarea. Codex verifica compatibilidad antes de integrar.
5. Cada push a develop que supera la CI actualiza GitHub Pages. Revisar la demo antes de proponer un pase a main. Luis autoriza producción y migraciones reales por separado.

La demo publicada es pública y no contiene claves de Supabase. Para ver el panel de prueba completo, usar npm run dev en localhost y abrir /w/demo/admin sin conectar Supabase. Las sesiones de trabajo se coordinan por GitHub al consultar las tareas, sin sincronización automática de chats.

## Documentación compartida entre Claude y Codex

Al iniciar cada tarea, consultar [Estado actual](ESTADO-ACTUAL.md), [Roadmap](ROADMAP.md) y los PR de documentación pendientes hacia develop. Mientras se revisa la primera consolidación, la versión compartida está en [codex/develop-respaldo-local](https://github.com/lunabnf/app-bodas-2/tree/codex/develop-respaldo-local).

Al cerrar una entrega, actualizar los documentos afectados en la rama de trabajo y registrar la versión analizada, las pruebas realizadas, los riesgos y el siguiente paso. Distinguir resultados locales, cambios en revisión y cambios desplegados. Cuando coincidan varias tareas, Codex consolida los informes de Claude en el roadmap para evitar ediciones simultáneas.

Guardar los cambios en un commit y publicar la rama en GitHub. Verificar que la referencia remota coincide con el commit local y enlazar el PR hacia develop. Si falla la publicación, indicar qué quedó solo en local. Excluir credenciales, datos personales, registros privados, archivos de entorno y copias de seguridad. Publicar documentación no autoriza fusionar cambios ni desplegar.
