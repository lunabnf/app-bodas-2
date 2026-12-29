# Persistencia e independencia de las bodas

Esta fase se apoya en `20261211_001_admin_auth_permissions.sql`. Conecta los módulos de boda a Supabase: ajustes/apariencia, programa, invitados/invitaciones/RSVP, mesas y ceremonia, alojamientos, transporte y avisos, gestión/checklist/agenda, presupuesto, música/votos, chat, fotos, archivos y actividad. Creación, estado, listado y búsqueda de bodas también consultan el servidor.

## Almacenamiento y permisos

- `EventDataBoundary` resuelve el slug de la ruta antes de montar las pantallas. No reutiliza la boda de una sesión anterior ni asigna datos locales antiguos a la primera boda visitada. Una boda real requiere Supabase; las semillas quedan limitadas a `evt-demo` local.
- `wedding_state` guarda documentos por `wedding_id` y una revisión. Sus tablas no admiten acceso directo de clientes. Los RPC comprueban membresía de administrador, estado de la boda o token UUID de invitación, según la operación.
- Cada acción de interfaz usa `persistEventAction`: todas las modificaciones relacionadas se envían juntas, con la revisión de origen. El servidor bloquea la fila de boda y confirma o rechaza toda la operación. Un conflicto pide recargar; no sobrescribe la otra sesión. Los fallos restauran la caché y muestran un aviso. Si se pierde la respuesta de red, hay que recargar para comprobar si el servidor llegó a confirmar.
- Los invitados reciben una proyección: sus datos de invitación, salas permitidas, información publicada y sus solicitudes. No reciben presupuesto, archivos internos, notas privadas ni tokens de otras invitaciones. Un acompañante no recibe el token del titular. El servidor conserva los registros ajenos al combinar cambios y calcula los asistentes para presupuesto desde el listado completo.
- Un RSVP pendiente permite completar la invitación, pero no participar en chat, fotos o música. La cancelación retira asientos y capitán, recalcula asistentes y bloquea el token. Los enlaces son credenciales: compartir un enlace concede el acceso de ese invitado.
- Las fotos y archivos se guardan como bytes en `app_private.wedding_assets`, ligados a una boda, con máximo 8 MB por archivo. Los documentos contienen referencias, no URLs `blob:` temporales. Las portadas usan datos persistentes dentro de ajustes. La eliminación de metadatos elimina los bytes referenciados en la misma transacción; las subidas fallidas intentan retirar los archivos no referenciados.
- La duplicación de una boda crea un borrador independiente con metadatos básicos; no copia personas, tokens ni archivos. El email de contacto no concede acceso administrativo. Una cuenta autenticada puede crear su boda en plan gratuito; la plataforma gestiona los planes y las membresías adicionales conforme a la fase de autenticación.

## Aplicar en staging

1. Respaldar el esquema y los datos del entorno de pruebas. Confirmar que las migraciones anteriores están aplicadas y revisar las políticas existentes según `auth-permissions.md`.
2. Aplicar `supabase/migrations/20261211_002_event_persistence.sql` desde una conexión administrativa. Copia ajustes/programa existentes a documentos y conserva las tablas anteriores como archivo sin acceso de clientes. No vuelve a importar esas tablas después del cambio.
3. Desplegar este frontend con `VITE_APP_ENV=staging`, `VITE_ENABLE_SUPABASE_DATA=true`, `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` del mismo entorno. No poner claves de servicio en Vite. Publicar frontend y migración de forma coordinada: los clientes anteriores dejan de escribir en las tablas antiguas.
4. Provisionar dos cuentas administradoras, cada una en una boda distinta, y una cuenta de plataforma. Crear invitados desde cada panel y utilizar los enlaces generados en perfiles de navegador diferentes.
5. Guardar y recargar cada módulo; confirmar desde otro navegador. Probar también ediciones simultáneas, cambio de boda durante una subida, token de A usado en B, acompañantes, RSVP negativo, sala restringida, programa/mesas ocultos y descarga de archivos privados. Verificar límites de payload de PostgREST/proxy para archivos de 8 MB.

