import { describe, expect, it } from "vitest";
import {
  adjustCrop,
  assignExportNames,
  createDocument,
  createPacket,
  createPage,
  cropRectangle,
  fitsPdfLimit,
  getReadiness,
  movePage,
  pageCapacity,
  parseLimitKb,
  prepareIndependentFiles,
  rotatePage,
  withPages,
} from "../src/packet";

function photo(id: string) {
  return createPage({ id, format: "jpeg", width: 1200, height: 1600 });
}

describe("LimitPack documents", () => {
  it("uses decimal units and excludes files equal to the upload limit", () => {
    expect(parseLimitKb("500")).toBe(500_000);
    expect(parseLimitKb(" 1000 ")).toBe(1_000_000);
    expect(parseLimitKb("20000")).toBe(20_000_000);
    for (const value of ["", "0", "20.5", "-20", "2e3", "20001", "NaN"]) {
      expect(parseLimitKb(value)).toBeNull();
    }
    expect(fitsPdfLimit(499_999, 500_000)).toBe(true);
    expect(fitsPdfLimit(500_000, 500_000)).toBe(false);
    expect(fitsPdfLimit(0, 500_000)).toBe(false);
    expect(fitsPdfLimit(1.5, 500_000)).toBe(false);
  });

  it("gives every document its own limit and evaluates the measured output", () => {
    const first = createDocument("a", "Certificate", [photo("p")]);
    const second = { ...createDocument("b", "Transcript", [photo("q")]), limitBytes: 500_000 };
    expect(first.limitBytes).toBe(1_000_000);
    expect(getReadiness({ ...first, output: { id: "a1", bytes: 600_000 } })).toBe("ready");
    expect(getReadiness({ ...second, output: { id: "b1", bytes: 600_000 } })).toBe("over-limit");
    expect(getReadiness(createDocument("c", "Empty", []))).toBe("empty");
    expect(getReadiness(first)).toBe("edit");
  });

  it("counts pages across the packet and invalidates only the edited output", () => {
    const first = {
      ...createDocument("a", "Certificate", [photo("p")]),
      output: { id: "a1", bytes: 400_000 },
    };
    const second = createDocument("b", "Transcript", Array.from({ length: 23 }, (_, i) => photo(String(i))));
    expect(pageCapacity({ ...createPacket(), documents: [first, second] })).toBe(0);
    expect(withPages(first, [rotatePage(first.pages[0]!)])).toEqual(
      expect.objectContaining({ output: undefined }),
    );
    expect(first.output.bytes).toBe(400_000);
  });

  it("moves pages in order and computes a crop after rotating", () => {
    const first = photo("a");
    const second = photo("b");
    expect(movePage([first, second], 0, 1).map(({ id }) => id)).toEqual(["b", "a"]);
    expect(movePage([first, second], 0, -1)).toEqual([first, second]);
    const edited = adjustCrop(adjustCrop(rotatePage(first), "left", 0.1), "bottom", 0.2);
    expect(cropRectangle(edited)).toEqual({ originX: 160, originY: 0, width: 1440, height: 960 });
    expect(rotatePage(rotatePage(rotatePage(rotatePage(first)))).turns).toBe(0);
  });

  it("uses safe, non-colliding names even when the destination already has matching files", () => {
    const docs = [
      createDocument("a", "Certificate.pdf", []),
      createDocument("b", "CERTIFICATE", []),
      createDocument("c", "report/2026", []),
    ];
    expect(assignExportNames(docs, ["certificate.pdf", "report_2026.pdf"])).toEqual([
      "Certificate (2).pdf", "CERTIFICATE (3).pdf", "report_2026 (2).pdf",
    ]);
  });

  it("records each independent write and can retry only the failed file", async () => {
    const writes: string[] = [];
    const results = await prepareIndependentFiles(["a", "b", "c"], async (id) => {
      writes.push(id);
      if (id === "b") throw new Error("storage full");
      return id + ".pdf";
    });
    expect(writes).toEqual(["a", "b", "c"]);
    expect(results).toEqual([
      { id: "a", name: "a.pdf" },
      { id: "b", name: null },
      { id: "c", name: "c.pdf" },
    ]);
    expect(await prepareIndependentFiles(results.filter((row) => row.name === null).map((row) => row.id),
      async (id) => id + ".pdf")).toEqual([{ id: "b", name: "b.pdf" }]);
  });
});
