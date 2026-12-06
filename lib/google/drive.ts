/**
 * Minimal Drive v3 client over fetch. With the drive.file scope every call
 * only sees files and folders this app created, so lookups by name cannot
 * touch anything else in the teacher's Drive.
 */

export type Fetch = typeof fetch;

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const FOLDER = "application/vnd.google-apps.folder";

export class DriveError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface DriveFile {
  id: string;
  name: string;
  webViewLink?: string;
}

export class DriveClient {
  private fetchImpl: Fetch;

  constructor(
    private token: string,
    fetchImpl?: Fetch,
  ) {
    // Calling window.fetch as a method of another object throws "Illegal
    // invocation" in browsers, so the default goes through a plain call.
    this.fetchImpl = fetchImpl ?? ((input, init) => fetch(input, init));
  }

  private async call<T>(url: string, init: RequestInit = {}): Promise<T> {
    const res = await this.fetchImpl(url, {
      ...init,
      headers: { Authorization: `Bearer ${this.token}`, ...(init.headers ?? {}) },
    });
    if (!res.ok) {
      let detail = res.statusText;
      try {
        detail = (await res.json()).error?.message ?? detail;
      } catch {}
      throw new DriveError(`Drive ${res.status}: ${detail}`, res.status);
    }
    return (await res.json()) as T;
  }

  /** Finds a non-trashed item by exact name in a folder ("root" for My Drive). */
  async findByName(name: string, parentId: string, folder: boolean): Promise<DriveFile | null> {
    const q = [`name = '${escapeQuery(name)}'`, `'${escapeQuery(parentId)}' in parents`, "trashed = false", folder ? `mimeType = '${FOLDER}'` : `mimeType != '${FOLDER}'`].join(" and ");
    const params = new URLSearchParams({ q, fields: "files(id,name,webViewLink)", spaces: "drive", pageSize: "10" });
    const r = await this.call<{ files: DriveFile[] }>(`${API}/files?${params}`);
    return r.files[0] ?? null;
  }

  async ensureFolder(name: string, parentId = "root"): Promise<DriveFile> {
    const found = await this.findByName(name, parentId, true);
    if (found) return found;
    return this.call<DriveFile>(`${API}/files?fields=id,name,webViewLink`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, mimeType: FOLDER, parents: [parentId] }),
    });
  }

  /**
   * Uploads a PDF into a folder. If a file with the same name is already
   * there it is replaced in place, so its link stays the same.
   */
  async upsertPdf(folderId: string, name: string, bytes: Uint8Array): Promise<DriveFile & { replaced: boolean }> {
    const existing = await this.findByName(name, folderId, false);
    const fields = "fields=id,name,webViewLink";
    if (existing) {
      const f = await this.call<DriveFile>(`${UPLOAD}/files/${existing.id}?uploadType=media&${fields}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/pdf" },
        body: bytes as BodyInit,
      });
      return { ...f, replaced: true };
    }
    const { body, contentType } = multipart({ name, parents: [folderId], mimeType: "application/pdf" }, bytes);
    const f = await this.call<DriveFile>(`${UPLOAD}/files?uploadType=multipart&${fields}`, {
      method: "POST",
      headers: { "Content-Type": contentType },
      body,
    });
    return { ...f, replaced: false };
  }

  /** Read-only share with one Google account. Drive's own notification email is off: we send ours. */
  async shareWithUser(fileId: string, email: string): Promise<void> {
    await this.call(`${API}/files/${fileId}/permissions?sendNotificationEmail=false&fields=id`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "user", role: "reader", emailAddress: email }),
    });
  }

  /** Read-only "anyone with the link". */
  async shareWithLink(fileId: string): Promise<void> {
    await this.call(`${API}/files/${fileId}/permissions?fields=id`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "anyone", role: "reader" }),
    });
  }
}

/** Drive query strings quote with single quotes; backslash and quote must be escaped. */
export function escapeQuery(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export function multipart(metadata: object, bytes: Uint8Array): { body: Blob; contentType: string } {
  const boundary = `graderoute-${Math.random().toString(36).slice(2)}`;
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
    `--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`,
    bytes as BlobPart,
    `\r\n--${boundary}--`,
  ]);
  return { body, contentType: `multipart/related; boundary=${boundary}` };
}
