import { describe, expect, it } from "vitest";
import { encodeFacePayload, parseFacePayload } from "../qr-payload";

describe("QR payload", () => {
  it("encodes the SPEC format", () => {
    expect(encodeFacePayload({ examCode: "E7K2", face: 3, totalFaces: 9 })).toBe("GS|E7K2|3|9");
  });

  it("round-trips", () => {
    const id = { examCode: "E7K2Q", face: 12, totalFaces: 12 };
    expect(parseFacePayload(encodeFacePayload(id))).toEqual({ ok: true, value: id });
  });

  it("rejects out-of-range faces when encoding", () => {
    expect(() => encodeFacePayload({ examCode: "E1", face: 0, totalFaces: 3 })).toThrow();
    expect(() => encodeFacePayload({ examCode: "E1", face: 4, totalFaces: 3 })).toThrow();
  });

  it.each([
    ["https://example.com", "expected 4 fields"],
    ["XX|E7K2|1|3", "unknown prefix"],
    ["GS|e7k2|1|3", "invalid exam code"],
    ["GS|E7K2|a|3", "not integers"],
    ["GS|E7K2|4|3", "out of range"],
    ["GS|E7K2|0|3", "out of range"],
  ])("gives a reason for %s", (text, reason) => {
    const r = parseFacePayload(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain(reason);
  });
});
