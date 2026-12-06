"use client";

import { ROOT_FOLDER, ShareResult, UploadResult, shareFolderWithParent, studentFolderName, uploadStudentPdf } from "@/lib/deliver";
import { DriveClient } from "@/lib/google/drive";
import { connectGoogle, currentToken } from "@/lib/google/session";
import type { Built } from "./ScanSorter";
import { Bubble, Status } from "./ui";

export type UploadStatus =
  | { state: "waiting" }
  | { state: "uploading" }
  | { state: "done"; result: UploadResult; share?: ShareResult; shareError?: string }
  | { state: "error"; message: string };

/**
 * Step 5: put every student's PDF in their own Drive folder
 * (GradeRoute/<id>_<name>/). Signs in first when needed.
 */
export async function uploadAll(
  built: Built[],
  onStatus: (fileName: string, s: UploadStatus) => void,
  opts: { shareWithParents: boolean },
): Promise<void> {
  const token = currentToken() ?? (await connectGoogle());
  const drive = new DriveClient(token.token);
  const root = await drive.ensureFolder(ROOT_FOLDER);
  for (const b of built) onStatus(b.fileName, { state: "waiting" });
  for (const b of built) {
    onStatus(b.fileName, { state: "uploading" });
    try {
      const result = await uploadStudentPdf(drive, b.student, b.fileName, b.bytes, root.id);
      let share: ShareResult | undefined;
      let shareError: string | undefined;
      if (opts.shareWithParents) {
        try {
          share = await shareFolderWithParent(drive, result.folderId, b.student.parentEmail);
        } catch (e) {
          shareError = e instanceof Error ? e.message : String(e);
        }
      }
      onStatus(b.fileName, { state: "done", result, share, shareError });
    } catch (e) {
      onStatus(b.fileName, { state: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }
}

function ShareNote({ st }: { st: Extract<UploadStatus, { state: "done" }> }) {
  if (st.shareError) return <span className="note warn" title={st.shareError}>공유 실패</span>;
  if (!st.share) return null;
  const label = { account: "학부모 계정 공유", link: "링크 공유", none: "공유 안 함" }[st.share.mode];
  const title = st.share.mode === "account" ? st.share.email : st.share.reason;
  return <span className={`note${st.share.mode === "none" ? " warn" : ""}`} title={title}>{label}</span>;
}

/** Per-student upload list, as in the "Google Drive에 올리는 중" design state. */
export function UploadList({ built, status }: { built: Built[]; status: Record<string, UploadStatus> }) {
  const done = built.filter((b) => status[b.fileName]?.state === "done").length;
  const finished = built.every((b) => ["done", "error"].includes(status[b.fileName]?.state ?? ""));
  return (
    <div className="stack" style={{ gap: 8 }}>
      <b>{finished ? "학생별 폴더에 저장했어요" : "Google Drive에 올리는 중"}</b>
      <div className="dots" aria-label={`${done}/${built.length} 완료`}>
        {built.map((b) => (
          <Bubble key={b.fileName} filled={status[b.fileName]?.state === "done"} tone={status[b.fileName]?.state === "error" ? "warn" : "navy"} size={9} />
        ))}
        <span style={{ marginLeft: 4 }}>{done}/{built.length}</span>
      </div>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 }}>
        {built.map((b) => {
          const st = status[b.fileName] ?? { state: "waiting" };
          return (
            <li key={b.fileName} className="row" style={{ flexWrap: "nowrap", borderTop: "1px solid var(--line)", paddingTop: 6 }}>
              <span className="student-id spacer" style={{ minWidth: 0 }}>
                <span className="mono" style={{ fontSize: 20, lineHeight: "26px" }}>{b.student.id}</span>
                <b style={{ fontSize: 14, overflow: "hidden", textOverflow: "ellipsis" }}>{b.student.name}</b>
              </span>
              {st.state === "done" && (
                st.result.folderLink ? (
                  <a href={st.result.folderLink} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
                    <Status kind="ready">{st.result.replaced ? "교체 완료" : "업로드 완료"}</Status>
                  </a>
                ) : (
                  <Status kind="ready">업로드 완료</Status>
                )
              )}
              {st.state === "done" && <ShareNote st={st} />}
              {st.state === "uploading" && <Status kind="muted">올리는 중</Status>}
              {st.state === "waiting" && <Status kind="muted">대기 중</Status>}
              {st.state === "error" && <span className="status status-review" title={st.message}>실패</span>}
            </li>
          );
        })}
      </ul>
      {built.some((b) => status[b.fileName]?.state === "error") && (
        <ul className="warn" style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
          {built.filter((b) => status[b.fileName]?.state === "error").map((b) => {
            const st = status[b.fileName] as Extract<UploadStatus, { state: "error" }>;
            return <li key={b.fileName}>{b.student.id}: {st.message}</li>;
          })}
        </ul>
      )}
      <span className="note">{ROOT_FOLDER}/{built[0] ? studentFolderName(built[0].student.id, built[0].student.name) : "<번호>_<이름>"}/ 처럼 학생마다 폴더가 따로 있어요.</span>
    </div>
  );
}
