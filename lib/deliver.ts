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
