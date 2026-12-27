# Demo gratuita de GitHub Pages

[Ver la boda](https://lunabnf.github.io/app-bodas-2/w/demo/) · [Confirmar asistencia](https://lunabnf.github.io/app-bodas-2/w/demo/rsvp/) · [Panel de novios](https://lunabnf.github.io/app-bodas-2/w/demo/admin/)

En la boda de ejemplo se puede confirmar y entrar al panel sin cuenta. Usa solo nombres y datos ficticios. Los cambios se guardan en el navegador de cada visitante. No se sincronizan entre dispositivos. El enlace anterior de acceso del panel de la demo redirige al panel.

Revisión sobre develop a41204c. El modo de demostración compilado requiere VITE_APP_ENV=demo, sin cliente, URL ni clave de Supabase y con datos remotos desactivados. Solo se simulan perfiles en /w/demo. No habilitar el acceso de desarrollo en servidores reales. El backoffice y las demás bodas mantienen sus controles.

Ensayo con Node 22, npm test, lint y build. En Chrome aislado, la compilación con base /app-bodas-2/ permitió enviar una asistencia ficticia, entrar al panel desde el menú y seguir el enlace antiguo. El panel de otra boda pidió identificación. Tras desplegar, repetir estas comprobaciones en la URL publicada.

## Versión conjunta para enseñar

Base 8eb13d6. Se integra la rama local d805e6d con las mejoras de Claude #12, #16, #19 y su nueva entrega #23 (231b373). Incluye RSVP y guardados simultáneos (#13 y #14), privacidad (#17), pruebas de permisos (#20) y alta, publicación y sesiones (#22). Los cambios de SQL se conservan en Git para revisión. Pages solo sirve la web estática y no ejecuta migraciones.

Para enseñar la aplicación, abre la boda, confirma una asistencia ficticia y entra al panel en la misma pestaña. Revisa invitados, alojamientos, desplazamientos, archivos, mesas, programa y agenda. Al editar una tarea de agenda pulsa «Guardar cambios». Los presupuestos usan los precios configurados. La demo mantiene el alta real desactivada.

En la copia conjunta se superaron 163 pruebas, lint y las compilaciones habitual y de Pages. En Chrome aislado se comprobó el envío de RSVP, el panel, la redirección del acceso anterior, el guardado de agenda tras recargar, el menú móvil y la solicitud de identificación en otra boda. Quedan pendientes las pruebas de cuentas reales y varios dispositivos descritas en el roadmap.
