import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GradeRoute",
  description: "Sort scanned graded test sheets by student and deliver them to parents.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
