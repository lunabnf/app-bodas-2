# F · Alta, publicación y sesiones

Base de revisión develop a41204c. Integración local 9bc5c72 con los PR #12 (24ccf4a), #16 (127ac68), #19 (f76d1ad) y cambios locales de RSVP, simultaneidad, privacidad y permisos. La integración no modifica develop. La propuesta F se revisa por separado. Tras la revisión visual se aclaró el texto del botón desactivado en la demo.

- Chrome aislado con datos de demostración. Sin desbordamiento horizontal a 375 y 1280 px en alojamientos, desplazamientos, archivos, programa, mesas de administración e invitados, lista de invitados y alta. A 375 px se comprobó el menú abierto, el QR ficticio, el bloqueo del alta y el buscador corregido. La carpeta de archivos estaba vacía. Falta descargar en un móvil real.
- Alta asistida. La demo no crea bodas. El envío simultáneo se bloquea y se conservan los campos si falla. No hay registro nuevo ni cambios de plan.
- Invitados. Se consulta el estado de publicación al entrar, recuperar el foco y abrir un QR. Solo se muestra para bodas activas o la demo local. No se amplían permisos. Pausar una boda no retira copias de un QR ya distribuido.
- Sesiones. Al recuperar el foco o recibir una renovación de la misma identidad se consulta Auth y el permiso actual. Se conserva el formulario si coinciden usuario, rol y boda. Un fallo de verificación puede cerrar el panel y perder cambios sin guardar. El estado local no sustituye los permisos del servidor.
- Node 22. En la copia conjunta pasaron 151 pruebas, lint y build. Las comprobaciones de identidad usan dobles de prueba y la base de permisos usa PGlite. No se modificaron Supabase ni las migraciones.

Antes del piloto, completar A y B con Luis y ejecutar E en staging. Verificar con dos cuentas la creación de un único borrador, publicación autorizada, pausa, revocación y recuperación de foco. Para G probar invitaciones, mesas y reconexión en dos dispositivos con datos ficticios. Revisar la zona horaria del horario de mesas. No usar enlaces locales desde otro teléfono.

## Relevo Claude → Codex · 28 de diciembre de 2026

Base `1112b9e` (PR #26 integrado). [Tarea de Codex #33](https://github.com/lunabnf/app-bodas-2/issues/33). Propuesta en `codex/rsvp-identidad-rechazo`, **no integrada** en develop.

- El formulario RSVP conserva los tokens de adultos y menores al cargar y después de confirmar. Se verifica pertenencia, rol, tipo y unicidad antes de reutilizarlos. Cambiar el nombre conserva la ficha, el enlace y su asignación; «Sustituir por otra persona» crea otra ficha y cancela la anterior. Al recargar, el titular ve el nombre que haya corregido el acompañante, sin conceder a este escritura sobre la invitación. Formularios antiguos sin IDs conservan la coincidencia por nombre; no se reparan automáticamente registros históricos.
- Una respuesta negativa queda `rechazada` tanto en la invitación como en RSVP, incluso tras confirmar. Se liberan mesa y capitanía y se conserva la reapertura autorizada.
- Cinco casos fallaban antes del arreglo. Tras incorporar las pruebas de servicio, componente y PGlite (incluidas las dos sesiones del titular y acompañante), pasan **168 pruebas**, lint y build con Node 22.23.1. No se modifican SQL ni rutas. Las pruebas PGlite no sustituyen Supabase Auth/PostgREST reales.
- Se ha comprobado una copia temporal que combina esta propuesta con [#27](https://github.com/lunabnf/app-bodas-2/pull/27), [#30](https://github.com/lunabnf/app-bodas-2/pull/30) y [#32](https://github.com/lunabnf/app-bodas-2/pull/32), que incluye [#29](https://github.com/lunabnf/app-bodas-2/pull/29). Los parches no chocan; **192 pruebas**, lint y build pasan en conjunto. Siguen en borrador; integrar #29 antes de #32. La revisión de contacto debe confirmar que su visibilidad pública es la deseada. No se han probado móviles físicos ni datos reales.
- El aforo y las plazas reales de transporte requieren revisión del SQL de la proyección pública y de la operación de guardado, con pruebas simultáneas; tratarlo en un bloque independiente de permisos/staging (#6, #11). Revisar manualmente las distancias y precios previos al #32, sin corregir valores por inferencia.

Siguiente paso: revisión y autorización de Luis para consolidar los PR en develop; completar A/B/E con Luis y el bloque de aforo antes del piloto real.
