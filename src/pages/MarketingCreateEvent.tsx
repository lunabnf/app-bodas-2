import { useMemo, useState, useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { createOwnerEvent, findOwnerEventBySlug, type OwnerEventPlan } from "../services/ownerEventsService";

import { supabaseConfig } from "../services/supabaseConfig";

const allowedPlans: OwnerEventPlan[] = ["free", "pro", "premium"];

function normalizePlan(value: string | null): OwnerEventPlan {
  if (value === "pro" || value === "premium") return value;
  return "free";
}

export default function MarketingCreateEvent() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const suggestedPlan = normalizePlan(params.get("plan"));

  const [coupleLabel, setCoupleLabel] = useState("");
  const [slug, setSlug] = useState("");
  const [plan, setPlan] = useState<OwnerEventPlan>(suggestedPlan);
  const [adminEmail, setAdminEmail] = useState("");
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const planLabel = useMemo(
    () => ({
      free: "Esencial",
      pro: "Completo",
      premium: "Premium",
    }),
    []
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current || !supabaseConfig.enabled) return;
    if (!coupleLabel.trim()) {
      setError("Indica el nombre de la boda.");
      return;
    }

    if (!adminEmail.trim()) {
      setError("Indica un email de contacto para la boda.");
      return;
    }

    if (slug.trim()) {
      const exists = findOwnerEventBySlug(slug);
      if (exists) {
        setError("Ese nombre de boda ya existe. Elige otro slug.");
        return;
      }
    }

    submitting.current = true;
    setPending(true);
    setError("");
    try {
      const created = await createOwnerEvent({
        coupleLabel: coupleLabel.trim(),
        plan,
        slug: slug.trim(),
        adminEmail: adminEmail.trim(),
      });
      navigate(`/w/${encodeURIComponent(created.slug)}/admin`, { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo crear la boda.");
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <main className="min-h-screen bg-[var(--app-bg)] px-4 py-6 text-[var(--app-ink)] sm:px-6 sm:py-8 lg:px-8">
      <section className="mx-auto max-w-4xl space-y-6">
        <div className="app-surface p-8 sm:p-12">
          <p className="app-kicker">Alta de Boda</p>
          <h1 className="app-page-title mt-4">Prepara el borrador de tu boda.</h1>
          <p className="mt-5 app-subtitle max-w-3xl">
            Plan seleccionado: <strong>{planLabel[plan]}</strong>. El alta es asistida. Si todavía no tienes cuenta, pide al equipo de Lazo que prepare tu acceso. El correo de contacto por sí solo no da acceso al panel.
          </p>
          <p className="mt-3">
            {supabaseConfig.enabled
              ? "Inicia sesión antes de crear el borrador. Las parejas empiezan con el plan Esencial. El equipo activa la web cuando esté lista."
              : "Estás en la demostración. Aquí puedes probar el formulario sin crear una boda real."}
          </p>
        </div>

        <form onSubmit={onSubmit} className="app-surface-soft grid gap-4 p-6 sm:grid-cols-2">
          <label className="space-y-1 sm:col-span-2">
            <span className="text-sm text-[var(--app-muted)]">Nombre de la boda</span>
            <input
              className="w-full p-3"
              value={coupleLabel}
              onChange={(e) => setCoupleLabel(e.target.value)}
              placeholder="Nombre de la boda (ej. Ana y Luis)"
            />
          </label>
          <label className="space-y-1">
            <span className="text-sm text-[var(--app-muted)]">Nombre corto para la dirección web</span>
            <input
              className="w-full p-3"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="Nombre corto (slug) opcional"
            />
          </label>
          <label className="space-y-1">
            <span className="text-sm text-[var(--app-muted)]">Plan</span>
            <select
              className="w-full p-3"
              value={plan}
              onChange={(e) => setPlan(e.target.value as OwnerEventPlan)}
            >
              {allowedPlans.map((item) => (
                <option key={item} value={item}>
                  Plan {planLabel[item]}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-sm text-[var(--app-muted)]">Email de contacto</span>
            <input
              className="w-full p-3"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="Email novios"
            />
          </label>

          {error ? <p role="alert" className="text-sm text-red-400 sm:col-span-2">{error}</p> : null}

          <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row">
            <button disabled={pending || !supabaseConfig.enabled} type="submit" className="app-button-primary text-center disabled:opacity-50 disabled:cursor-not-allowed">
              {!supabaseConfig.enabled ? "Alta desactivada en demo" : pending ? "Creando…" : "Crear borrador"}
            </button>
            <Link to={supabaseConfig.enabled ? "/login" : "/demo"} className="app-button-secondary text-center">
              {supabaseConfig.enabled ? "Ya tengo acceso" : "Explorar la demo"}
            </Link>
          </div>
        </form>
      </section>
    </main>
  );
}
