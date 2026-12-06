import { describe, expect, it } from "vitest";
import { shareFolderWithParent } from "../deliver";
import { DriveError } from "../google/drive";

function fake(userFails: boolean, linkFails = false) {
  const calls: string[] = [];
  return {
    calls,
    drive: {
      async shareWithUser(id: string, email: string) {
        calls.push(`user ${id} ${email}`);
        if (userFails) throw new DriveError("invalidSharingRequest: no Google account", 400);
      },
      async shareWithLink(id: string) {
        calls.push(`link ${id}`);
        if (linkFails) throw new DriveError("forbidden", 403);
      },
    },
  };
}

describe("shareFolderWithParent", () => {
  it("shares with the parent's account when Drive accepts it", async () => {
    const f = fake(false);
    expect(await shareFolderWithParent(f.drive, "F1", " p@example.com ")).toEqual({ mode: "account", email: "p@example.com" });
    expect(f.calls).toEqual(["user F1 p@example.com"]);
  });

  it("falls back to a link for that folder only when the account share fails", async () => {
    const f = fake(true);
    const r = await shareFolderWithParent(f.drive, "F1", "p@example.com");
    expect(r.mode).toBe("link");
    expect(r.mode === "link" && r.reason).toContain("no Google account");
    expect(f.calls).toEqual(["user F1 p@example.com", "link F1"]);
  });

  it("shares nothing without a parent email", async () => {
    const f = fake(false);
    expect((await shareFolderWithParent(f.drive, "F1", "")).mode).toBe("none");
    expect(f.calls).toEqual([]);
  });

  it("reports an error when the link share fails too", async () => {
    await expect(shareFolderWithParent(fake(true, true).drive, "F1", "p@example.com")).rejects.toThrow("forbidden");
  });
});
