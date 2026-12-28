import type { Guest } from "../domain/guest";
import type { Allergy } from "./guestParticipationService";

const allergyLabels: Record<Allergy, string> = {
  gluten: "Gluten / Celiaquía",
  lacteos: "Lácteos",
  "frutos-secos": "Frutos secos",
  marisco: "Marisco",
  huevo: "Huevo",
  pescado: "Pescado",
  soja: "Soja",
  diabetes: "Diabetes",
  otro: "Otro",
};

type PersonWithNeeds = Pick<Guest, "alergias" | "intolerancias">;

/** Casillas marcadas, con el nombre del formulario. «Otro» no aporta nada si está explicado en el texto libre. */
export function getAllergyLabels({ alergias = [], intolerancias }: PersonWithNeeds): string[] {
  return alergias
    .filter((item) => item !== "otro" || !intolerancias?.trim())
    .map((item) => allergyLabels[item as Allergy] ?? item);
}

/** Todas las alergias y dietas de una persona: casillas marcadas y texto libre. */
export function getDietaryNeeds(person: PersonWithNeeds): string[] {
  const custom = person.intolerancias?.trim();
  return custom ? [...getAllergyLabels(person), custom] : getAllergyLabels(person);
}

/** Personas que asistirán y han indicado alguna alergia o dieta. */
export function getAttendeesWithNeeds(guests: Guest[]): Guest[] {
  return guests.filter(
    (guest) =>
      guest.estado === "confirmado" && guest.personaEstado !== "cancelada" && getDietaryNeeds(guest).length > 0
  );
}
