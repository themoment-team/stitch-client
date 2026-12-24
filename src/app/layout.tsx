import type { Metadata } from "next";
// 서버 컴포넌트라 클라이언트 전용 컴포넌트가 함께 묶인 @/components 대신 직접 가져옴
import LanguageToggle from "@/components/LanguageToggle";
import "./globals.css";

export const metadata: Metadata = {
  title: "Stitch",
  description: "픽셀 그림을 그리고 AI로 다듬어 스티커로 출력하는 서비스",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <LanguageToggle />
        {children}
      </body>
    </html>
  );
}
