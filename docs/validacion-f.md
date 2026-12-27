# F · Alta, publicación y sesiones

Base de revisión develop a41204c. Integración local 9bc5c72 con los PR #12 (24ccf4a), #16 (127ac68), #19 (f76d1ad) y cambios locales de RSVP, simultaneidad, privacidad y permisos. La integración no modifica develop. La propuesta F se revisa por separado. Tras la revisión visual se aclaró el texto del botón desactivado en la demo.

- Chrome aislado con datos de demostración. Sin desbordamiento horizontal a 375 y 1280 px en alojamientos, desplazamientos, archivos, programa, mesas de administración e invitados, lista de invitados y alta. A 375 px se comprobó el menú abierto, el QR ficticio, el bloqueo del alta y el buscador corregido. La carpeta de archivos estaba vacía. Falta descargar en un móvil real.
- Alta asistida. La demo no crea bodas. El envío simultáneo se bloquea y se conservan los campos si falla. No hay registro nuevo ni cambios de plan.
- Invitados. Se consulta el estado de publicación al entrar, recuperar el foco y abrir un QR. Solo se muestra para bodas activas o la demo local. No se amplían permisos. Pausar una boda no retira copias de un QR ya distribuido.
- Sesiones. Al recuperar el foco o recibir una renovación de la misma identidad se consulta Auth y el permiso actual. Se conserva el formulario si coinciden usuario, rol y boda. Un fallo de verificación puede cerrar el panel y perder cambios sin guardar. El estado local no sustituye los permisos del servidor.
- Node 22. En la copia conjunta pasaron 151 pruebas, lint y build. Las comprobaciones de identidad usan dobles de prueba y la base de permisos usa PGlite. No se modificaron Supabase ni las migraciones.

Antes del piloto, completar A y B con Luis y ejecutar E en staging. Verificar con dos cuentas la creación de un único borrador, publicación autorizada, pausa, revocación y recuperación de foco. Para G probar invitaciones, mesas y reconexión en dos dispositivos con datos ficticios. Revisar la zona horaria del horario de mesas. No usar enlaces locales desde otro teléfono.
