import { persistentAction } from "../services/eventPersistenceService";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RsvpAttendance } from "../domain/rsvp";
import { createId } from "../lib/id";
import {
  type AdultForm,
  type Allergy,
  cleanChildForm,
  cleanPersonBase,
  type ChildForm,
  loadGuestRsvpForm,
  needsIdentityChoice,
  submitGuestRsvp as submitGuestRsvpUnpersisted,
  syncAdultForms,
  syncChildForms,
} from "../application/guestParticipationService";
import { useAuth } from "../store/useAuth";
import BrandMark from "../components/BrandMark";
import { useParams } from "react-router-dom";
import {
  DEV_OPEN_PUBLIC_WEDDING,
  resolveDevGuestRole,
  resolvePublicGuestSession,
} from "../services/devAccessService";
import {
  canGuestManageInvitation,
  getInvitationRecordByGuestToken,
  updateCompanionPersonalData as updateCompanionPersonalDataUnpersisted,
} from "../services/invitationWorkflowService";
import { obtenerInvitadoPorTokenSync } from "../services/invitadosService";
const submitGuestRsvp = persistentAction(submitGuestRsvpUnpersisted);
const updateCompanionPersonalData = persistentAction(updateCompanionPersonalDataUnpersisted);


type RSVP = RsvpAttendance;

const ALLERGY_OPTIONS: { value: Allergy; label: string }[] = [
  { value: "gluten", label: "Gluten / Celiaquía" },
  { value: "lacteos", label: "Lácteos" },
  { value: "frutos-secos", label: "Frutos secos" },
  { value: "marisco", label: "Marisco" },
  { value: "huevo", label: "Huevo" },
  { value: "pescado", label: "Pescado" },
  { value: "soja", label: "Soja" },
  { value: "diabetes", label: "Diabetes" },
  { value: "otro", label: "Otro" },
];

type PersonIdentityChoiceProps = {
  id: string;
  person: AdultForm;
  holderToken: string;
  onChoose: (isNewPerson: boolean) => void;
};

function PersonIdentityChoice({ id, person, holderToken, onChoose }: PersonIdentityChoiceProps) {
  if (!needsIdentityChoice(person, holderToken)) return null;
  return (
    <fieldset className="mt-3 space-y-2 rounded-[12px] border border-[var(--app-line-strong)] p-3 text-sm">
      <legend className="px-1 font-medium">¿Sigue siendo {person.savedName}?</legend>
      <label className="flex items-start gap-2">
        <input
          type="radio"
          name={id}
          className="mt-1"
          required
          checked={person.isNewPerson === false}
          onChange={() => onChoose(false)}
        />
        <span>Sí, solo corrijo el nombre. Conserva su enlace y su mesa.</span>
      </label>
      <label className="flex items-start gap-2">
        <input
          type="radio"
          name={id}
          className="mt-1"
          required
          checked={person.isNewPerson === true}
          onChange={() => onChoose(true)}
        />
        <span>No, viene otra persona. Tendrá un enlace nuevo y el anterior dejará de funcionar.</span>
      </label>
    </fieldset>
  );
}

function uuid(): string {
  return createId();
}

