# Plan hasta la primera boda piloto

Demo conjunta sobre develop 8eb13d6 con d805e6d y 231b373. [Validación de Pages](docs/demo-pages.md). Mantener main y producción separadas. Coste previsto de esta fase: 0 €. [Estado](ESTADO-ACTUAL.md) · [Staging](PLAN-SUPABASE.md) · [Copias](docs/respaldo.md)

| Prioridad | Responsable | Estado | Entrega y criterio de cierre |
|---|---|---|---|
| RSVP · P0 | Codex | Demo integrada; corrección adicional en revisión | #33 conserva identidad al renombrar y estado de rechazo. [Validación conjunta](docs/validacion-f.md). Revisar la migración 20261227_001 antes del despliegue. No aplicar en staging todavía |
| Aforo de transporte · P0 | Codex | Pendiente de SQL y pruebas de servidor | Mostrar plazas disponibles sin exponer reservas privadas, rechazar excesos de capacidad (incluida concurrencia). No aplicar SQL remoto sin autorización |
| Simultaneidad · P0 | Codex | Pruebas locales superadas | Dos sesiones guardan sin perder datos, duplicar mensajes ni sobrescribir una respuesta posterior |
| A · P0 | Codex | Inventario hecho, comparación exacta pendiente | Comparar definiciones SQL y permisos con Git a partir de una copia verificada. Registrar discrepancias antes de aplicar cambios |
| B · P0 | Codex y Luis | Ensayo sintético superado | Crear juntos primera copia de staging, preservar la clave por separado y comprobar recuperación y dependencias de Auth |
| C · P0 | Codex | Integrado | Analítica por pantalla sin identificadores, tokens ni consultas. Limpieza del historial local al leerlo. Validar en demo |
| D · P0 | Codex | Validada en local | npm run test:persistence ejecuta admin_permissions.sql sobre el modelo 002. Mantener el ensayo real para E |
| E · P0 | Codex y Luis | Pendiente de A, B y D | Validar dos bodas y cuentas independientes en staging. Acordar alcance del propietario, comprobar revocación y separación de paneles |
| F · P1 | Claude y Codex | Integrado para la demo | [Reparto de los nueve P1](AUDITORIA-FUNCIONAL.md). [Resultados del alta, publicación, sesiones y revisiones de Claude](docs/validacion-f.md). Pendientes cuentas reales y dos dispositivos |
| G · P1 | Codex | Pendiente de C, E y F | Ensayar publicación, invitación, RSVP, mesas y recuperación tras desconexión desde dos dispositivos |
| H · P2 | Equipo | Posterior al núcleo | Validar logística, presupuesto, ceremonia, actividad, música, chat y archivos antes de ofrecer cada módulo |
| I · P3 | Luis y equipo | Antes de vender | Definir planes, límites, soporte y requisitos comerciales. No activar cobros en esta fase |

## Siguiente trabajo sin acceso a datos reales

En la integración de Pages se probaron RSVP (#13), simultaneidad (#14) y privacidad (#17). La primera copia real (B) queda pendiente de Luis. Para F, revisar el doble envío del alta, publicación y sesiones. Coordinar con Claude antes de modificar MarketingCreateEvent.tsx.

## Histórico previo a la integración de Pages

Sobre develop a41204c, el ensayo SQL comprueba lecturas y escrituras por RPC, denegaciones de acceso directo, aislamiento, revocación y visibilidad del programa. Se ejecuta en PGlite con identidad simulada y revierte sus datos antes de las demás pruebas. No se modificaron migraciones. La validación en staging requiere A y B.

En una copia temporal de a6fd8a0 con D se combinaron [#12](https://github.com/lunabnf/app-bodas-2/pull/12) (24ccf4a, alojamientos, transporte y archivos) y [#16](https://github.com/lunabnf/app-bodas-2/pull/16) (127ac68, navegación móvil, formularios y programa). Con Node 22 pasaron 131 pruebas, lint y build. Falta probar descargas y navegación en móvil real. El botón de alta sigue activo durante la solicitud. Verificar con red lenta antes del piloto. Estas pruebas no implican fusión en develop ni despliegue.

Segunda comprobación con [#19](https://github.com/lunabnf/app-bodas-2/pull/19) (f76d1ad, mesa del invitado y publicación programada) sumado a la misma copia temporal. Pasaron 147 pruebas, lint y build. La rama de uso local 9fd3eb3 conserva 86 pruebas y aún no incorpora #12, #16 ni #19. Verificar el horario en dispositivos con distintas zonas antes de publicar.
