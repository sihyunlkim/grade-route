import type { Metadata } from "next";
import "@fontsource/noto-sans-kr/400.css";
import "@fontsource/noto-sans-kr/700.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/700.css";
import "./globals.css";
import { TopBar } from "@/components/TopBar";

export const metadata: Metadata = {
  title: "GradeRoute",
  description: "Sort scanned graded test sheets by student and deliver them to parents.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body>
        <TopBar />
        {children}
        <footer className="footer">학생 정보는 서버로 전송되지 않아요.</footer>
      </body>
    </html>
  );
}
