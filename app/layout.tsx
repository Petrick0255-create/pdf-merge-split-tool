import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PDF 분할·합본 제작기",
  description: "PDF 합치기·나누기와 PDF↔PNG 변환을 서버 업로드 없이 브라우저에서 처리합니다.",
  other: {
    "codex-preview": "development",
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
