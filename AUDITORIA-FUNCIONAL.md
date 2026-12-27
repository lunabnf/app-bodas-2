# Auditoría funcional, móvil y comercial

## Revisión vigente · develop 0b8cfae

Claude está revisando develop de forma independiente. La navegación móvil registrada debajo corresponde a la rama anterior. En develop, LegacyInvitationRedirect conserva el token y eventPersistenceService centraliza la lectura remota. Hay pruebas locales de RSVP, acompañantes, mesas, recarga y separación de bodas. Queda validar los recorridos completos con usuarios de staging. Consultar el [plan actualizado](ROADMAP.md) antes de asignar trabajo.

<details>
<summary>Archivo histórico de 51c2be7 · Las conclusiones siguientes no describen develop</summary>

Base 51c2be7. «Vista» indica que se abrió la pantalla local. «Código» indica revisión estática. Ninguna de las dos acredita que el flujo completo se guarde y esté disponible en otro dispositivo.

## Navegación observada

Vite local, sin cliente Supabase configurado, bandera general de acceso admin desactivada, ventana de 390 × 844. Se usaron rutas directas sin enviar formularios, comprar, subir archivos ni iniciar sesión con credenciales.

| Destinos | Resultado visible |
|---|---|
| /, /pricing, /crear-boda, /buscar-boda | Portada, planes, alta con plan seleccionado y búsqueda por nombre, slug o referencia |
| /w/demo, /w/demo/programa, /w/demo/mi-resumen | Cabecera de boda y contenido de inicio, programa y resumen |
| /w/demo/rsvp | Aviso de desarrollo sin identificación, opciones de asistencia y ausencia y campo de nota |
| /w/demo/contacto | Solo el texto «Contacto» bajo la cabecera |
| /w/demo/admin, /w/demo/admin/invitados, /w/demo/admin/mesas | Se abrió el panel local con su cabecera común. Pendiente comprobar las acciones específicas |
| /backoffice | Redirigió a /backoffice/login y mostró el acceso interno |

Los 13 destinos midieron 390 px de ancho de documento en la muestra inicial. En RSVP se distinguen título, aviso y opciones apiladas. El menú compacto deja espacio al formulario. Falta comprobar apertura y cierre con teclado, foco tras errores, contraste, lector de pantalla, zoom, nombres largos y desplazamiento dentro de tablas. Repetir a 320 px y en dispositivos reales. La portada también mostró navegación en escritorio.

## Inventario por flujo

| Área | Evidencia y límite | Prueba de aceptación pendiente |
|---|---|---|
| Marketing y demo | Vistas comerciales y ruta /demo en App.tsx | Recorrer enlaces hasta alta sin arrastrar datos demo |
| Registro y planes | CreateEvent llama a createOwnerEvent local. pricingContentService guarda contenido local | Crear una sola boda por alta, comprobar titularidad, plan y recuperación en otro navegador |
| Acceso | Vista de búsqueda y código de WeddingAccess | Distinguir boda activa, pausada, inexistente y fallo de red |
| Inicio, cuenta atrás y resumen | Home y MiResumen visibles, CountdownPage en rutas | Verificar fecha, zona horaria, módulos publicados y resumen propio |
| Ajustes y programa | Vista pública y editores registrados. Persistencia remota pendiente | Editar, publicar, recargar en otra sesión y ocultar un módulo incluso por enlace directo |
| Invitados y acompañantes | Panel visible e invitationWorkflowService con vínculos entre invitados | Alta, edición y baja sin acompañantes huérfanos ni doble cómputo |
| RSVP | Vista en modo desarrollo y rsvpService local | Titular y acompañante, aceptación, rechazo, cambio y reintento sin duplicados |
| Mesas y ceremonia | Panel de mesas y diseño local en ceremonyService | Comprobar aforo, traslado, ausencia y asiento único por persona |
| Alojamientos y desplazamientos | Rutas públicas y de administración, servicios con ramas remotas pendientes | Publicar oferta, solicitar plaza, cancelar y reconciliar recuentos |
| Música, chat y fotos | Código para propuestas, votos, salas, mensajes y fotos | Dos sesiones, moderación, borrado y restricciones de publicación |
| Gestión, checklist, agenda y presupuesto | Gestión local, agenda reutilizada y cálculos en guestBudgetService | Cambiar asistencia y cotejar cantidades, tareas y gastos tras recarga |
| Archivos, actividad y logs | Documentos temporales y registros locales | Recuperar archivos desde otro dispositivo y atribuir acciones al usuario y boda correctos |
| Contacto | Pantalla sin acción útil | Ofrecer canal válido o retirar su enlace manteniendo la ruta |
| Backoffice | Acceso visto. Dashboard como índice de /backoffice, marketing, precios, bodas, contenido y ajustes en código | Validar con propietario. /backoffice/dashboard figura en AGENTS.md pero no hay ruta explícita en App.tsx |

## Compatibilidad y lanzamiento

- App.tsx líneas 204 y 217 dirige enlaces antiguos a una cadena que contiene literalmente `:token`. Verificar con una invitación sintética que el identificador llega intacto. Los alias /app/eventos/:eventId apuntan a demo y omiten el evento. Mantener las URL y resolver el destino correcto antes de distribuir enlaces.
- No se acreditó un circuito de cobro, renovación, cancelación ni aplicación de límites por plan. Definir qué incluye cada plan, cómo vence y quién puede reactivarlo. Validar alta, pago rechazado, reintento y baja en entorno de prueba antes de vender.
- Para el piloto, ofrecer solo módulos validados. Revisar estados sin invitados, sin programa, sin conexión, guardado fallido y sesión caducada. Cada pantalla debe indicar qué pasó y permitir recuperar el trabajo sin duplicar operaciones.

</details>
