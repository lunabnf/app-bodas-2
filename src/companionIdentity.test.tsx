import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadGuestRsvpForm,
  submitGuestRsvp,
  type AdultForm,
  type RsvpFormState,
} from "./application/guestParticipationService";
import type { Guest } from "./domain/guest";
import ConfirmarAsistencia from "./pages/ConfirmarAsistencia";
import { guardarInvitados, obtenerInvitados } from "./services/invitadosService";
import {
  createBaseInvitationForHolderGuest,
  evaluateGuestPublicAccessByToken,
  processInvitationRsvp,
  updateCompanionPersonalData,
} from "./services/invitationWorkflowService";
import { guardarMesas, obtenerMesas } from "./services/mesasService";
import { guardarRSVP, obtenerRSVP } from "./services/rsvpService";
import { useAuth } from "./store/useAuth";

const HOLDER = "holder-1";
const session = { token: HOLDER, nombre: "Ana", tipo: "Adulto" as const, grupoTipo: "otros" as const };
const person = (fullName: string): AdultForm => ({ fullName, hasAllergy: false, allergies: [] });

async function seedHolder(token = HOLDER, nombre = "Ana") {
  const holder: Guest = {
    id: token,
    token,
    nombre,
    tipo: "Adulto",
    grupo: "",
    grupoTipo: "otros",
    estado: "pendiente",
    esAdulto: true,
    invitationToken: token,
    invitationRole: "titular",
  };
  await guardarInvitados([...(await obtenerInvitados()), holder]);
  await createBaseInvitationForHolderGuest(holder);
}

const respond = (adults: AdultForm[], children: AdultForm[] = []) =>
  processInvitationRsvp({ holderToken: HOLDER, holderName: "Ana", attending: "si", adults, children });
const submit = (form: RsvpFormState) => submitGuestRsvp({ invitado: session, ...form });
const loadForm = async () => (await loadGuestRsvpForm(HOLDER))!;
const tokenOf = async (name: string) => (await obtenerInvitados()).find((guest) => guest.nombre === name)?.token;
const guestOf = async (token: string) => (await obtenerInvitados()).find((guest) => guest.token === token);

async function seatWithCaptain(token: string) {
  await guardarInvitados(
    (await obtenerInvitados()).map((guest) =>
      guest.token === token
        ? { ...guest, mesa: "1", assignmentState: "asignada" as const, accessState: "activado" as const }
        : guest
    )
  );
  await guardarMesas([
    {
      id: "1",
      nombre: "Mesa 1",
      tipoMesa: "redonda",
      capacidad: 8,
      orden: 0,
      templateCategory: "personalizado",
      collapsed: false,
      invitadosTokens: [token],
      captainToken: token,
    },
  ]);
}

beforeEach(async () => {
  localStorage.clear();
  await seedHolder();
});

