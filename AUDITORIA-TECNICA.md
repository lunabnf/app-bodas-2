# Auditoría técnica de App Bodas

## Revisión vigente · develop 0b8cfae

La validación de develop con Node 22.23.1 supera 19 pruebas de Vitest, 15 de autenticación y 19 de persistencia, npm run lint y npm run build. La cifra anterior de 51 ramas pendientes solo describe la versión histórica. Las pruebas de persistencia emplean PGlite. El ensayo de copia en PostgreSQL 17.12 se documenta en [recuperación](docs/respaldo.md).

El archivo supabase/tests/admin_permissions.sql es independiente de npm test. Pasa tras la fase 001 y falla al leer tablas restringidas por 002. Conservar su cobertura histórica y añadir una prueba para las RPC actuales sin relajar permisos.

<details>
<summary>Archivo histórico de 51c2be7 · Las conclusiones siguientes no describen develop</summary>

Base 51c2be7 · Revisión local de código, esquema, compilación y navegación. Las prioridades remiten al [plan de trabajo](ROADMAP.md).

## Comprobaciones reproducibles

| Comprobación | Resultado | Interpretación |
|---|---|---|
| Node 22.14.0 y npm ls --depth=0 | Inventario local disponible, .nvmrc fija 22 | No se consultó un registro de vulnerabilidades ni se actualizaron paquetes |
| npm run build | Pasa con tsc -b y Vite 7.3.6 | strict activo en tsconfig.app.json. Compilar no valida los permisos ni la persistencia |
| npm run lint | Falla con un error y cero avisos | src/admin/Gestion.tsx línea 67, formatCompactCurrency sin uso. Verificar referencias y quitar la función si procede en un cambio separado |
| Pruebas | package.json carece de script test. Sin archivos *.spec.* o *.test.* localizados | Priorizar pruebas de contexto, permisos, publicación y confirmación duplicada |
| Navegación | 13 destinos locales con datos remotos desactivados | [Resultados y límites](AUDITORIA-FUNCIONAL.md) |

## Arquitectura y deuda por impacto

1. **P0. Selección de la boda.** src/services/eventScopeService.ts prioriza el evento de la sesión y considera contextos de propietario, acceso y ruta. Existe un valor por defecto de demo. Probar dos pestañas con bodas distintas y cierre de sesión. Cada operación remota debe recibir un identificador validado y explícito.
2. **P0. Activación global.** src/services/supabaseConfig.ts crea el cliente con URL y clave. La bandera VITE_ENABLE_SUPABASE_DATA habilita servicios con grados de implementación distintos. Una configuración incompleta deja el modo remoto apagado. En staging debe aparecer un error de configuración antes de usar datos locales.
3. **P1. Lecturas y escrituras.** El único consumidor encontrado de weddingsRepository es WeddingAccess. El repositorio consulta tres tablas. Los servicios de edición siguen una interfaz síncrona. Introducir carga, error y confirmación de guardado por módulo. Comprobar también los efectos secundarios de guardar, como registrar actividad.
4. **P1. Diagnóstico.** supabaseHealthCheck.ts solo se ejecuta en desarrollo local y llama a auth.getSession(). El mensaje de éxito no demuestra acceso a tablas. Añadir una comprobación independiente con datos sintéticos y resultado conocido en staging.
5. **P2. Mantenimiento.** Gestion.tsx tiene 951 líneas, Ajustes.tsx 880 y Presupuesto.tsx 814. Separar validación y persistencia al intervenir en cada flujo. Agenda reutiliza Gestión. Conservar esa reutilización. Revisar la duplicación de redirecciones en App.tsx con pruebas de compatibilidad antes de simplificar.
6. **P2. Rendimiento.** El build separa react-vendor (231,66 kB), supabase-vendor (176,07 kB) e index (121,44 kB), tamaños sin comprimir. Medir carga inicial, interacción y consumo de memoria con fotos y listas largas en un móvil real antes de optimizar. Los tamaños no miden tiempos de usuario.

## Inventario remoto pendiente

El comando `rg -c 'return throwSupabase' src/services` encuentra 51 puntos de retorno explícito en 12 servicios. Son ramas de código, no 51 pantallas ni una estimación de esfuerzo.

| Servicios de src/services | Recuento respectivo |
|---|---|
| weddingSettingsService, programaService | 2, 3 |
| invitadosService, rsvpService, mesasService | 5, 4, 4 |
| alojamientosService, transporteService | 6, 8 |
| musicaService, chatService, fotosService | 5, 5, 3 |
| actividadService, logsService | 3, 3 |

El recuento excluye módulos exclusivamente locales. guestBudgetService, gestionTasksService y ceremonyService usan almacenamiento por evento. ownerEventsService y pricingContentService mantienen datos de plataforma en el navegador. Archivos.tsx usa estado React y URL temporales para los documentos añadidos. Revisar esos casos por separado al migrar.

</details>
