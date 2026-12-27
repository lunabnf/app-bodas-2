import { beforeEach, describe, expect, it } from "vitest";
import type { BudgetItem, BudgetVariableSource } from "../domain/budget";
import type { Guest } from "../domain/guest";
import {
  createEmptyBudgetItem,
  getGuestBudgetSnapshot,
  recalculateGuestBudgetSnapshot,
  saveBudgetDocument,
} from "./guestBudgetService";

const guest = (id: string, tipo: Guest["tipo"]) =>
  ({ id, token: id, nombre: id, tipo, estado: "confirmado", grupo: "", esAdulto: tipo === "Adulto" }) as Guest;
const guests = [guest("a", "Adulto"), guest("b", "Adulto"), guest("c", "Niño")];

function perGuest(sourceType: BudgetVariableSource, unitPrice: number, active = true): BudgetItem {
  return {
    ...createEmptyBudgetItem(0),
    name: sourceType,
    type: "variable",
    active,
    variableConfig: { sourceType, unitPrice, plannedQuantity: 0 },
  };
}
const save = (...items: BudgetItem[]) => saveBudgetDocument({ items, updatedAt: 0 });

describe("coste estimado por invitados", () => {
  beforeEach(() => localStorage.clear());

  it("usa los precios del presupuesto y no 120 € y 60 €", () => {
    save(
      perGuest("confirmedAdults", 95),
      perGuest("confirmedChildren", 45),
      perGuest("confirmedGuests", 6),
      perGuest("confirmedAdults", 500, false),
      perGuest("requestedTransportSeats", 12),
      { ...createEmptyBudgetItem(5), name: "Finca", plannedAmount: 4500 },
    );
    expect(recalculateGuestBudgetSnapshot(guests)).toMatchObject({
      costeAdulto: 101,
      costeNino: 51,
      totalEstimado: 2 * 101 + 51,
    });
  });

  it("aplica un cambio de precio sin esperar a otra confirmación", () => {
    save(perGuest("confirmedAdults", 95));
    recalculateGuestBudgetSnapshot(guests);
    save(perGuest("confirmedAdults", 110));
    expect(getGuestBudgetSnapshot()).toMatchObject({ adultosConfirmados: 2, totalEstimado: 220 });
  });

  it("no inventa costes si el presupuesto está vacío", () => {
    save();
    expect(recalculateGuestBudgetSnapshot(guests).totalEstimado).toBe(0);
  });
});