describe("corregir el nombre de un acompañante", () => {
  it("el titular corrige una tilde y se conservan enlace, mesa y capitanía", async () => {
    await respond([person("Ana"), person("Luis Perez")]);
    const token = (await tokenOf("Luis Perez"))!;
    await seatWithCaptain(token);

    const form = await loadForm();
    form.adults[1]!.fullName = "Luis Pérez";
    await submit(form);
    await submit(await loadForm());

    expect(await obtenerInvitados()).toHaveLength(2);
    expect(await guestOf(token)).toMatchObject({ nombre: "Luis Pérez", mesa: "1", estado: "confirmado", accessState: "activado" });
    expect((await obtenerMesas())[0]).toMatchObject({ invitadosTokens: [token], captainToken: token });
    expect(evaluateGuestPublicAccessByToken(token).allowed).toBe(true);
  });

  it("si el acompañante corrige su ficha, el reenvío del titular la respeta", async () => {
    await respond([person("Ana"), person("Lius")]);
    const token = (await tokenOf("Lius"))!;
    await seatWithCaptain(token);
    await updateCompanionPersonalData({ guestToken: token, nombre: "Luis", alergias: [], intolerancias: "Kiwi" });

    const form = await loadForm();
    expect(form.adults[1]).toMatchObject({ fullName: "Luis", guestToken: token, customAllergy: "Kiwi" });
    await submit(form);

    expect(await obtenerInvitados()).toHaveLength(2);
    expect(await guestOf(token)).toMatchObject({ nombre: "Luis", intolerancias: "Kiwi", mesa: "1" });
    expect((await obtenerMesas())[0]?.captainToken).toBe(token);
  });

  it("corrige a un menor sin crear otra ficha", async () => {
    await respond([person("Ana")], [person("Lucia")]);
    const token = (await tokenOf("Lucia"))!;
    const form = await loadForm();
    form.children[0]!.fullName = "Lucía";
    await submit(form);
    expect(await guestOf(token)).toMatchObject({ nombre: "Lucía", tipo: "Niño", accessState: "no_permitido" });
    expect(await obtenerInvitados()).toHaveLength(2);
  });

  it("con dos homónimos, corregir o quitar uno no afecta al enlace del otro", async () => {
    await respond([person("Ana"), person("Luis"), person("Luis")]);
    const [first, second] = (await obtenerRSVP(HOLDER))!.detalles.slice(1).map((detail) => detail.guestToken!);

    const form = await loadForm();
    form.adults[2] = { ...form.adults[2]!, fullName: "Luis Gómez", isNewPerson: false };
    await submit(form);
    expect((await guestOf(first!))?.nombre).toBe("Luis");
    expect((await guestOf(second!))?.nombre).toBe("Luis Gómez");

    const next = await loadForm();
    next.adults.splice(1, 1);
    await submit({ ...next, numAdults: 2 });
    expect((await guestOf(first!))?.estado).toBe("rechazado");
    expect(await guestOf(second!)).toMatchObject({ nombre: "Luis Gómez", estado: "confirmado" });
  });
});

describe("sustituir a un acompañante", () => {
  it("no adivina: un nombre distinto exige indicar si es la misma persona", async () => {
    await respond([person("Ana"), person("Pedro")]);
    const before = await obtenerInvitados();
    const form = await loadForm();
    form.adults[1]!.fullName = "Marta";
    await expect(submit(form)).rejects.toThrow("misma persona que Pedro");
    form.adults[1]!.fullName = " ";
    await expect(submit(form)).rejects.toThrow("Escribe el nombre de Pedro");
    expect(await obtenerInvitados()).toEqual(before);
  });

  it("otra persona recibe un enlace nuevo, sin la mesa ni la capitanía anteriores", async () => {
    await respond([person("Ana"), person("Pedro")]);
    const pedro = (await tokenOf("Pedro"))!;
    await seatWithCaptain(pedro);
    const form = await loadForm();
    form.adults[1] = { ...form.adults[1]!, fullName: "Marta", isNewPerson: true };
    await submit(form);

    const marta = (await tokenOf("Marta"))!;
    expect(marta).not.toBe(pedro);
    expect((await guestOf(marta))?.mesa).toBeUndefined();
    expect(evaluateGuestPublicAccessByToken(pedro).allowed).toBe(false);
    expect((await obtenerMesas())[0]).toMatchObject({ invitadosTokens: [], captainToken: null });
  });

  it("un sustituto con el mismo nombre tampoco hereda el enlace", async () => {
    await respond([person("Ana"), person("Pedro")]);
    const pedro = (await tokenOf("Pedro"))!;
    const result = await respond([person("Ana"), { ...person("Pedro"), guestToken: pedro, isNewPerson: true }]);
    expect(result.activeGuestTokens).not.toContain(pedro);
    expect(result.cancelledGuestTokens).toEqual([pedro]);
  });

  it("escribir el nombre de otro acompañante no traspasa su identidad", async () => {
    await respond([person("Ana"), person("Pedro"), person("Marta")]);
    const [pedro, marta] = [(await tokenOf("Pedro"))!, (await tokenOf("Marta"))!];
    const row = { ...person("Marta"), guestToken: pedro };
    await expect(respond([person("Ana"), { ...row, isNewPerson: false }])).rejects.toThrow("ya tiene su propio acceso");
    const result = await respond([person("Ana"), { ...row, isNewPerson: true }]);
    expect(result.activeGuestTokens).toEqual([HOLDER, marta]);
  });
});

