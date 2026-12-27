# Auditoría funcional, móvil y comercial

## Revisión vigente · develop 0b8cfae

Claude revisó develop 0b8cfae. Codex contrastó el informe con los servicios, la migración 002 y los [PR 9](https://github.com/lunabnf/app-bodas-2/pull/9) y [PR 7](https://github.com/lunabnf/app-bodas-2/pull/7). El código de los PR aún no forma parte de develop. El recorrido móvil de Claude a 375 px y las 13 vistas históricas son muestras distintas. Falta validar en staging con identidades independientes.

### Entrega de integración RSVP en revisión

Rama codex/rsvp-integracion sobre a41204c. Incluye el PR 9, las pruebas útiles del 7 y la validación del titular en el servicio. Se sustituyó la expectativa de rechazo con cero personas y se convirtió el fallo esperado del acompañante en una prueba obligatoria. El componente se prueba al seleccionar Sí en la demo. La migración 20261227_001 conserva el acceso del titular ausente y libera mesa, capitanía y asiento de ceremonia en el siguiente RSVP. No corrige retroactivamente registros existentes. Se reprodujeron ambos fallos antes de corregirlos. Pasan 80 pruebas locales, lint y build. SQL probado solo en PGlite. La revisión inicial siguiente corresponde a las ramas originales.

### Bloqueos del piloto

1. **RSVP afirmativo con cero asistentes.** El PR 9 exige al menos una persona y reserva el rechazo para una respuesta negativa. Falta automatizar el estado inicial del formulario. Comprobar que añadir una nota con cero asistentes conserva el enlace y no escribe.
2. **Guardados simultáneos.** save_wedding_state usa una revisión por boda y rechaza revisiones antiguas con 40001. eventPersistenceService restaura la instantánea anterior. Conservar los campos del formulario. Ante conflicto confirmado, releer con la misma identidad y boda. Reaplicar una vez solo operaciones independientes, como añadir un mensaje con identificador estable y sin duplicados. Si cambió la propia invitación, mostrar diferencias y pedir confirmación. No reenviar un documento antiguo ni reintentar a ciegas una respuesta de red incierta. Probar dos sesiones, otro invitado, edición de la misma invitación y cambio de boda.

### Decisión de integración

En una copia independiente de 9499cee pasaron 24 pruebas Vitest, 15 de Auth y 20 de persistencia, lint y build. El PR 9 corrige además la identidad del titular cuando solo asisten niños, la baja de acompañantes y la reapertura con el mismo enlace. Revisar la reactivación de enlaces previamente cancelados. Los titulares ya convertidos en menores requieren revisión individual.

La migración 002 conserva mesa y capitanía si el titular figura confirmado aunque personaEstado sea cancelada. Preparar una migración nueva que libere plaza, capitanía y asignación de ceremonia sin revocar el acceso del titular. Verificar aforo y presupuesto tras recargar en PGlite. No aplicar SQL remoto. Mantener el PR 9 en borrador hasta validar el caso integrado.

Git detecta conflicto en invitationWorkflowService.test.ts. Al ejecutar los tests del PR 7 en paralelo a los del 9 en una copia temporal, falla la expectativa antigua de convertir un sí vacío en rechazo. Conservar casos únicos del 7, cambiar esa expectativa por validación sin escritura y revisar el caso marcado como fallo esperado antes de cerrar el PR antiguo.

### Nueve hallazgos P1 de Claude

| Área | Responsable y aceptación |
|---|---|
| Alta de pareja | Codex. Alta asistida visible hasta definir registro y primera membresía |
| Publicación | Codex. Mostrar borrador, impedir compartir enlaces inactivos y mantener activación autorizada |
| Solo menores | PR 9 y Codex. Titular conserva acceso y no ocupa plaza |
| Baja de acompañante | PR 9. Reenviar sin referencias obsoletas ni asientos residuales |
| Reapertura | PR 9. Confirmar cancelación y verificar quién recupera acceso |
| Alojamiento | Claude. Editar por ID sin duplicar, recargar y verificar |
| Transporte | Claude. Conservar ambos trayectos y perfil, calcular ocupación y validar bajas y edición |
| Retorno a pestaña | Codex. Revalidar permisos sin desmontar formularios si la identidad sigue vigente |
| Fotos y archivos | Claude. Abrir en Chromium, descargar documentos y liberar URLs temporales |

### Cola de revisión de Claude

P2 · Menú móvil sin Mesas, Fotos y Chat, foco del panel cerrado, etiquetas de formularios, publicación de eventos vacíos, visibilidad y zona horaria de mesas, capitán y asignación real desde Invitados, identidad al renombrar acompañantes, rechazo posterior a confirmación, precios fijos del resumen, guardado por pulsación y ajustes visuales sin efecto.

P3 · Contacto, vuelta desde 404, ajustes internos, etiqueta de orden del programa y fecha de demo. Reproducir antes de editar. Añadir cobertura de componentes, teclado y recorrido móvil completo.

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
