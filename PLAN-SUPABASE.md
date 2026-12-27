# Supabase · Reconciliación de staging con develop

Base 0b8cfae. El plan de migrar los módulos desde cero correspondía a 51c2be7. develop ya contiene autenticación, persistencia por boda y archivos. Ver [diseño](docs/persistence-isolation.md), [permisos](docs/auth-permissions.md) y [recuperación](docs/respaldo.md).

## Inventario observado en app-bodas-staging

| Esquema | Objeto | Columnas | Filas estimadas por el panel |
|---|---|---:|---:|
| public | weddings | 10 | 2 |
| public | wedding_state | 4 | 2 |
| public | wedding_program_items | 9 | 0 |
| public | wedding_settings | 13 | 0 |
| app_private | platform_admins | 1 | 1 |
| app_private | wedding_admins | 2 | 2 |
| app_private | wedding_assets | 8 | 4 |

Los nombres de siete funciones públicas y once privadas coinciden con Git. El panel mostró RLS en las cuatro tablas públicas, seis políticas y una cuenta Auth. Los recuentos estimados no acreditan qué bodas se encuentran activas ni quién las administra. El panel no mostró migraciones registradas. La configuración Free no incluye copias gestionadas del proyecto.

## Interpretación de las comprobaciones

La consulta anónima devolvió cero bodas visibles, tanto activas como no activas. get_wedding_state respondió «Boda no disponible» para un slug inexistente. La migración 002 retira la lectura directa de ajustes y programa y limita las columnas de weddings. Los errores 401 de la versión antigua concuerdan con esa decisión. No ampliar permisos para recuperar el flujo anterior.

## Orden de trabajo

1. Hacer con Luis la primera copia cifrada y comprobarla en un destino aislado. Asegurar la recuperación de identidades antes de usar datos reales.
2. Comparar DDL, propietarios, grants, políticas, triggers y funciones del volcado con las tres migraciones. Verificar el historial antes de reconciliar versiones. No ejecutar db push ni repetir las migraciones existentes a ciegas.
3. Probar cuentas distintas y dos bodas sintéticas autorizadas, con invitaciones separadas. Cubrir lectura pública activa, borrador, pausa, caducidad, acceso cruzado, guardado concurrente y revocación. Comparar recuentos tras recargar.
4. Si hay desviaciones, proponer una migración incremental y plan de reversión. Cualquier ejecución remota requiere revisión de Luis. Mantener la demo separada y bloquear el piloto si fallan aislamiento o recuperación.