describe("identificadores no válidos", () => {
  it("rechaza los ajenos, repetidos, de otro tipo o del titular sin guardar nada", async () => {
    await respond([person("Ana"), person("Pedro")], [person("Lucía")]);
    await seedHolder("holder-2", "Otra titular");
    const before = await obtenerInvitados();
    const pedro = (await tokenOf("Pedro"))!;
    const lucia = (await tokenOf("Lucía"))!;
    const row = (guestToken: string) => ({ ...person("X"), guestToken });

    await expect(respond([person("Ana"), row("holder-2")])).rejects.toThrow("no corresponde");
    await expect(respond([person("Ana"), row("inventado")])).rejects.toThrow("no corresponde");
    await expect(respond([person("Ana"), row(lucia)])).rejects.toThrow("no corresponde");
    await expect(respond([person("Ana"), row(HOLDER)])).rejects.toThrow("no corresponde");
    await expect(respond([row(pedro)])).rejects.toThrow("no corresponde");
    await expect(respond([person("Ana"), row(pedro), row(pedro)])).rejects.toThrow("dos veces");
    expect(await obtenerInvitados()).toEqual(before);
  });
});

describe("formularios antiguos", () => {
  async function dropStoredTokens() {
    const rsvp = (await obtenerRSVP(HOLDER))!;
    await guardarRSVP({
      ...rsvp,
      detalles: rsvp.detalles.map((detail) => {
        const old = { ...detail };
        delete old.guestToken;
        return old;
      }),
    });
  }

  it("una respuesta guardada sin identificadores recupera el enlace al corregirla", async () => {
    await respond([person("Ana"), person("Luis Perez")]);
    const token = (await tokenOf("Luis Perez"))!;
    await dropStoredTokens();
    const form = await loadForm();
    form.adults[1]!.fullName = "Luis Pérez";
    await submit(form);
    expect((await guestOf(token))?.nombre).toBe("Luis Pérez");
    expect(await obtenerInvitados()).toHaveLength(2);
  });

  it("si hay homónimos no elige uno al azar", async () => {
    await respond([person("Ana"), person("Luis"), person("Luis")]);
    await dropStoredTokens();
    const form = await loadForm();
    expect(form.adults.map((adult) => adult.guestToken)).toEqual([HOLDER, undefined, undefined]);
  });
});

it("la pantalla pregunta quién es, permite quitar a alguien y conserva el enlace tras guardar", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await respond([person("Ana"), person("Pedro"), person("Marta")]);
  const [pedro, marta] = [(await tokenOf("Pedro"))!, (await tokenOf("Marta"))!];
  useAuth.setState({ invitado: session });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const field = (selector: string) => container.querySelector<HTMLInputElement>(selector)!;
  const type = (selector: string, value: string) =>
    act(async () => {
      const input = field(selector);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  try {
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={["/w/demo/rsvp"]}>
          <Routes>
            <Route path="/w/:slug/rsvp" element={<ConfirmarAsistencia />} />
          </Routes>
        </MemoryRouter>
      )
    );
    // Teclear otro número pasa por el campo vacío: no debe borrar a nadie.
    await type("#rsvp-adults", "");
    await type("#rsvp-adults", "4");
    expect([0, 1, 2, 3].map((index) => field(`#adult-name-${index}`).value)).toEqual(["Ana", "Pedro", "Marta", ""]);
    await type("#rsvp-adults", "3");

    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Quitar a Pedro"]')!.click());
    expect(field("#rsvp-adults").value).toBe("2");
    expect(field("#adult-name-1").value).toBe("Marta");

    await type("#adult-name-1", "Marta Ruiz");
    expect(container.textContent).toContain("¿Sigue siendo Marta?");
    await act(async () => field('input[name="adult-identity-1"]').click());
    await act(async () => container.querySelector("form")!.requestSubmit());

    expect(container.textContent).toContain("Respuesta guardada");
    expect(container.textContent).not.toContain("¿Sigue siendo");
    expect(await guestOf(marta)).toMatchObject({ nombre: "Marta Ruiz", estado: "confirmado" });
    expect((await guestOf(pedro))?.estado).toBe("rechazado");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    useAuth.setState({ invitado: null });
    vi.unstubAllGlobals();
  }
});
