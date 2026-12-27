import { canOpenWeddingAdminInDev } from "../services/devAccessService";
import { useState } from "react";
import { Navigate, Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../store/useAuth";

export default function Login() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const login = useAuth((state) => state.loginEventAdmin);
  const [weddingSlug, setWeddingSlug] = useState(slug ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  if (canOpenWeddingAdminInDev(slug)) return <Navigate to="/w/demo/admin" replace />;

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(true);
    try {
      const target = (slug ?? weddingSlug).trim().toLowerCase();
      await login(email, password, target);
      navigate(`/w/${encodeURIComponent(target)}/admin`, { replace: true });
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "No se pudo iniciar sesión.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <section className="app-surface space-y-5 p-8">
        <p className="app-kicker">Panel de novios</p>
        <h1 className="app-page-title">Acceso de administración</h1>
        <p>Entra con la cuenta autorizada para gestionar tu boda.</p>
        <form onSubmit={onSubmit} className="space-y-4">
          <label className="block">
            Nombre de boda (slug)
            <input
              className="mt-1 w-full p-3"
              required
              value={slug ?? weddingSlug}
              readOnly={Boolean(slug)}
              onChange={(e) => setWeddingSlug(e.target.value)}
            />
          </label>
          <label className="block">
            Email
            <input
              className="mt-1 w-full p-3"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block">
            Contraseña
            <input
              className="mt-1 w-full p-3"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="text-red-600">
              {error}
            </p>
          )}
          <button className="app-button-primary w-full" disabled={pending}>
            {pending ? "Comprobando…" : "Entrar al panel"}
          </button>
        </form>
        <Link className="block" to="/buscar-boda">
          Acceso para invitados
        </Link>
        <Link className="block" to="/backoffice/login">
          Administración de la plataforma
        </Link>
      </section>
    </main>
  );
}
