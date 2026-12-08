import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { chunkFileName, mergeInputs, naturalCompare, planChunks, splitMerged } from "../simple-split";

// 30x40 red JPEG (portrait).
const JPG = Uint8Array.from(Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAoAB4DASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDgqKKK8M/VAooooAKKKKACiiigAooooAKKKKAP/9k=", "base64"));

async function blankPdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([595, 842]);
  return doc.save();
}

describe("planChunks", () => {
  it("cuts evenly", () => {
    const p = planChunks(12, 4);
    expect(p.chunks.map((c) => [c.start, c.end])).toEqual([[0, 4], [4, 8], [8, 12]]);
    expect(p.remainder).toBe(0);
    expect(p.chunks.some((c) => c.short)).toBe(false);
  });
  it("marks a short last chunk", () => {
    const p = planChunks(10, 4);
    expect(p.chunks).toHaveLength(3);
    expect(p.chunks[2]).toMatchObject({ start: 8, end: 10, short: true });
    expect(p.remainder).toBe(2);
  });
  it("rejects a non-positive page count", () => {
    expect(() => planChunks(10, 0)).toThrow();
    expect(() => planChunks(10, 2.5)).toThrow();
  });
  it("handles an empty scan", () => {
    expect(planChunks(0, 4).chunks).toEqual([]);
  });
});

describe("naturalCompare", () => {
  it("orders numbered photos by number", () => {
    expect(["IMG_10.jpg", "IMG_2.jpg", "IMG_1.jpg"].sort(naturalCompare)).toEqual(["IMG_1.jpg", "IMG_2.jpg", "IMG_10.jpg"]);
  });
});

describe("chunkFileName", () => {
  it("numbers chunks with the exam name", () => {
    expect(chunkFileName(0, 12, "12월 모의고사")).toBe("12월 모의고사_01.pdf");
    expect(chunkFileName(99, 120, "시험")).toBe("시험_100.pdf");
  });
  it("uses the roster name when given", () => {
    expect(chunkFileName(0, 3, "시험", { id: "101", name: "가나다" })).toBe("101_가나다_시험.pdf");
  });
  it("falls back when the exam name is empty", () => {
    expect(chunkFileName(1, 3, "")).toBe("묶음_02.pdf");
  });
});

describe("mergeInputs + splitMerged", () => {
  it("keeps input order and turns each photo into one page", async () => {
    const merged = await mergeInputs([
      { kind: "pdf", bytes: await blankPdf(3) },
      { kind: "jpg", bytes: JPG },
      { kind: "pdf", bytes: await blankPdf(2) },
    ]);
    const doc = await PDFDocument.load(merged);
    expect(doc.getPageCount()).toBe(6);
    const photo = doc.getPage(3).getSize();
    expect(photo.height).toBeCloseTo(842);
    expect(photo.width).toBeCloseTo(842 * 30 / 40);
  });

  it("writes one PDF per chunk with the right page counts", async () => {
    const merged = await mergeInputs([{ kind: "pdf", bytes: await blankPdf(10) }]);
    const plan = planChunks(10, 4);
    const out = await splitMerged(merged, plan, "시험", [{ id: "101", name: "가" }]);
    expect(out.map((o) => o.fileName)).toEqual(["101_가_시험.pdf", "시험_02.pdf", "시험_03.pdf"]);
    const counts = await Promise.all(out.map(async (o) => (await PDFDocument.load(o.bytes)).getPageCount()));
    expect(counts).toEqual([4, 4, 2]);
  });
});
