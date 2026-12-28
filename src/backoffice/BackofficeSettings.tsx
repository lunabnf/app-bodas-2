import { Link } from "react-router-dom";
import { appEnvironment, type AppEnvironment } from "../config/appEnv";
import { supabaseConfig } from "../services/supabaseConfig";

const environmentLabels: Record<AppEnvironment, string> = {
  local: "Local",
  demo: "Demo",
  staging: "Pruebas (staging)",
  production: "Producción",
};

const editableAreas = [
  { to: "/backoffice/pricing", label: "Planes y precios" },
  { to: "/backoffice/marketing", label: "Textos comerciales" },
  { to: "/backoffice/weddings", label: "Bodas" },
];

export default function BackofficeSettings() {
  return (
    <section className="space-y-4">
      <div>
        <p className="app-kicker">Settings</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em]">Ajustes globales del sistema</h2>
        <p className="mt-2 text-sm text-[var(--app-muted)]">
          Estos valores se fijan al publicar la aplicación y aquí solo se consultan.
        </p>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        <div className="app-surface p-5">
          <dt className="text-sm text-[var(--app-muted)]">Entorno</dt>
          <dd className="mt-2 text-lg font-semibold">{environmentLabels[appEnvironment]}</dd>
        </div>
        <div className="app-surface p-5">
          <dt className="text-sm text-[var(--app-muted)]">Datos de las bodas</dt>
          <dd className="mt-2 text-lg font-semibold">
            {supabaseConfig.enabled ? "En el servidor" : "Solo en este navegador"}
          </dd>
        </div>
      </dl>
      <div className="app-surface p-5">
        <h3 className="font-semibold">Qué puedes cambiar desde el backoffice</h3>
        <ul className="mt-3 flex flex-wrap gap-3">
          {editableAreas.map((area) => (
            <li key={area.to}>
              <Link to={area.to} className="app-button-secondary">{area.label}</Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
