import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Agenda from "./admin/Agenda";
import Presupuesto from "./admin/Presupuesto";
import ProgramaAdmin from "./admin/ProgramaAdmin";
import { createEmptyGestionTask, getGestionDocument, saveGestionDocument } from "./services/gestionTasksService";
import { createEmptyBudgetItem, getBudgetDocument, saveBudgetDocument } from "./services/guestBudgetService";
import { createEmptyProgramItem, getWeddingProgram, saveWeddingProgram } from "./services/programaService";

let root: Root;
let container: HTMLDivElement;
let confirmAnswer = true;

async function render(element: React.ReactNode) {
  const router = createMemoryRouter([{ path: "/w/:slug", element }], { initialEntries: ["/w/demo"] });
  await act(async () => root.render(<RouterProvider router={router} />));
}
const buttons = (text: string) =>
  [...container.querySelectorAll("button")].filter((item) => item.textContent?.trim() === text);
async function click(element: HTMLElement | undefined) {
  if (!element) throw new Error("No existe el elemento");
  await act(async () => element.click());
}
function field(label: string, index = 0) {
  const labels = [...container.querySelectorAll("label")];
  return labels.filter((item) => item.querySelector("span")?.textContent === label)[index]!.querySelector("input")!;
}
/** Teclea carácter a carácter sobre un campo seleccionado, como en el navegador. */
async function typeKeys(input: HTMLInputElement, text: string) {
  let typed = "";
  for (const key of text) {
    typed = typed === "" ? key : input.value + key;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, typed);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  confirmAnswer = true;
  vi.stubGlobal("confirm", () => confirmAnswer);
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("presupuesto", () => {
  const names = () => getBudgetDocument().items.map((item) => item.name);
  beforeEach(() => {
    saveBudgetDocument({
      items: [
        { ...createEmptyBudgetItem(0), name: "Finca", plannedAmount: 1000 },
        { ...createEmptyBudgetItem(1), name: "Flores", plannedAmount: 200 },
      ],
      updatedAt: 1,
    });
  });

  it.each(["12,50", "12.50"])("teclear %s guarda doce con cincuenta", async (text) => {
    await render(<Presupuesto />);
    await typeKeys(field("Pagado"), text);
    await click(buttons("Guardar presupuesto")[0]);
    expect(getBudgetDocument().items[0]?.paidAmount).toBe(12.5);
    expect(container.textContent).toContain("Pagado: 12,5 €");
  });

  it("un concepto nuevo se abre para editarlo y no se guarda sin nombre", async () => {
    await render(<Presupuesto />);
    await click(buttons("Añadir concepto")[0]);
    expect(names()).toEqual(["Finca", "Flores"]);
    expect(document.activeElement).toBe(field("Concepto", 2));
    expect(field("Concepto", 2).closest("details")?.open).toBe(true);

    await click(buttons("Guardar presupuesto")[0]);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Pon un nombre al concepto 3");
    await typeKeys(field("Concepto", 2), "Tarta");
    await click(buttons("Guardar presupuesto")[0]);
    expect(names()).toEqual(["Finca", "Flores", "Tarta"]);
  });

  it("mover o eliminar con un importe a medias no lo guarda", async () => {
    await render(<Presupuesto />);
    await typeKeys(field("Importe previsto"), "5");
    await click(buttons("Bajar")[0]);
    await click(buttons("Eliminar")[0]);
    expect(getBudgetDocument().items.map((item) => [item.name, item.plannedAmount])).toEqual([
      ["Finca", 1000],
      ["Flores", 200],
    ]);
    await click(buttons("Guardar presupuesto")[0]);
    expect(getBudgetDocument().items.map((item) => [item.name, item.plannedAmount])).toEqual([["Finca", 5]]);
  });

  it("pide confirmación antes de eliminar", async () => {
    confirmAnswer = false;
    await render(<Presupuesto />);
    await click(buttons("Eliminar")[0]);
    expect(names()).toEqual(["Finca", "Flores"]);
  });
});

describe("programa", () => {
  it("al ordenar por hora, la madrugada va después de la cena", async () => {
    saveWeddingProgram(
      [
        ["Fin de fiesta", "03:30"],
        ["Ceremonia", "12:00"],
        ["Barra libre", "00:30"],
        ["Cena", "21:00"],
        ["Sin hora", ""],
      ].map(([titulo, hora], index) => ({ ...createEmptyProgramItem(index), titulo: titulo!, hora: hora! }))
    );
    await render(<ProgramaAdmin />);
    await click(buttons("Ordenar por hora")[0]);
    expect(getWeddingProgram().map((item) => item.titulo)).toEqual([
      "Ceremonia",
      "Cena",
      "Barra libre",
      "Fin de fiesta",
      "Sin hora",
    ]);
  });

  it("pide confirmación antes de eliminar un evento guardado", async () => {
    saveWeddingProgram([{ ...createEmptyProgramItem(0), titulo: "Ceremonia" }]);
    confirmAnswer = false;
    await render(<ProgramaAdmin />);
    await click(buttons("Eliminar")[0]);
    expect(getWeddingProgram()).toHaveLength(1);
  });
});

describe("agenda", () => {
  const task = (title: string, order: number, extra = {}) => ({ ...createEmptyGestionTask(order), title, ...extra });
  const shown = () =>
    [...container.querySelectorAll<HTMLInputElement>('[aria-label="Título de la tarea"]')].map((input) => input.value);

  it("subir y bajar mueven la tarea dentro de su fase, aunque haya otras en medio", async () => {
    saveGestionDocument({
      tasks: [task("A", 0), task("Otra fase", 1, { phase: "recta_final" }), task("B", 2)],
      updatedAt: 1,
    });
    await render(<Agenda />);
    expect(shown()).toEqual(["A", "B", "Otra fase"]);
    expect(buttons("Subir").map((item) => item.disabled)).toEqual([true, false, true]);
    await click(buttons("Bajar")[0]);
    expect(shown()).toEqual(["B", "A", "Otra fase"]);
  });

  it("no ofrece mover una tarea cuando la fecha decide el orden", async () => {
    saveGestionDocument({
      tasks: [task("Tarde", 0, { dueDate: "2027-05-02" }), task("Pronto", 1, { dueDate: "2027-05-01" })],
      updatedAt: 1,
    });
    await render(<Agenda />);
    expect(shown()).toEqual(["Pronto", "Tarde"]);
    expect([...buttons("Subir"), ...buttons("Bajar")].every((item) => item.disabled)).toBe(true);
  });

  it("desmarcar una tarea borra su fecha de finalización, y borrar pide confirmación", async () => {
    saveGestionDocument({ tasks: [task("A", 0)], updatedAt: 1 });
    await render(<Agenda />);
    const done = () => container.querySelector<HTMLInputElement>('article input[type="checkbox"]')!;
    await click(done());
    expect(getGestionDocument().tasks[0]?.completedAt).toBeTypeOf("number");
    await click(done());
    expect(getGestionDocument().tasks[0]).toMatchObject({ completed: false });
    expect(getGestionDocument().tasks[0]?.completedAt).toBeUndefined();

    confirmAnswer = false;
    await click(buttons("Borrar")[0]);
    expect(getGestionDocument().tasks).toHaveLength(1);
  });
});
