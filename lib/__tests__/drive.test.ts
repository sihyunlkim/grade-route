import { describe, expect, it } from "vitest";
import { uploadStudentPdf } from "../deliver";
import { DriveClient, DriveError, escapeQuery, multipart } from "../google/drive";

/** Minimal in-memory Drive that understands just the calls DriveClient makes. */
function fakeDrive() {
  const files: { id: string; name: string; parent: string; folder: boolean; size: number }[] = [];
  const calls: string[] = [];
  let n = 0;
  const fetchImpl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? "GET";
    calls.push(`${method} ${url.pathname}`);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer T");
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (method === "GET" && url.pathname === "/drive/v3/files") {
      const q = url.searchParams.get("q")!;
      const name = /name = '((?:[^'\\]|\\.)*)'/.exec(q)![1].replace(/\\(.)/g, "$1");
      const parent = /'((?:[^'\\]|\\.)*)' in parents/.exec(q)![1];
      const folder = q.includes("mimeType = ");
      return json({ files: files.filter((f) => f.name === name && f.parent === parent && f.folder === folder).map(({ id, name }) => ({ id, name })) });
    }
    if (method === "POST" && url.pathname === "/drive/v3/files") {
      const m = JSON.parse(String(init.body));
      const f = { id: `id${++n}`, name: m.name, parent: m.parents[0], folder: true, size: 0 };
      files.push(f);
      return json({ id: f.id, name: f.name, webViewLink: `https://drive/${f.id}` });
    }
    if (method === "POST" && url.pathname === "/upload/drive/v3/files") {
      const text = await (init.body as Blob).text();
      const m = JSON.parse(text.split("\r\n")[3]);
      const f = { id: `id${++n}`, name: m.name, parent: m.parents[0], folder: false, size: (init.body as Blob).size };
      files.push(f);
      return json({ id: f.id, name: f.name });
    }
    if (method === "PATCH") {
      const id = url.pathname.split("/").pop()!;
      const f = files.find((x) => x.id === id)!;
      f.size = (init.body as Uint8Array).length;
      return json({ id: f.id, name: f.name });
    }
    return new Response(JSON.stringify({ error: { message: "nope" } }), { status: 403, statusText: "Forbidden" });
  }) as typeof fetch;
  return { files, calls, drive: new DriveClient("T", fetchImpl) };
}

describe("Drive client", () => {
  it("creates GradeRoute/<id>_<name>/<file> and reuses folders", async () => {
    const { files, drive } = fakeDrive();
    const pdf = new Uint8Array([1, 2, 3]);
    const a = await uploadStudentPdf(drive, { id: "101", name: "김민준" }, "101_김민준_FAKE.pdf", pdf);
    const b = await uploadStudentPdf(drive, { id: "102", name: "김민준" }, "102_김민준_FAKE.pdf", pdf);
    expect(files.filter((f) => f.folder).map((f) => f.name)).toEqual(["GradeRoute", "101_김민준", "102_김민준"]);
    expect(a.folderId).not.toBe(b.folderId);
    expect(a.replaced).toBe(false);
  });

  it("replaces a file with the same name instead of duplicating it", async () => {
    const { files, drive } = fakeDrive();
    await uploadStudentPdf(drive, { id: "101", name: "A" }, "x.pdf", new Uint8Array([1]));
    const again = await uploadStudentPdf(drive, { id: "101", name: "A" }, "x.pdf", new Uint8Array([1, 2, 3, 4]));
    expect(again.replaced).toBe(true);
    const pdfs = files.filter((f) => !f.folder);
    expect(pdfs).toHaveLength(1);
    expect(pdfs[0].size).toBe(4);
  });

  it("surfaces Drive errors with the status", async () => {
    const { drive } = fakeDrive();
    await expect(drive.shareWithLink("id1")).rejects.toBeInstanceOf(DriveError);
  });

  it("calls the default fetch without binding it to the client (browser 'Illegal invocation')", async () => {
    const original = globalThis.fetch;
    let seenThis: unknown = "unset";
    globalThis.fetch = function (this: unknown) {
      seenThis = this; // eslint-disable-line @typescript-eslint/no-this-alias -- the receiver is what this test checks
      return Promise.resolve(new Response(JSON.stringify({ files: [] })));
    } as typeof fetch;
    try {
      await new DriveClient("T").findByName("x", "root", true);
    } finally {
      globalThis.fetch = original;
    }
    expect(seenThis === undefined || seenThis === globalThis).toBe(true);
  });

  it("escapes quotes in queries", () => {
    expect(escapeQuery("O'Brien\\x")).toBe("O\\'Brien\\\\x");
  });

  it("builds a multipart/related body", async () => {
    const { body, contentType } = multipart({ name: "a.pdf" }, new Uint8Array([37, 80, 68, 70]));
    const boundary = contentType.split("boundary=")[1];
    const text = await body.text();
    expect(text.startsWith(`--${boundary}\r\nContent-Type: application/json`)).toBe(true);
    expect(text).toContain('{"name":"a.pdf"}');
    expect(text).toContain("%PDF");
    expect(text.endsWith(`--${boundary}--`)).toBe(true);
  });
});
