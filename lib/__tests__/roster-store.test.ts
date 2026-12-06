import { describe, expect, it } from "vitest";
import { deserializeRoster, serializeRoster } from "../roster-store";

describe("roster storage format", () => {
  const s = { id: "101", name: "김민준", school: "가짜중", grade: "2", parentEmail: "a@example.com", chatRoom: "방" };

  it("round-trips", () => {
    const raw = serializeRoster([s], new Date("2026-12-06T00:00:00Z"));
    expect(deserializeRoster(raw)).toEqual({ students: [s], savedAt: "2026-12-06T00:00:00.000Z" });
  });

  it("treats missing, broken or unknown data as an empty list", () => {
    expect(deserializeRoster(null).students).toEqual([]);
    expect(deserializeRoster("{not json").students).toEqual([]);
    expect(deserializeRoster(JSON.stringify({ version: 9, students: [s] })).students).toEqual([]);
  });

  it("fills missing fields with empty strings", () => {
    const raw = JSON.stringify({ version: 1, savedAt: "x", students: [{ id: "101", name: "A" }] });
    expect(deserializeRoster(raw).students[0]).toEqual({ id: "101", name: "A", school: "", grade: "", parentEmail: "", chatRoom: "" });
  });
});

describe("isBlankStudent", () => {
  it("is true only when every field is empty", async () => {
    const { emptyStudent, isBlankStudent } = await import("../roster");
    expect(isBlankStudent(emptyStudent())).toBe(true);
    expect(isBlankStudent({ ...emptyStudent(), school: " " })).toBe(true);
    expect(isBlankStudent({ ...emptyStudent(), name: "가짜" })).toBe(false);
  });
});
