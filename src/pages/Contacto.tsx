import { Link, useParams } from "react-router-dom";
import EmptyState from "../components/EmptyState";
import { buildEventSitePaths } from "../eventSite/paths";
import { emailHref, phoneHref } from "../lib/contactLinks";
import { getWeddingSettings } from "../services/weddingSettingsService";

export default function Contacto() {
  const { slug } = useParams();
  const paths = buildEventSitePaths(slug);
  const settings = getWeddingSettings();
  const name = settings.contactoNombre.trim();
  const channels = [
    { label: "Teléfono", value: settings.contactoTelefono.trim(), href: phoneHref(settings.contactoTelefono) },
    { label: "Correo electrónico", value: settings.contactoEmail.trim(), href: emailHref(settings.contactoEmail) },
  ].filter((channel) => channel.value);

  return (
    <section className="space-y-6 px-4 py-4 sm:px-6">
      <div className="app-surface p-6 sm:p-8">
        <p className="app-kicker">Contacto</p>
        <h1 className="app-page-title mt-4">¿Tienes alguna duda?</h1>
        <p className="mt-3 app-subtitle">
          Si no encuentras la respuesta en esta web, pregunta a los organizadores de la boda.
        </p>
      </div>

      {channels.length > 0 ? (
        <div className="app-surface p-5 sm:p-6">
          {name ? <h2 className="break-words text-xl font-semibold tracking-[-0.03em]">{name}</h2> : null}
          <dl className={`grid gap-4 sm:grid-cols-2 ${name ? "mt-5" : ""}`}>
            {channels.map((channel) => (
              <div key={channel.label} className="app-surface-soft p-5">
                <dt className="text-sm text-[var(--app-muted)]">{channel.label}</dt>
                <dd className="mt-2 break-words text-lg font-semibold">
                  {channel.href ? (
                    <a href={channel.href} className="underline underline-offset-4">{channel.value}</a>
                  ) : (
                    channel.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        <div className="app-surface-soft p-5 sm:p-6">
          <EmptyState
            eyebrow="Próximamente"
            title="Todavía no hay un contacto publicado"
            description="Cuando los novios añadan un teléfono o un correo, aparecerá aquí."
            action={<Link to={paths.home} className="app-button-secondary inline-block text-center">Volver al inicio</Link>}
          />
        </div>
      )}
    </section>
  );
}
