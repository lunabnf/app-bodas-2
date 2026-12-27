import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getGuestSeatingView, type GuestSeatingView } from "../application/guestSeatingService";
import EmptyState from "../components/EmptyState";
import { buildEventSitePaths } from "../eventSite/paths";

type UnavailableStatus = Exclude<GuestSeatingView["status"], "ready">;

const UNAVAILABLE: Record<
  UnavailableStatus,
  { subtitle: string; eyebrow: string; title: string; description: string }
> = {
  unpublished: {
    subtitle: "Los novios todavía no han publicado la organización de mesas.",
    eyebrow: "Distribución privada",
    title: "Mesas pendientes de publicar",
    description:
      "La organización todavía no es visible. Cuando los novios la publiquen podrás consultar aquí tu mesa.",
  },
  needs_invitation: {
    subtitle: "Las mesas solo se muestran a los invitados de la boda.",
    eyebrow: "Acceso con invitación",
    title: "Abre tu invitación para ver tu mesa",
    description: "Entra con el enlace personal que te enviaron los novios y vuelve a esta página.",
  },
  needs_confirmation: {
    subtitle: "Las mesas se muestran a quienes han confirmado su asistencia.",
    eyebrow: "Asistencia pendiente",
    title: "Confirma tu asistencia para ver tu mesa",
    description: "Cuando respondas a la invitación podrás consultar aquí la distribución.",
  },
  empty: {
    subtitle: "Todavía no hay una distribución de mesas disponible.",
    eyebrow: "Organización en curso",
    title: "Mesas pendientes de organizar",
    description:
      "Aún no hay una distribución disponible. Esta sección se actualizará cuando el seating esté preparado.",
  },
};

function PageHeader({ subtitle }: { subtitle: string }) {
  return (
    <div className="app-surface p-6 sm:p-8">
      <p className="app-kicker">Participación</p>
      <h1 className="app-page-title mt-4">Distribución de mesas</h1>
      <p className="mt-3 app-subtitle">{subtitle}</p>
    </div>
  );
}

const BADGE_CLASS =
  "rounded-full border border-[var(--app-line)] bg-[rgba(255,255,255,0.72)] px-2 py-0.5 text-xs font-medium text-[var(--app-ink)]";

export default function Mesas() {
  const { slug } = useParams();
  const [view, setView] = useState<GuestSeatingView | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getGuestSeatingView().then((next) => {
      if (!cancelled) setView(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!view) {
    return (
      <p className="p-8" role="status">
        Cargando mesas…
      </p>
    );
  }

  if (view.status !== "ready") {
    const { subtitle, ...message } = UNAVAILABLE[view.status];
    return (
      <section className="space-y-6 px-4 py-4 sm:px-6">
        <PageHeader subtitle={subtitle} />
        <div className="app-surface-soft p-5 sm:p-6">
          <EmptyState
            {...message}
            action={
              view.status === "needs_confirmation" ? (
                <Link to={buildEventSitePaths(slug).participaConfirmacion} className="app-button-primary">
                  Confirmar asistencia
                </Link>
              ) : undefined
            }
          />
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6 px-4 py-4 sm:px-6">
      <PageHeader
        subtitle={
          view.namesAreLimited
            ? "Consulta tu mesa. Por privacidad, no mostramos los nombres del resto de invitados."
            : "Consulta la ubicación de invitados y responsables de cada mesa."
        }
      />

      {view.namesAreLimited && !view.hasOwnTable ? (
        <p className="app-surface-soft p-5 text-sm text-[var(--app-ink)]">Todavía no tienes una mesa asignada.</p>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {view.tables.map((table) => (
          <article key={table.id} className="app-surface-soft p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-[var(--app-ink)]">{table.nombre}</h2>
              {table.isOwn ? <span className={BADGE_CLASS}>Tu mesa</span> : null}
            </div>

            {table.guests.length === 0 ? (
              <p className="mt-3 text-sm italic text-[var(--app-muted)]">
                {view.namesAreLimited
                  ? "Los nombres de esta mesa no se muestran."
                  : "No hay invitados asignados."}
              </p>
            ) : (
              <>
                <ul className="mt-3 space-y-2">
                  {table.guests.map((guest) => (
                    <li key={guest.token} className="flex items-center gap-2 text-sm text-[var(--app-muted)]">
                      <span>{guest.nombre}</span>
                      {table.captainToken === guest.token ? <span className={BADGE_CLASS}>Capitán</span> : null}
                    </li>
                  ))}
                </ul>
                {view.namesAreLimited ? (
                  <p className="mt-3 text-xs text-[var(--app-muted)]">Puede haber más personas en esta mesa.</p>
                ) : null}
              </>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
