/**
 * Step 6 texts: the parent email (sent with the Gmail API) and the short
 * KakaoTalk notice the teacher copies by hand. Pure functions, no I/O.
 */

export interface Notice {
  studentName: string;
  examName: string;
  folderLink: string;
  /** How the folder was shared; decides the sign-in hint. */
  shareMode: "account" | "link";
  /** Academy or teacher name shown as the sender. Optional. */
  senderName?: string;
}

const clean = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

export function emailContent(n: Notice): { subject: string; body: string } {
  const sender = clean(n.senderName ?? "");
  const subject = `${sender ? `[${sender}] ` : ""}${clean(n.studentName)} 학생 ${clean(n.examName)} 채점지`;
  const lines = [
    `안녕하세요, ${clean(n.studentName)} 학생 학부모님.`,
    "",
    `${clean(n.examName)} 채점지를 Google Drive에 올렸습니다. 아래 링크에서 확인하실 수 있습니다.`,
    "",
    n.folderLink,
    "",
    n.shareMode === "account"
      ? "이 메일을 받으신 주소의 Google 계정으로 로그인하면 열립니다."
      : "링크가 있으면 누구나 볼 수 있으니 다른 분께 전달하지 말아 주세요.",
  ];
  if (sender) lines.push("", sender);
  return { subject, body: lines.join("\n") };
}

/** One or two lines for the student's KakaoTalk room. */
export function kakaoText(n: Notice): string {
  const sender = clean(n.senderName ?? "");
  return `${sender ? `[${sender}] ` : ""}${clean(n.studentName)} ${clean(n.examName)} 채점지를 올렸어요. 확인해 주세요.\n${n.folderLink}`;
}

function utf8Base64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** RFC 2047 encoded-word for a header value that is not plain ASCII. */
export function encodeHeader(value: string): string {
  const v = clean(value);
  return /^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${utf8Base64(v)}?=`;
}

/** A complete plain-text MIME message. CR/LF in header values is removed (no header injection). */
export function buildMime(m: { to: string; subject: string; body: string }): string {
  const body = utf8Base64(m.body.replace(/\r?\n/g, "\r\n")).replace(/.{1,76}/g, "$&\r\n");
  return [
    `To: ${clean(m.to)}`,
    `Subject: ${encodeHeader(m.subject)}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    body,
  ].join("\r\n");
}

/** base64url without padding, as the Gmail API's `raw` field wants. */
export function toBase64Url(s: string): string {
  return utf8Base64(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
