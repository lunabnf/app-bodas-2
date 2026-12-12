import { canOpenWeddingAdminInDev } from "../services/devAccessService";
import { useEffect, useState, type ReactElement } from "react";
import { Navigate, useLocation, useParams } from "react-router-dom";
import { useAuth } from "../store/useAuth";

export default function AdminAccessRoute({
  children,
  backoffice = false,
}: {
  children: ReactElement;
  backoffice?: boolean;
}) {
  const { slug } = useParams();
  const location = useLocation();
  const revision = useAuth((state) => state.authRevision);
  const authorize = useAuth((state) => state.authorizeAdmin);
  const esAdmin = useAuth((state) => state.esAdmin);
  const esSuperAdmin = useAuth((state) => state.esSuperAdmin);
  const currentSlug = useAuth((state) => state.currentEventSlug);
  const targetSlug = backoffice ? undefined : slug?.trim().toLowerCase();
  const localDemo = !backoffice && canOpenWeddingAdminInDev(targetSlug);
  const key = `${location.key}:${revision}:${backoffice}:${targetSlug ?? ""}`;
  const [checked, setChecked] = useState<{
    key: string;
    allowed: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (localDemo) return;
    if (!backoffice && !targetSlug) {
      setChecked({ key, allowed: false });
      return;
    }
    void authorize(targetSlug).then(
      () => {
        if (!cancelled) setChecked({ key, allowed: true });
      },
      () => {
        if (!cancelled) setChecked({ key, allowed: false });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [authorize, backoffice, key, targetSlug, localDemo]);

  if (localDemo) return children;
  if (checked?.key !== key) {
    return (
      <p className="p-8" role="status">
        Comprobando acceso…
      </p>
    );
  }
  const allowed = backoffice
    ? esSuperAdmin
    : (esAdmin || esSuperAdmin) && currentSlug === targetSlug;
  if (!checked.allowed || !allowed) {
    return (
      <Navigate
        to={
          backoffice
            ? "/backoffice/login"
            : `/w/${encodeURIComponent(targetSlug ?? "demo")}/admin/login`
        }
        replace
      />
    );
  }
  return children;
}
