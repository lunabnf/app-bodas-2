import { Link, useLocation } from "react-router-dom";

export default function NotFound() {
  const { pathname } = useLocation();
  // El slug se deja como llega en la URL, ya codificado.
  const slug = pathname.match(/^\/(?:w|evento)\/([^/]+)/)?.[1];

  return (
    <main className="grid min-h-dvh place-items-center bg-[var(--app-bg)] px-4 py-10 text-[var(--app-ink)]">
      <section className="app-surface w-full max-w-xl p-7 text-center sm:p-12">
        <p className="app-kicker">Error 404</p>
        <h1 className="app-page-title mt-4">No encontramos esta página</h1>
        <p className="mt-4 text-sm leading-6 text-[var(--app-muted)]">
          Puede que el enlace esté incompleto o que la página haya cambiado de sitio.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          {slug ? (
            <Link to={`/w/${slug}`} className="app-button-primary text-center">Volver a la boda</Link>
          ) : (
            <Link to="/buscar-boda" className="app-button-primary text-center">Buscar mi boda</Link>
          )}
          <Link to="/" className="app-button-secondary text-center">Ir al inicio</Link>
        </div>
      </section>
    </main>
  );
}
