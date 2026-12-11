import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { obtenerInvitadoPorToken } from "../services/invitadosService";
import { evaluateGuestPublicAccessByToken } from "../services/invitationWorkflowService";
import { getEventScope } from "../services/eventScopeService";
import { useAuth } from "../store/useAuth";

export default function IdentificarInvitado() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const login = useAuth((state) => state.loginAsGuestForEvent);
  useEffect(() => {
    let cancelled = false;
    const scope = getEventScope();
    void (async () => {
      if (!token) throw new Error("Falta el código de invitación.");
      const guest = await obtenerInvitadoPorToken(token);
      if (cancelled) return;
      if (!guest) throw new Error("Invitación no disponible para esta boda.");
      login(guest, scope);
      const access = evaluateGuestPublicAccessByToken(token);
      navigate(`/w/${scope.slug}${access.allowed ? "" : "/rsvp"}`, { replace: true });
    })().catch((reason) => { if (!cancelled) setError(reason.message); });
    return () => { cancelled = true; };
  }, [token, login, navigate]);
  return <p className="p-6" role={error ? "alert" : "status"}>{error || "Identificando invitado…"}</p>;
}
