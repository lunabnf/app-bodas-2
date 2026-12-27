# Copia local cifrada de App Bodas

**Estado al 27 de diciembre de 2026.** Ensayo completo con datos ficticios. La primera copia real de staging está pendiente de realizar con Luis. No se ha programado ninguna tarea automática.

## Qué se recupera

El [script](../scripts/respaldo.sh) usa pg_dump en modo de solo lectura y transmite el archivo directamente a age. Incluye la estructura, datos, funciones y permisos de public y app_private, con documentos, enlaces de invitación, membresías y archivos binarios. La copia sigue siendo sensible aunque esté cifrada.

Quedan fuera Supabase Auth, roles globales, configuración, secretos, Storage externo y otros esquemas. Los identificadores de usuarios en las membresías necesitan sus correspondientes filas de auth.users. Antes de recuperar en un entorno nuevo hay que preparar esas dependencias, las funciones de Auth, las extensiones y los roles. Nunca asignar permisos por semejanza de correo. Esta copia de aplicación por sí sola no recupera un proyecto Supabase completo.

## Preparación

En el Mac de Luis están disponibles age 1.4.0 y los clientes PostgreSQL 17.12 en ~/.local/app-bodas-pg17/bin. Son binarios locales de Homebrew para Apple Silicon. El script los localiza sin cambiar el PATH global. Para otro equipo usar age, age-keygen, pg_dump y pg_restore compatibles. Comprobar la versión de PostgreSQL del origen antes del primer volcado. Si es superior a 17 se necesita un cliente al menos de esa versión.

Con Luis, elegir una ubicación privada para la identidad de age en un volumen cifrado y una ubicación distinta para las copias, ambas fuera de Git. Conservar también una copia protegida de la identidad en un soporte separado. Sin ella los archivos no se pueden recuperar. Generarla una sola vez. No usar la identidad temporal del ensayo.

```bash
export PATH="$HOME/.local/app-bodas-pg17/bin:$PATH"
umask 077
# Definir IDENTIDAD y DESTINO con rutas absolutas privadas antes de continuar.
age-keygen -o "${IDENTIDAD:?}"
```

## Primera copia con Luis

En Connect de app-bodas-staging confirmar host, usuario, referencia y puerto 5432, directo o Session Pooler. El script restringe el destino remoto al proyecto de staging. Solicita TLS verify-full. Si hace falta, definir PGSSLROOTCERT con la ruta al certificado de confianza del proyecto. Si falla la validación, detenerse. La contraseña PostgreSQL se introduce en el aviso de pg_dump o mediante un PGPASSFILE privado con modo 0600. No ponerla en comandos, chat, Vite ni Git. La clave pública de la aplicación no sirve para exportar.

Desde la raíz del proyecto, con HOST y USUARIO verificados y las rutas anteriores definidas:

```bash
COPIA=$(scripts/respaldo.sh crear "${HOST:?}" "${USUARIO:?}" "${DESTINO:?}" "${IDENTIDAD:?}") &&
  scripts/respaldo.sh verificar "$COPIA" "$IDENTIDAD"
```

Cada ejecución crea un directorio privado único. Solo aparece datos.dump.age tras descifrar y procesar el archivo entero mediante pg_restore. Un fallo puede dejar un directorio vacío. El subcomando verificar no contacta con ninguna base. Registrar fecha, versión de servidor, commit, resultado y ubicación sin secretos. Hacer copia antes de cada migración real y después de cambios importantes. Conservar una segunda copia cifrada en otro soporte y revisar el espacio antes de rotarlas.

## Ensayo de restauración

Usar exclusivamente un servidor local aislado y una base recién creada sin datos de aplicación. Confirmar destino, extensiones, roles y usuarios necesarios. El archivo incluye CREATE SCHEMA public. En el ensayo, tras comprobar que public estaba vacío, se renombró a public_vacio en el destino desechable. El origen nunca se renombra. Si existen objetos o dependencias, detenerse y preparar otro entorno.

```bash
# SOCKET_LOCAL debe ser la ruta de un socket Unix privado del ensayo.
set -o pipefail
[[ "${SOCKET_LOCAL:?}" = /* && -d "$SOCKET_LOCAL" ]] &&
  age -d -i "${IDENTIDAD:?}" "${COPIA:?}" |
  pg_restore --host="$SOCKET_LOCAL" --dbname=recuperada --no-owner --single-transaction --exit-on-error
```

Ajustar PGPORT al puerto local y usar roles equivalentes al origen. Con --no-owner los objetos quedan bajo el rol de restauración. Revisar propietarios, SECURITY DEFINER y permisos antes de considerar cualquier recuperación real. Comparar las siete tablas, binarios, revisiones y relaciones. Comprobar políticas, permisos, funciones y acceso entre bodas. Nunca restaurar directamente sobre staging ni producción como prueba.

## Evidencia del ensayo

PostgreSQL 17.12 local, socket privado y red deshabilitada. Tres migraciones de develop, roles y Auth simulados, dos bodas, dos estados, una membresía y un archivo de tres bytes. Se restauró en otra base dentro del entorno temporal. Las filas ordenadas de las siete tablas coincidieron, incluido el binario. En origen y destino había seis políticas públicas y once funciones privadas. El rol anon podía ejecutar get_wedding_state y no podía seleccionar directamente wedding_state. Se rechazaron una copia truncada y una identidad errónea. El servidor temporal se apagó al acabar.