No se han aplicado migraciones ni desplegado cambios en un Supabase real desde esta entrega. Las pruebas locales no sustituyen esa comprobación con Auth y PostgREST reales.

## Datos de navegadores anteriores

No se borran ni importan automáticamente los datos antiguos de `localStorage`. Antes del despliegue, exportarlos desde el navegador que los contiene y asignarlos explícitamente a su boda correspondiente en un proceso de migración revisado. No copiar claves globales o con IDs antiguos a bodas nuevas sin verificar su procedencia. Los archivos que solo tenían una URL `blob:` deben volver a subirse desde el original. Esta entrega no incluye un importador automático de datos locales ambiguos.

## Pruebas y límites

- `npm run test:persistence`: PostgreSQL embebido PGlite, migraciones reales, roles anon/authenticated y servicios TypeScript reales. Cubre separación entre bodas e invitados, persistencia al recargar, CAS/rollback, cambios de ruta, RSVP y cancelación, chat, música/votos, solicitudes, fotos/archivos, altas, migración de datos previos y rechazo de valores malformados.
- `npm run test:auth`: 15 regresiones de autenticación, aislamiento del acceso demo e identificadores seguros.
- `npm run build`: TypeScript y bundle de producción.
- `npm run lint`: análisis estático de todo el proyecto, sin errores en la integración.

PGlite es una dependencia exclusivamente de desarrollo. El stub `auth.uid()` en las pruebas representa el usuario validado por Supabase; no simula el transporte HTTP, JWT ni su configuración desplegada. El antiguo SQL `supabase/tests/admin_permissions.sql` comprueba exclusivamente la fase 001; la suite nueva comprueba el esquema combinado.

La revisión es por boda, no por fila: las escrituras simultáneas requieren resolver el conflicto recargando. El chat consulta mensajes cada cinco segundos y no adelanta la revisión de formularios abiertos; puede pedir recargar antes de enviar si otra sesión escribió. Las colecciones tienen un límite de 10.000 elementos y cada cambio JSON de 8 MB. Este almacenamiento agregado permite guardar RSVP y sus efectos de forma atómica; para grandes volúmenes habrá que pasar chat y archivos a servicios paginados/Storage sin debilitar las mismas reglas de acceso. Las subidas interrumpidas antes de confirmar pueden dejar bytes huérfanos; deben limpiarse mediante un mantenimiento administrativo con margen temporal y comprobación de referencias.

Las preferencias visuales de paneles y la telemetría local de marketing no contienen los documentos compartidos de una boda. El CMS global de marketing/precios sigue siendo una función de plataforma fuera de esta migración de módulos de boda.


## Verificación de seguridad y dos bodas — 16 de diciembre de 2026

- Dependencias corregidas en `package-lock.json` dentro de los rangos existentes, sin `--force` ni dependencias nuevas. La auditoría npm posterior a la actualización devuelve cero vulnerabilidades conocidas; no equivale a certificar toda la aplicación.
- Build, lint y 32 pruebas pasan (15 de acceso y 17 de persistencia).
- La prueba ampliada carga dos bodas con sus 24 documentos, datos distintos e identificadores de filas repetidos entre bodas. Vacía la caché y alterna entre ambas; verifica los documentos guardados y las lecturas mediante los servicios de la aplicación, incluidas fotos y archivos.
- Comprueba en ambos sentidos que los administradores y los tokens invitados no pueden leer, escribir ni descargar datos de la otra boda. Eliminar un archivo de una boda conserva el archivo con el mismo identificador local en la otra.
- Esta verificación usa PostgreSQL embebido con las migraciones reales. La comprobación de Supabase staging sigue pendiente de una conexión autorizada al proyecto; no se ha aplicado ninguna migración remota en esta revisión.


### Fiabilidad de formularios — 17 de diciembre de 2026

