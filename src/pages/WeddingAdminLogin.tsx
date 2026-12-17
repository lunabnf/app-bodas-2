import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import BrandMark from "../components/BrandMark";
import { DEMO_HINTS } from "../services/authService";
import { canManageWedding, useAuth } from "../store/useAuth";

export default function WeddingAdminLogin() {
  const { slug = "" } = useParams();
  const normalizedSlug = slug.trim().toLowerCase();
  const navigate = useNavigate();
  const auth = useAuth();
  const demoHint = DEMO_HINTS?.weddingAdmin.slug === normalizedSlug ? DEMO_HINTS.weddingAdmin : null;
  const [email, setEmail] = useState(demoHint?.email ?? "");
  const [password, setPassword] = useState(demoHint?.password ?? "");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (auth.authReady && canManageWedding(auth, normalizedSlug)) {
    return <Navigate to={`/w/${normalizedSlug}/admin`} replace />;
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await auth.loginWeddingAdmin(normalizedSlug, email, password);
      navigate(`/w/${normalizedSlug}/admin`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar sesión.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-[var(--app-bg)] px-4 py-8 text-[var(--app-ink)] sm:px-6 lg:px-8">
      <section className="mx-auto max-w-xl">
        <div className="app-surface p-8 sm:p-10">
          <BrandMark variant="main" className="h-10 w-auto" />
          <p className="mt-4 app-kicker">Panel de novios</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.04em]">Accede a tu boda</h1>
          <p className="mt-3 text-sm text-[var(--app-muted)]">
            Boda: <strong>{normalizedSlug}</strong>. Entra con la cuenta que administra esta boda.
          </p>

          <form onSubmit={onSubmit} className="mt-6 space-y-3">
            <input
              className="w-full p-3"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              autoComplete="username"
              required
            />
            <input
              className="w-full p-3"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Contraseña"
              autoComplete="current-password"
              required
            />
            {error ? <p className="text-sm text-red-500">{error}</p> : null}
            <button
              type="submit"
              className="app-button-primary w-full text-center"
              disabled={submitting}
            >
              {submitting ? "Entrando..." : "Entrar al panel"}
            </button>
          </form>

          {auth.authMode === "demo" ? (
            <p className="mt-4 text-xs text-[var(--app-muted)]">
              Modo demo: sin Supabase configurado, el acceso usa los datos guardados en este navegador.
            </p>
          ) : null}

          <Link to={`/w/${normalizedSlug}`} className="mt-6 inline-block text-sm underline">
            Volver a la web de la boda
          </Link>
        </div>
      </section>
    </main>
  );
}
