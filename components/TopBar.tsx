"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { googleClientId } from "@/lib/google/auth";
import { connectGoogle, disconnectGoogle, useGoogleToken } from "@/lib/google/session";
import { LogoMark } from "./ui";

const NAV = [
  { href: "/", label: "시험지 준비" },
  { href: "/sort", label: "스캔 분류" },
  { href: "/students", label: "학생 명단" },
  { href: "/split", label: "장수대로 나누기" },
];

export function TopBar() {
  const path = usePathname();
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="wordmark">
          <span className="wordmark-mark"><LogoMark /></span>
          GradeRoute
        </Link>
        <nav className="mainnav" aria-label="주요 메뉴">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <GoogleChip />
      </div>
    </header>
  );
}

function GoogleChip() {
  const token = useGoogleToken();
  const [error, setError] = useState<string | null>(null);

  if (!token) {
    return (
      <div className="google-menu">
        <button
          type="button"
          className="google-chip"
          title={error ?? "Drive 업로드와 이메일 알림에만 필요해요"}
          onClick={async () => {
            setError(null);
            if (!googleClientId()) {
              setError(".env.local에 NEXT_PUBLIC_GOOGLE_CLIENT_ID가 없어요");
              return;
            }
            try {
              await connectGoogle();
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
            }
          }}
        >
          <b>G</b>
          Google 연결 안 됨
        </button>
        {error && <div className="google-menu-pop" role="alert"><span className="warn">{error}</span></div>}
      </div>
    );
  }
  return (
    <details className="google-menu">
      <summary className="google-chip">
        <b>G</b>
        Google 연결됨
      </summary>
      <div className="google-menu-pop">
        <span className="muted">권한: 이 앱이 만든 Drive 파일(drive.file)과 메일 보내기만. 새로고침하면 연결이 끊겨요.</span>
        <button type="button" className="btn" onClick={disconnectGoogle}>연결 끊기</button>
      </div>
    </details>
  );
}
