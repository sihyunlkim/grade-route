import { readFileSync } from "node:fs";
import { PDFDocument, degrees } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { generatePacket } from "../generate-packet";

const fontBytes = readFileSync("public/fonts/NotoSansKR-Regular-subset.ttf");

async function fakeOriginal(sizes: [number, number][], rotations: number[] = []) {
  const doc = await PDFDocument.create();
  sizes.forEach((s, i) => {
    const p = doc.addPage(s);
    if (rotations[i]) p.setRotation(degrees(rotations[i]));
  });
  return doc.save();
}

describe("generatePacket", () => {
  it("adds a cover and keeps original page sizes and rotations", async () => {
    const original = await fakeOriginal([[595, 842], [612, 792]], [0, 90]);
    const res = await generatePacket({ examName: "FAKE 시험", examCode: "E2222", originalPdf: original, fontBytes });
    const out = await PDFDocument.load(res.pdf);
    expect(res.totalFaces).toBe(3);
    expect(out.getPageCount()).toBe(3);
    expect(out.getPage(1).getSize()).toEqual({ width: 595, height: 842 });
    expect(out.getPage(2).getSize()).toEqual({ width: 612, height: 792 });
    expect(out.getPage(2).getRotation().angle).toBe(90);
  });

  it("duplex pads with blank faces", async () => {
    const original = await fakeOriginal([[595, 842], [595, 842], [595, 842]]);
    const res = await generatePacket({ examName: "FAKE", examCode: "E2222", originalPdf: original, fontBytes, duplex: true });
    expect(res.totalFaces).toBe(4);
    expect(res.physicalFaces).toBe(6);
    expect((await PDFDocument.load(res.pdf)).getPageCount()).toBe(6);
  });

  it("makes numbered copies, each a full set", async () => {
    const original = await fakeOriginal([[595, 842], [595, 842], [595, 842]]);
    const res = await generatePacket({ examName: "FAKE", examCode: "E2222", originalPdf: original, fontBytes, duplex: true, copies: 3 });
    expect(res.sets).toBe(3);
    expect(res.totalFaces).toBe(4);
    expect(res.physicalFaces).toBe(18);
    expect((await PDFDocument.load(res.pdf)).getPageCount()).toBe(18);
  });

  it("can make a cover-only packet", async () => {
    const res = await generatePacket({ examName: "FAKE", examCode: "E2222", fontBytes });
    expect(res.totalFaces).toBe(1);
  });
});
