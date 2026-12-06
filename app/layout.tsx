import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "GradeRoute",
  description: "Sort scanned graded test sheets by student and deliver them to parents.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body>
        <header style={{ borderBottom: "1px solid var(--border)", background: "white" }}>
          <nav style={{ maxWidth: 1100, margin: "0 auto", padding: "12px 24px", display: "flex", gap: 20, alignItems: "baseline" }}>
            <strong>GradeRoute</strong>
            <Link href="/">1. 양식 만들기</Link>
            <Link href="/sort">2. 스캔 분류</Link>
            <Link href="/students">학생 명단</Link>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
