import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canViewDataUrl, dataUrlToBlob, downloadDataUrl, openDataUrl } from "./blobFiles";

const PNG = "data:image/png;base64,iVBORw==";
const DOCX = "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,UEsDBA==";
let blobs: Blob[];
let clicks: HTMLAnchorElement[];

beforeEach(() => {
  vi.useFakeTimers();
  blobs = [];
  clicks = [];
  URL.createObjectURL = vi.fn((blob: Blob) => { blobs.push(blob); return "blob:test"; });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    clicks.push(this);
  });
});
afterEach(() => vi.useRealTimers());

describe("openDataUrl", () => {
  it("abre la foto con una URL blob en otra pestaña y la libera después", () => {
    openDataUrl(PNG);
    expect(clicks[0]).toMatchObject({ href: "blob:test", target: "_blank", rel: "noopener noreferrer" });
    expect(blobs[0]).toMatchObject({ type: "image/png", size: 4 });
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
  });

  it.each(["image/svg+xml", "text/html", ""])("no abre %s, que podría ejecutar scripts", (type) => {
    const url = `data:${type};base64,PHN2Zz4=`;
    expect(canViewDataUrl(url)).toBe(false);
    expect(() => openDataUrl(url)).toThrow(/previsualizar/);
    expect(clicks).toHaveLength(0);
  });
});

describe("downloadDataUrl", () => {
  it.each([
    ["contrato.docx", DOCX, 4],
    ["plano.pdf", "data:application/pdf;base64,JVBERg==", 4],
    ["datos.csv", "data:text/csv;charset=utf-8;base64,YSxi", 3],
    ["sin-extension", "data:application/octet-stream;base64,AAEC/w==", 4],
    ["logo.svg", "data:image/svg+xml;base64,PHN2Zz4=", 5],
  ])("descarga %s con su nombre y todos sus bytes", (name, url, size) => {
    downloadDataUrl(url, name);
    expect(clicks[0]).toMatchObject({ href: "blob:test", download: name });
    expect(blobs[0]?.size).toBe(size);
  });

  it("avisa si el contenido falta o está dañado", () => {
    expect(() => dataUrlToBlob("")).toThrow(/no está disponible/);
    expect(() => dataUrlToBlob("data:image/png;base64,***")).toThrow(/dañado/);
  });
});
