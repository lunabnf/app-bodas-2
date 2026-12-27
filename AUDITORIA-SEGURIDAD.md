# Acceso, aislamiento y privacidad

## Revisión vigente · develop 0b8cfae

S1 y S4 cambiaron en develop. La identidad administrativa se valida con Supabase Auth y get_admin_access. WeddingAccess deja la boda sin resolver ante un fallo de red. Para S3 existen migraciones de permisos y persistencia y se revisó el [inventario remoto](PLAN-SUPABASE.md). Falta verificar las condiciones efectivas con sesiones independientes.

S2 requiere decisión de producto. can_manage_wedding incluye al administrador de plataforma. La matriz histórica propone mayor separación. S5 sigue pendiente porque App.tsx entrega ruta y consulta a trackRouteView. Revisar privacidad de enlaces antes del piloto.

<details>
<summary>Archivo histórico de 51c2be7 · Las conclusiones siguientes no describen develop</summary>

Base 51c2be7. Revisión defensiva del repositorio y navegación local. No se consultaron cuentas, permisos efectivos, registros ni datos de staging o producción. La ausencia de una política en Git no demuestra exposición remota. No se ha certificado el cumplimiento legal.

## Hallazgos que bloquean el uso de datos reales

| ID | Evidencia local | Riesgo y condición de cierre |
|---|---|---|
| S1 | src/services/ownerEventsService.ts persiste adminPassword, aplica valores predeterminados y compara localmente. src/store/useAuth.ts restaura roles del navegador | Limitar el mecanismo a datos ficticios. Usar identidad remota, pertenencia verificada y revocación. Excluir estas contraseñas de cualquier importación |
| S2 | src/App.tsx líneas 72–91 permite al superadmin abrir el panel de boda. El admin ordinario requiere coincidencia de slug | Separar los permisos del propietario y organizador. Validar en servidor cada operación. El propietario sin pertenencia debe permanecer en backoffice |
| S3 | La única migración crea tres tablas sin políticas ni activación explícita de RLS. weddingsRepository filtra la boda por slug sin condicionar el estado en esa consulta | Inventariar permisos efectivos y versionar las políticas. Probar acceso solo a contenido publicado de bodas activas y denegación entre bodas |
| S4 | WeddingAccess.tsx líneas 52–80 utiliza datos de ejemplo cuando se deshabilita el modo remoto o falla la consulta. eventScopeService mantiene un evento demo por defecto | Una caída de red o una configuración incompleta podría presentar contexto equivocado. Mostrar error recuperable en entornos reales y cancelar operaciones sin boda validada |
| S5 | App.tsx pasa ruta y consulta completas a trackRouteView. backofficeAnalyticsService.ts guarda el campo path en sesiones locales | Un enlace RSVP puede quedar registrado con su token. Guardar nombres de ruta sin parámetros sensibles, revisar registros anteriores y verificar con un identificador ficticio |

## Comportamiento que conviene conservar y comprobar

appEnv.ts exige entorno local, Vite DEV, host local y bandera explícita para la apertura administrativa general. devAccessService.ts permite por separado la boda demo en desarrollo local y abre identificación pública en local. Esta excepción explica lo observado con la bandera apagada. Repetir las pruebas con una compilación de staging y otra de producción, incluyendo bandera accidentalmente activa. Ninguna debe conceder acceso de desarrollo.

PublicWeddingRoute deja continuar a visitantes sin sesión y evalúa RSVP para invitados identificados. Revisar además cada página y la respuesta del servidor. Una pantalla pública puede mostrar información publicada, pero los datos privados requieren una identidad válida.

## Matriz de aceptación propuesta

Usar bodas sintéticas A y B con sesiones independientes. Verificar tanto navegación como resultado persistido y respuesta del servicio. Registrar rol, acción, resultado esperado y observado, sin incluir tokens.

| Identidad | Permitido | Debe quedar denegado |
|---|---|---|
| Visitante | Contenido expresamente público de A activa | Borradores, listas, respuestas privadas, admin y backoffice |
| Invitado A | Módulos abiertos y su invitación según alcance | Otra invitación, boda B privada, paneles y módulos cerrados |
| Admin A | Administrar A | Leer datos privados o editar B, entrar en backoffice |
| Propietario sin membresía | Funciones internas autorizadas | Administración automática de A o B |
| Sesión caducada o revocada | Volver a identificarse | Conservar acceso privado al recargar o guardar |

Repetir tras pausar la boda, despublicar el módulo y cambiar de pestaña. Confirmar ausencia de cambios en B. Antes del piloto definir campos imprescindibles, acceso a notas alimentarias y fotos, plazos de conservación, eliminación, exportación y responsable de incidencias. Mantener fuera del piloto cualquier módulo sin controles verificados.

</details>
