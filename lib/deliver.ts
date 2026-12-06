import { DriveClient } from "./google/drive";

/** Drive layout (SPEC.md 5.11): GradeRoute / <번호>_<이름> / <file>.pdf */
export const ROOT_FOLDER = "GradeRoute";

export function studentFolderName(id: string, name: string): string {
  return `${id}_${name}`.replace(/[\\/]/g, "").trim();
}

export interface UploadResult {
  folderId: string;
  folderLink?: string;
  fileId: string;
  fileLink?: string;
  replaced: boolean;
}

export async function uploadStudentPdf(
  drive: DriveClient,
  student: { id: string; name: string },
  fileName: string,
  bytes: Uint8Array,
  rootId?: string,
): Promise<UploadResult> {
  const root = rootId ?? (await drive.ensureFolder(ROOT_FOLDER)).id;
  const folder = await drive.ensureFolder(studentFolderName(student.id, student.name), root);
  const file = await drive.upsertPdf(folder.id, fileName, bytes);
  return { folderId: folder.id, folderLink: folder.webViewLink, fileId: file.id, fileLink: file.webViewLink, replaced: file.replaced };
}

export type ShareResult =
  | { mode: "account"; email: string }
  | { mode: "link"; reason: string }
  | { mode: "none"; reason: string };

/**
 * Sharing rule (DECISIONS.md, 2026-12-06): give the parent's Google account
 * read access to the student's folder. If Drive refuses (for example the
 * address is not a Google account), share that one folder by link instead,
 * so the parent still gets it. No parent email: nothing is shared.
 */
export async function shareFolderWithParent(
  drive: Pick<DriveClient, "shareWithUser" | "shareWithLink">,
  folderId: string,
  parentEmail: string,
): Promise<ShareResult> {
  const email = parentEmail.trim();
  if (!email) return { mode: "none", reason: "no parent email in the roster" };
  try {
    await drive.shareWithUser(folderId, email);
    return { mode: "account", email };
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    await drive.shareWithLink(folderId);
    return { mode: "link", reason: `account share failed (${reason})` };
  }
}