- Las altas de invitados empiezan pendientes de RSVP, también después de recargar; la prueba de creación/cancelación comprueba este estado.
- Recalcular el presupuesto actualiza los datos derivados sin reemplazar el borrador.
- Programa, Presupuesto y Ajustes avisan de cambios sin guardar al navegar y solicitan el aviso nativo al cerrar o recargar. RouterProvider habilita el bloqueo manteniendo las rutas y guards existentes.
- Verificación: build y lint correctos; 15 pruebas de autenticación y 17 de persistencia correctas.
- Prueba de interfaz con Chrome headless y perfil temporal vacío, exclusivamente en localhost: cancelar la salida conserva Programa; guardar permite navegar; recalcular conserva el concepto editado; descartar permite navegar; Escape conserva Ajustes; guardar Ajustes persiste tras recargar. Sin errores JavaScript observados. La herramienta de navegador se instaló fuera del proyecto, sin añadir dependencias.
- Estas comprobaciones son locales. No equivalen a desplegar ni validar la migración en staging.


### Archivos en operaciones pendientes — 17 de diciembre de 2026

- Reproducido: una descarga iniciada en A podía devolver su resultado después de abrir B. La nueva prueba falló antes de corregirlo.
- Las descargas ahora descartan el resultado si cambia la boda o el contexto de acceso, incluida la salida de administrador hacia la vista pública de la misma boda.
- La lectura previa a subir un archivo se cancela al cambiar de contexto. La galería usa esa misma lectura y el límite de 8 MB; un lote de fotos deja de procesarse si cambia la boda.
- Fotos y Archivos ignoran respuestas de cargas iniciales después de desmontarse. La galería muestra los errores de descarga.
- Verificación: 19 pruebas de persistencia y 15 de autenticación; build y lint correctos. Chrome con perfil temporal: subir un archivo sintético y recargar conserva el archivo, sin errores JavaScript.
- Validación local con SQL real en PGlite; staging continúa pendiente.

### Guardados simultáneos de invitados · rama codex/guardado-invitados

Ante un conflicto de revisión confirmado por el servidor, se vuelve a leer la misma boda con el mismo token. Se permite un único reintento para añadir un mensaje nuevo con su ID original o para guardar un RSVP cuando los invitados de ese grupo, su invitación y su respuesta siguen intactos. Se envían solo los documentos necesarios. El servidor recalcula presupuesto y mesas. No se repite la acción de la interfaz.

Si cambia la identidad, se edita la misma invitación o hay otro conflicto, se informa del problema sin sobrescribir la respuesta remota. Los administradores, los archivos y los fallos de red ambiguos no se reintentan automáticamente. Se mantiene la revisión global por boda. Validación local con PGlite. Falta repetir con sesiones reales de staging.

### Aforo de transporte en el servidor · rama claude/supabase-aforo-transporte

`supabase/migrations/20261229100000_transport_capacity.sql` añade la comprobación a `save_wedding_state`. Requiere la 002 y es independiente de `20261227_001`. No modifica datos guardados ni permisos. Está probada en local y **no se ha aplicado en staging**.

- Un invitado no puede aumentar la ocupación de un trayecto por encima de `plazasDisponibles`, ni reservar en uno que no esté activo. Siempre puede mantener o liberar plazas. Los novios sí pueden asignar por encima del aforo y el panel lo avisa.
- `plazasOcupadas` la calcula el servidor en cada guardado, así que cada invitado ve el total sin recibir las reservas de los demás. En datos anteriores se actualiza con el primer guardado de la boda.
- Al rechazar o cancelar una invitación se borran sus reservas y se liberan las plazas. El perfil de transporte se conserva. Si después vuelve a confirmar, debe reservar de nuevo.
- `save_wedding_state` bloquea la fila de la boda. La segunda solicitud simultánea recibe un conflicto. La aplicación recarga y reintenta una vez solo si las solicitudes propias no han cambiado, y el servidor vuelve a comprobar el aforo.

Pruebas: `npm run test:persistence` y, con PostgreSQL instalado, `scripts/probar-aforo-simultaneo.sh` abre dos conexiones reales contra un servidor temporal. Reversión: `supabase/rollback/20261229100000_transport_capacity.sql`, que restaura la función de la 002.

**Antes de aplicar en staging:** `20261211_001` y `20261211_002` comparten el prefijo `20261211`, que Supabase CLI usa como versión única. `supabase db push` no puede registrar las dos. Hay que decidir con la copia delante cómo se registra el historial y no renombrarlas a ciegas.
