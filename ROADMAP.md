# Plan hasta la primera boda piloto

Base de integración develop · 0b8cfae. Mantener main y producción separadas. Coste previsto de esta fase: 0 €. [Estado](ESTADO-ACTUAL.md) · [Staging](PLAN-SUPABASE.md) · [Copias](docs/respaldo.md)

| Prioridad | Responsable | Estado | Entrega y criterio de cierre |
|---|---|---|---|
| RSVP · P0 | Codex | Integración local de PR 7 y 9 probada | Revisar codex/rsvp-integracion y la migración 20261227_001 antes de autorizar su despliegue. No aplicar en staging todavía |
| Simultaneidad · P0 | Codex | Pendiente | Dos sesiones guardan sin perder datos, duplicar mensajes ni sobrescribir una respuesta posterior |
| A · P0 | Codex | Inventario hecho, comparación exacta pendiente | Comparar definiciones SQL y permisos con Git a partir de una copia verificada. Registrar discrepancias antes de aplicar cambios |
| B · P0 | Codex y Luis | Ensayo sintético superado | Crear juntos primera copia de staging, preservar la clave por separado y comprobar recuperación y dependencias de Auth |
| C · P0 | Codex | En revisión | Analítica por pantalla sin identificadores, tokens ni consultas. Limpieza del historial local al leerlo. Validar en demo |
| D · P0 | Codex | Cobertura local parcial | Ajustar el SQL de permisos al modelo 002, mantener denegaciones directas y comprobar operaciones por RPC |
| E · P0 | Codex y Luis | Pendiente de A, B y D | Validar dos bodas y cuentas independientes en staging. Acordar alcance del propietario, comprobar revocación y separación de paneles |
| F · P1 | Claude y Codex | Informe recibido | [Reparto de los nueve P1](AUDITORIA-FUNCIONAL.md). Claude empieza por alojamientos en un PR aislado. Codex revisa alta, publicación y sesiones |
| G · P1 | Codex | Pendiente de C, E y F | Ensayar publicación, invitación, RSVP, mesas y recuperación tras desconexión desde dos dispositivos |
| H · P2 | Equipo | Posterior al núcleo | Validar logística, presupuesto, ceremonia, actividad, música, chat y archivos antes de ofrecer cada módulo |
| I · P3 | Luis y equipo | Antes de vender | Definir planes, límites, soporte y requisitos comerciales. No activar cobros en esta fase |

## Siguiente trabajo sin acceso a datos reales

Primero validar RSVP y simultaneidad en ramas independientes. Después abordar D y C. No solapar archivos con la revisión de Claude. B queda pendiente de Luis. Antes del piloto registrar versión, entorno, evidencias, riesgos y decisión de salida. Repetir npm test, npm run lint y npm run build en Node 22 por entrega. No publicar automáticamente desde las ramas de trabajo.
