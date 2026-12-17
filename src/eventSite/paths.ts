export function buildEventSitePaths(slug = "demo") {
  const safeSlug = slug.trim() || "demo";
  const eventBase = `/w/${safeSlug}`;

  return {
    home: eventBase,
    programa: `${eventBase}/programa`,
    confirmarAsistencia: `${eventBase}/rsvp`,
    alojamientos: `${eventBase}/alojamientos`,
    desplazamientos: `${eventBase}/desplazamientos`,
    countdown: `${eventBase}/countdown`,
    contacto: `${eventBase}/contacto`,
    miResumen: `${eventBase}/mi-resumen`,
    participaConfirmacion: `${eventBase}/rsvp`,
    participaMesas: `${eventBase}/mesas`,
    participaAsientos: `${eventBase}/mesas`,
    participaMusica: `${eventBase}/musica`,
    participaChat: `${eventBase}/chat`,
    participaFotos: `${eventBase}/fotos`,
    guestAccess: (token: string) => `${eventBase}/rsvp/${encodeURIComponent(token)}`,
  };
}

export const eventSitePaths = buildEventSitePaths();

/** Destino de las rutas antiguas `/rsvp/:token` y `/evento/demo/rsvp/:token`. Sin token, va al RSVP de la demo. */
export function legacyRsvpTokenTarget(token?: string) {
  const paths = buildEventSitePaths("demo");
  const cleanToken = token?.trim();
  return cleanToken ? paths.guestAccess(cleanToken) : paths.confirmarAsistencia;
}
