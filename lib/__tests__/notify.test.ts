import { describe, expect, it } from "vitest";
import { GmailClient } from "../google/gmail";
import { buildMime, emailContent, encodeHeader, kakaoText, toBase64Url } from "../notify";

const n = { studentName: "가짜민준", examName: "가짜 중간고사", folderLink: "https://drive.google.com/drive/folders/F1", shareMode: "account" as const, senderName: "가짜학원" };

const fromB64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

describe("notice texts", () => {
  it("builds the email subject and body with the folder link", () => {
    const e = emailContent(n);
    expect(e.subject).toBe("[가짜학원] 가짜민준 학생 가짜 중간고사 채점지");
    expect(e.body).toContain("https://drive.google.com/drive/folders/F1");
    expect(e.body).toContain("Google 계정으로 로그인");
    expect(emailContent({ ...n, shareMode: "link" }).body).toContain("전달하지 말아");
  });

  it("builds a short KakaoTalk notice", () => {
    expect(kakaoText(n)).toBe("[가짜학원] 가짜민준 가짜 중간고사 채점지를 올렸어요. 확인해 주세요.\nhttps://drive.google.com/drive/folders/F1");
    expect(kakaoText({ ...n, senderName: "" })).toMatch(/^가짜민준 /);
  });
});

describe("MIME", () => {
  it("encodes Korean headers as RFC 2047 and leaves ASCII alone", () => {
    expect(encodeHeader("hello")).toBe("hello");
    const enc = encodeHeader("채점지");
    expect(enc).toMatch(/^=\?UTF-8\?B\?.+\?=$/);
    expect(fromB64(enc.slice(10, -2))).toBe("채점지");
  });

  it("builds a message whose body decodes back and cannot inject headers", () => {
    const mime = buildMime({ to: "p@example.com\r\nBcc: x@example.com", subject: "제목\nBcc: y@example.com", body: "첫 줄\n둘째 줄" });
    const [head, body] = mime.split("\r\n\r\n");
    expect(head.split("\r\n").filter((l) => /^Bcc/i.test(l))).toEqual([]);
    expect(head).toContain("To: p@example.com Bcc: x@example.com");
    expect(fromB64(body.replace(/\r\n/g, ""))).toBe("첫 줄\r\n둘째 줄");
  });

  it("base64url has no +, / or padding", () => {
    expect(toBase64Url("??>>~~")).not.toMatch(/[+/=]/);
  });
});

describe("GmailClient", () => {
  it("posts the raw message with the token", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const gmail = new GmailClient("T", (async (url: RequestInfo | URL, init: RequestInit = {}) => {
      seen = { url: String(url), init };
      return new Response(JSON.stringify({ id: "m1" }), { status: 200 });
    }) as typeof fetch);
    expect(await gmail.send({ to: "p@example.com", subject: "제목", body: "본문" })).toEqual({ id: "m1" });
    expect(seen!.url).toBe("https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    expect((seen!.init.headers as Record<string, string>).Authorization).toBe("Bearer T");
    const raw = JSON.parse(String(seen!.init.body)).raw as string;
    const mime = fromB64(raw.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (raw.length % 4)) % 4));
    expect(mime).toContain("To: p@example.com");
  });

  it("throws with Google's message on failure", async () => {
    const gmail = new GmailClient("T", (async () => new Response(JSON.stringify({ error: { message: "Insufficient Permission" } }), { status: 403 })) as typeof fetch);
    await expect(gmail.send({ to: "a@example.com", subject: "s", body: "b" })).rejects.toThrow("Insufficient Permission");
  });
});
