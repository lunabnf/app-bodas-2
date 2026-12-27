# Demo gratuita de GitHub Pages

[Ver la boda](https://lunabnf.github.io/app-bodas-2/w/demo/) · [Confirmar asistencia](https://lunabnf.github.io/app-bodas-2/w/demo/rsvp/) · [Panel de novios](https://lunabnf.github.io/app-bodas-2/w/demo/admin/)

En la boda de ejemplo se puede confirmar y entrar al panel sin cuenta. Usa solo nombres y datos ficticios. Los cambios se guardan en el navegador de cada visitante. No se sincronizan entre dispositivos. El enlace anterior de acceso del panel de la demo redirige al panel.

Revisión sobre develop a41204c. El modo de demostración compilado requiere VITE_APP_ENV=demo, sin cliente, URL ni clave de Supabase y con datos remotos desactivados. Solo se simulan perfiles en /w/demo. No habilitar el acceso de desarrollo en servidores reales. El backoffice y las demás bodas mantienen sus controles.

Ensayo con Node 22, npm test, lint y build. En Chrome aislado, la compilación con base /app-bodas-2/ permitió enviar una asistencia ficticia, entrar al panel desde el menú y seguir el enlace antiguo. El panel de otra boda pidió identificación. Tras desplegar, repetir estas comprobaciones en la URL publicada.
