import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import BrandMark from "../components/BrandMark";
import { useAuth } from "../store/useAuth";

export default function BackofficeLogin() {
  const navigate = useNavigate();
  const esSuperAdmin = useAuth((state) => state.esSuperAdmin);
  const loginBackoffice = useAuth((state) => state.loginBackoffice);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  if (esSuperAdmin) {
    return <Navigate to="/backoffice" replace />;
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await loginBackoffice(email, password);
      navigate("/backoffice", { replace: true });
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo iniciar sesión.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="min-h-screen bg-[var(--app-bg)] px-4 py-8 text-[var(--app-ink)] sm:px-6 lg:px-8">
      <section className="mx-auto max-w-xl">
        <div className="app-surface p-8 sm:p-10">
          <BrandMark variant="main" className="h-10 w-auto" />
          <p className="mt-4 app-kicker">Backoffice Login</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.04em]">Acceso interno</h1>
          <p className="mt-3 text-sm text-[var(--app-muted)]">
            Zona privada para gestión global del producto.
          </p>

          <form onSubmit={onSubmit} className="mt-6 space-y-3">
            <input
              className="w-full p-3"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              autoComplete="username"
            />
            <input
              className="w-full p-3"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Contraseña"
              autoComplete="current-password"
            />
            {error ? <p role="alert" className="text-sm text-red-500">{error}</p> : null}
            <button disabled={pending} type="submit" className="app-button-primary w-full text-center">
              {pending ? "Comprobando…" : "Entrar a Backoffice"}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
