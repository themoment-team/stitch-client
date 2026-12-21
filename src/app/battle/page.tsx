"use client";

import dynamic from "next/dynamic";

// 새로고침해도 같은 방으로 돌아오도록 탭 저장소(sessionStorage)를 처음 그릴 때 읽으므로 브라우저에서만 그림
const BattlePage = dynamic(() => import("@/pageContainer/BattlePage"), { ssr: false });

export default function Battle() {
  return <BattlePage />;
}