export default function ConfirmarAsistencia() {
  const { slug } = useParams();
  const invitado = useAuth((state) => state.invitado);
  const effectiveGuest = useMemo(() => resolvePublicGuestSession(invitado, slug), [invitado, slug]);
  const [attending, setAttending] = useState<RSVP>("");
  const [numAdults, setNumAdults] = useState<number>(0);
  const [numChildren, setNumChildren] = useState<number>(0);
  const [adultForms, setAdults] = useState<AdultForm[]>([]);
  const [childForms, setChildren] = useState<ChildForm[]>([]);
  // Las filas que sobran se ocultan sin borrarse: al teclear otro número, el campo pasa por 0.
  const adults = useMemo(() => adultForms.slice(0, numAdults), [adultForms, numAdults]);
  const children = useMemo(() => childForms.slice(0, numChildren), [childForms, numChildren]);
  const [nota, setNota] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [finalStatus, setFinalStatus] = useState<"confirmed" | "rejected" | null>(null);
  const [companionName, setCompanionName] = useState("");
  const [companionIntolerancias, setCompanionIntolerancias] = useState("");
  const [companionSaved, setCompanionSaved] = useState(false);

  const adultsCountRef = useRef<HTMLInputElement>(null);
  const childrenCountRef = useRef<HTMLInputElement>(null);

  const canManageGroupRsvp = useMemo(() => {
    if (!effectiveGuest) return false;
    const storedGuest = obtenerInvitadoPorTokenSync(effectiveGuest.token);
    if (storedGuest) {
      return canGuestManageInvitation(effectiveGuest.token);
    }
    if (DEV_OPEN_PUBLIC_WEDDING) {
      return resolveDevGuestRole() !== "companion";
    }
    return false;
  }, [effectiveGuest]);

  const loadStoredForm = useCallback(async (guestToken: string) => {
    const existing = await loadGuestRsvpForm(guestToken);
    if (!existing) return;

    setAttending(existing.attending);
    setNumAdults(existing.numAdults);
    setNumChildren(existing.numChildren);
    setNota(existing.nota);
    setAdults(existing.adults);
    setChildren(existing.children);
  }, []);

  useEffect(() => {
    setAdults((prev) => syncAdultForms(Math.max(numAdults, prev.length), prev));
  }, [numAdults]);

  useEffect(() => {
    setChildren((prev) => syncChildForms(Math.max(numChildren, prev.length), prev));
  }, [numChildren]);

  useEffect(() => {
    if (!effectiveGuest) return;

    void loadStoredForm(effectiveGuest.token);
  }, [effectiveGuest, loadStoredForm]);

  useEffect(() => {
    if (!effectiveGuest) return;
    const invitation = getInvitationRecordByGuestToken(effectiveGuest.token);
    if (invitation?.status === "rechazada") {
      setFinalStatus("rejected");
    }
  }, [effectiveGuest]);

  useEffect(() => {
    if (!effectiveGuest || canManageGroupRsvp) return;
    const guest = obtenerInvitadoPorTokenSync(effectiveGuest.token);
    if (!guest) return;
    setCompanionName(guest.nombre);
    setCompanionIntolerancias(guest.intolerancias ?? "");
  }, [effectiveGuest, canManageGroupRsvp]);

  function onAdultChange<K extends keyof AdultForm>(idx: number, field: K, value: AdultForm[K]) {
    setAdults((prev) => {
      const next = [...prev];
      const item = cleanPersonBase({ ...next[idx], [field]: value } as AdultForm);
      // Si el nombre vuelve a cambiar, la decisión anterior ya no sirve.
      if (field === "fullName") delete item.isNewPerson;
      if (field === "hasAllergy" && value === false) {
        delete item.customAllergy;
        item.allergies = [];
      }
      next[idx] = item;
      return next;
    });
  }

  function onChildChange<K extends keyof ChildForm>(idx: number, field: K, value: ChildForm[K]) {
    setChildren((prev) => {
      const next = [...prev];
      const item = cleanChildForm({ ...next[idx], [field]: value } as ChildForm);
      // Si el nombre vuelve a cambiar, la decisión anterior ya no sirve.
      if (field === "fullName") delete item.isNewPerson;
      if (field === "hasAllergy" && value === false) {
        delete item.customAllergy;
        item.allergies = [];
      }
      next[idx] = item;
      return next;
    });
  }

  function removeAdult(idx: number) {
    setAdults((prev) => prev.filter((_, index) => index !== idx));
    setNumAdults((count) => count - 1);
    adultsCountRef.current?.focus();
  }

  function removeChild(idx: number) {
    setChildren((prev) => prev.filter((_, index) => index !== idx));
    setNumChildren((count) => count - 1);
    childrenCountRef.current?.focus();
  }

  function toggleAllergy<T extends AdultForm | ChildForm>(
    setList: React.Dispatch<React.SetStateAction<T[]>>,
    idx: number,
    option: Allergy,
    checked: boolean
  ) {
    setList((prev) => {
      const copy = [...prev];
      const item = { ...copy[idx] } as T;
      const set = new Set((item.allergies as Allergy[]) || []);
      if (checked) set.add(option);
      else set.delete(option);
      item.allergies = Array.from(set);
      if (option === "otro" && !checked) {
        delete item.customAllergy;
      }
      copy[idx] = ("age" in item ? cleanChildForm(item as ChildForm) : cleanPersonBase(item as AdultForm)) as T;
      return copy;
    });
  }

  const previewCards = useMemo(() => {
    if (attending !== "si") {
      return [] as Array<{ id: string; label: string; type: "adulto" | "niño"; allergy?: string }>;
    }

    const adultsCards = adults.map((adult, index) => ({
      id: uuid(),
      label: adult.fullName.trim() || `Adulto ${index + 1}`,
      type: "adulto" as const,
      allergy: adult.hasAllergy
        ? ([...(adult.allergies || []).map((item) => ALLERGY_OPTIONS.find((opt) => opt.value === item)?.label || item), adult.customAllergy]
            .filter(Boolean)
            .join(", "))
        : undefined,
    }));

    const childrenCards = children.map((child, index) => ({
      id: uuid(),
      label: child.fullName.trim() || `Niño/a ${index + 1}`,
      type: "niño" as const,
      allergy: child.hasAllergy
        ? ([...(child.allergies || []).map((item) => ALLERGY_OPTIONS.find((opt) => opt.value === item)?.label || item), child.customAllergy]
            .filter(Boolean)
            .join(", "))
        : undefined,
    }));

    return [...adultsCards, ...childrenCards];
  }, [attending, adults, children]);

  function handleAttendingYes() {
    setAttending("si");
    if (numAdults + numChildren > 0) return;
    setNumAdults(1);
    setAdults([{ fullName: effectiveGuest?.nombre ?? "", hasAllergy: false, allergies: [] }]);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!effectiveGuest || saving) return;
    setSubmitError("");
    setSaving(true);
    try {
      const result = await submitGuestRsvp({
        invitado: effectiveGuest,
        attending,
        numAdults,
        numChildren,
        adults,
        children,
        nota,
      });
      setSubmitted(true);
      setFinalStatus(result.status);
      // Las personas recién añadidas ya tienen enlace: una corrección posterior debe conservarlo.
      if (result.status === "confirmed") await loadStoredForm(effectiveGuest.token);
      setTimeout(() => setSubmitted(false), 3000);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo enviar el RSVP.");
    } finally {
      setSaving(false);
    }
  }

  async function onSubmitCompanionData(event: React.FormEvent) {
    event.preventDefault();
    if (!effectiveGuest) return;
    await updateCompanionPersonalData({
      guestToken: effectiveGuest.token,
      nombre: companionName,
      alergias: [],
      intolerancias: companionIntolerancias,
    });
    setCompanionSaved(true);
    setTimeout(() => setCompanionSaved(false), 2500);
  }

  return (
    <section className="space-y-6 px-4 py-4 sm:px-6">
      <div className="app-surface p-6 sm:p-8">
        <BrandMark variant="main" className="h-9 w-auto" alt="Lazo" />
        <p className="app-kicker mt-4">Participación</p>
        <h1 className="app-page-title mt-3">Confirmar asistencia</h1>
        <p className="mt-3 app-subtitle">
          Confirma quién asistirá y comparte datos clave para organizar el evento.
        </p>
      </div>

      {!effectiveGuest ? (
        <div className="app-surface-soft w-full max-w-4xl p-6 text-center">
          <p className="text-[var(--app-muted)]">
            Necesitas identificarte como invitado para guardar tu confirmación.
          </p>
        </div>
      ) : !canManageGroupRsvp ? (
        <div className="app-surface-soft w-full max-w-4xl p-6">
          <p className="app-kicker">Acceso de acompañante</p>
          <h2 className="mt-3 text-2xl font-semibold tracking-[-0.04em] text-[var(--app-ink)]">
            Tu RSVP lo gestiona el titular de la invitación
          </h2>
          <p className="mt-3 text-sm text-[var(--app-muted)]">
            Puedes usar la app con tu acceso individual, pero la configuración del grupo se realiza
            desde la invitación principal.
          </p>
          <form onSubmit={onSubmitCompanionData} className="mt-5 space-y-3">
            <label className="block space-y-1">
              <span className="text-sm text-[var(--app-muted)]">Tu nombre</span>
              <input
                className="w-full p-3"
                value={companionName}
                onChange={(e) => setCompanionName(e.target.value)}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm text-[var(--app-muted)]">Intolerancias (opcional)</span>
              <textarea
                className="w-full p-3"
                value={companionIntolerancias}
                onChange={(e) => setCompanionIntolerancias(e.target.value)}
              />
            </label>
            <button type="submit" className="app-button-secondary">
              Guardar mis datos
            </button>
            {companionSaved ? (
              <p className="text-sm text-emerald-600">Tus datos se han actualizado.</p>
            ) : null}
          </form>
        </div>
      ) : finalStatus === "rejected" ? (
        <div className="app-surface-soft w-full max-w-4xl p-6">
          <p className="app-kicker">Confirmación recibida</p>
          <h2 className="mt-3 text-2xl font-semibold tracking-[-0.04em] text-[var(--app-ink)]">
            Gracias por avisar
          </h2>
          <p className="mt-3 text-sm text-[var(--app-muted)]">
            Hemos guardado vuestra respuesta. Esta invitación queda cerrada y no tendrá acceso a la app.
            Si cambiáis de planes, pedid a los novios que la reabran.
          </p>
        </div>
      ) : (
        <>
          {DEV_OPEN_PUBLIC_WEDDING && !invitado ? (
            <div className="w-full max-w-4xl rounded-[16px] border border-[var(--app-line)] bg-[rgba(255,255,255,0.72)] p-4 text-sm text-[var(--app-muted)]">
              Boda de prueba. Participas como invitado sin cuenta. Usa solo datos ficticios.
            </div>
          ) : null}
          <form
            onSubmit={onSubmit}
            className="app-panel w-full max-w-4xl space-y-6 p-5 sm:p-6"
          >
            <div>
              <span className="mb-3 block text-sm font-medium text-[var(--app-muted)]">¿Asistirás a la boda?</span>
              <div className="grid gap-3 sm:grid-cols-2">
                <label
                  className={`cursor-pointer rounded-[20px] border p-4 transition ${
                    attending === "si"
                      ? "border-[var(--app-ink)] bg-[var(--app-ink)] text-[#f8f7f3] shadow-[0_12px_28px_rgba(24,24,23,0.12)]"
                      : "border-[var(--app-line)] bg-white/72 hover:border-[var(--app-line-strong)]"
                  }`}
                >
                  <input
                    type="radio"
                    name="attending"
                    value="si"
                    checked={attending === "si"}
                    onChange={handleAttendingYes}
                    required
                    className="sr-only"
                  />
                  <span className="block text-lg font-semibold">Sí, allí estaré</span>
                  <span className={`mt-1 block text-sm ${attending === "si" ? "text-[#d8d6cf]" : "text-[var(--app-muted)]"}`}>
                    Completaré los datos de las personas que asistirán.
                  </span>
                </label>
                <label
                  className={`cursor-pointer rounded-[20px] border p-4 transition ${
                    attending === "no"
                      ? "border-[var(--app-ink)] bg-[var(--app-ink)] text-[#f8f7f3] shadow-[0_12px_28px_rgba(24,24,23,0.12)]"
                      : "border-[var(--app-line)] bg-white/72 hover:border-[var(--app-line-strong)]"
                  }`}
                >
                  <input
                    type="radio"
                    name="attending"
                    value="no"
                    checked={attending === "no"}
                    onChange={() => setAttending("no")}
                    required
                    className="sr-only"
                  />
                  <span className="block text-lg font-semibold">No podré asistir</span>
                  <span className={`mt-1 block text-sm ${attending === "no" ? "text-[#d8d6cf]" : "text-[var(--app-muted)]"}`}>
                    Avisaré a los novios para que puedan cerrar la organización.
                  </span>
                </label>
              </div>
            </div>

            {attending === "si" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="rsvp-adults" className="block text-sm text-[var(--app-muted)] mb-1">Adultos</label>
                  <input
                    type="number"
                    min={0}
                    id="rsvp-adults"
                    ref={adultsCountRef}
                    inputMode="numeric"
                    step={1}
                    value={numAdults}
                    onChange={(e) => setNumAdults(Math.max(0, Number(e.target.value || 0)))}
                    className="w-full p-3"
                    placeholder="0"
                  />
                </div>
                <div>
                  <label htmlFor="rsvp-children" className="block text-sm text-[var(--app-muted)] mb-1">Niños</label>
                  <input
                    type="number"
                    min={0}
                    id="rsvp-children"
                    ref={childrenCountRef}
                    inputMode="numeric"
                    step={1}
                    value={numChildren}
                    onChange={(e) => setNumChildren(Math.max(0, Number(e.target.value || 0)))}
                    className="w-full p-3"
                    placeholder="0"
                  />
                </div>
              </div>
            )}

            {attending === "si" && (
              <>
                {adults.length > 0 && (
                  <section>
                    <h2 className="text-lg font-semibold mb-3">Datos de adultos</h2>
                    <div className="space-y-3">
                      {adults.map((adult, idx) => (
                        <div key={`adult-${idx}`} className="rounded-[18px] border border-[var(--app-line)] bg-[rgba(255,255,255,0.72)] p-4">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <div className="md:col-span-2">
                              <label htmlFor={`adult-name-${idx}`} className="block text-sm text-[var(--app-muted)] mb-1">Nombre y apellidos</label>
                              <input
                                type="text"
                                id={`adult-name-${idx}`}
                                autoComplete={`section-adult-${idx} name`}
                                value={adult.fullName}
                                onChange={(e) => onAdultChange(idx, "fullName", e.target.value)}
                                className="w-full p-3"
                                placeholder={`Adulto ${idx + 1}`}
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                id={`adult-al-${idx}`}
                                type="checkbox"
                                checked={adult.hasAllergy}
                                onChange={(e) => onAdultChange(idx, "hasAllergy", e.target.checked)}
                              />
                              <label htmlFor={`adult-al-${idx}`} className="text-sm">
                                ¿Alergias o intolerancias?
                              </label>
                            </div>
                          </div>
                          <PersonIdentityChoice
                            id={`adult-identity-${idx}`}
                            person={adult}
                            holderToken={effectiveGuest.token}
                            onChoose={(value) => onAdultChange(idx, "isNewPerson", value)}
                          />
                          {idx > 0 ? (
                            <button
                              type="button"
                              className="mt-3 min-h-11 text-sm underline"
                              aria-label={`Quitar a ${adult.fullName.trim() || `Adulto ${idx + 1}`}`}
                              onClick={() => removeAdult(idx)}
                            >
                              Quitar de la lista
                            </button>
                          ) : null}
                          {adult.hasAllergy ? (
                            <div className="mt-3 space-y-2">
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {ALLERGY_OPTIONS.map((opt) => (
                                  <label
                                    key={opt.value}
                                    className="flex items-center gap-2 rounded-[12px] border border-[var(--app-line)] bg-[rgba(255,255,255,0.72)] px-2 py-1 text-sm"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={(adult.allergies || []).includes(opt.value)}
                                      onChange={(e) =>
                                        toggleAllergy(setAdults, idx, opt.value, e.target.checked)
                                      }
                                    />
                                    {opt.label}
                                  </label>
                                ))}
                              </div>
                              {(adult.allergies || []).includes("otro") ? (
                                <input
                                  className="w-full p-3"
                                  placeholder="Especifica otras alergias o intolerancias"
                                  value={adult.customAllergy ?? ""}
                                  onChange={(e) =>
                                    onAdultChange(
                                      idx,
                                      "customAllergy",
                                      e.target.value as AdultForm["customAllergy"]
                                    )
                                  }
                                />
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {children.length > 0 && (
                  <section>
                    <h2 className="text-lg font-semibold mb-3">Datos de niños</h2>
                    <div className="space-y-3">
                      {children.map((child, idx) => (
                        <div key={`child-${idx}`} className="rounded-[18px] border border-[var(--app-line)] bg-[rgba(255,255,255,0.72)] p-4">
                          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                            <div className="md:col-span-2">
                              <label htmlFor={`child-name-${idx}`} className="block text-sm text-[var(--app-muted)] mb-1">Nombre</label>
                              <input
                                type="text"
                                id={`child-name-${idx}`}
                                autoComplete={`section-child-${idx} name`}
                                value={child.fullName}
                                onChange={(e) => onChildChange(idx, "fullName", e.target.value)}
                                className="w-full p-3"
                                placeholder={`Niño/a ${idx + 1}`}
                              />
                            </div>
                            <div>
                              <label htmlFor={`child-age-${idx}`} className="block text-sm text-[var(--app-muted)] mb-1">Edad (opcional)</label>
                              <input
                                type="number"
                                min={0}
                                id={`child-age-${idx}`}
                                inputMode="numeric"
                                value={child.age ?? ""}
                                onChange={(e) =>
                                  onChildChange(
                                    idx,
                                    "age",
                                    e.target.value ? Number(e.target.value) : undefined
                                  )
                                }
                                className="w-full p-3"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                id={`child-al-${idx}`}
                                type="checkbox"
                                checked={child.hasAllergy}
                                onChange={(e) => onChildChange(idx, "hasAllergy", e.target.checked)}
                              />
                              <label htmlFor={`child-al-${idx}`} className="text-sm">
                                ¿Alergias o intolerancias?
                              </label>
                            </div>
                          </div>
                          <PersonIdentityChoice
                            id={`child-identity-${idx}`}
                            person={child}
                            holderToken={effectiveGuest.token}
                            onChoose={(value) => onChildChange(idx, "isNewPerson", value)}
                          />
                          <button
                              type="button"
                              className="mt-3 min-h-11 text-sm underline"
                              aria-label={`Quitar a ${child.fullName.trim() || `Niño/a ${idx + 1}`}`}
                              onClick={() => removeChild(idx)}
                            >
                              Quitar de la lista
                            </button>
                          {child.hasAllergy ? (
                            <div className="mt-3 space-y-2">
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {ALLERGY_OPTIONS.map((opt) => (
                                  <label
                                    key={opt.value}
                                    className="flex items-center gap-2 rounded-[12px] border border-[var(--app-line)] bg-[rgba(255,255,255,0.72)] px-2 py-1 text-sm"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={(child.allergies || []).includes(opt.value)}
                                      onChange={(e) =>
                                        toggleAllergy(setChildren, idx, opt.value, e.target.checked)
                                      }
                                    />
                                    {opt.label}
                                  </label>
                                ))}
                              </div>
                              {(child.allergies || []).includes("otro") ? (
                                <input
                                  className="w-full p-3"
                                  placeholder="Especifica otras alergias o intolerancias"
                                  value={child.customAllergy ?? ""}
                                  onChange={(e) =>
                                    onChildChange(
                                      idx,
                                      "customAllergy",
                                      e.target.value as ChildForm["customAllergy"]
                                    )
                                  }
                                />
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}

            <div>
              <label htmlFor="rsvp-note" className="block text-sm text-[var(--app-muted)] mb-1">
                {attending === "no" ? "Motivo de no asistencia" : "Nota adicional"}
              </label>
              <textarea
                id="rsvp-note"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                className="w-full p-3"
                placeholder={
                  attending === "no"
                    ? "Motivo de no asistencia (obligatorio)"
                    : "Dietas, horarios, carrito de bebé, lo que necesitéis contarnos"
                }
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="app-button-primary w-full text-center"
              >
                {saving ? "Guardando…" : "Enviar confirmación"}
              </button>
              {submitted ? (
                <p className="text-center text-sm text-emerald-600 mt-2">
                  Respuesta guardada correctamente.
                </p>
              ) : null}
              {submitError ? (
                <p role="alert" className="mt-2 text-center text-sm text-red-500">{submitError}</p>
              ) : null}
            </div>
          </form>

          {attending === "si" && previewCards.length > 0 ? (
            <div className="grid w-full max-w-4xl grid-cols-1 gap-3 sm:grid-cols-2">
              {previewCards.map((card) => (
                <article
                  key={card.id}
                  className="rounded-[18px] border border-[var(--app-line)] bg-[rgba(255,255,255,0.72)] px-4 py-3"
                >
                  <header className="text-sm opacity-80">
                    {card.type === "adulto" ? "Adulto" : "Niño/a"}
                  </header>
                  <div className="text-base font-medium">{card.label}</div>
                  {card.allergy ? (
                    <div className="text-xs opacity-80 mt-1">Alergias: {card.allergy}</div>
                  ) : null}
                </article>
              ))}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
