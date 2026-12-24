"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { type Locale, LOCALES, setLocale, useLocale, useMessages } from "@/i18n";

/** 버튼에는 그 언어로 쓴 이름을 보여줘, 지금 화면 언어를 못 읽는 사람도 자기 언어를 찾을 수 있게 함 */
const LOCALE_NAMES: Record<Locale, string> = { ko: "한국어", ja: "日本語" };

/**
 * 화면 언어를 바꾸는 버튼. 모든 화면 오른쪽 위에 떠 있고, 인쇄할 때는 숨김
 * 고른 언어는 기기에 남으므로 부스 기기를 한 번 바꿔 두면 다음 관람객도 그 언어로 시작함
 */
const LanguageToggle = () => {
  const locale = useLocale();
  const m = useMessages();
  // 그림 보드는 행사장에 띄워 두는 전시 화면이라 버튼을 두지 않음 (그 기기에 고른 언어는 그대로 따름)
  const isBoard = usePathname().startsWith("/board");

  // 화면 낭독기·번역 기능이 문서 언어를 따르도록 html의 lang도 맞춤 (서버는 기기 언어를 몰라 ko로 그림)
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  if (isBoard) return null;

  return (
    <div
      role="group"
      aria-label={m.common.language}
      className="fixed top-3 right-3 z-40 flex gap-1 rounded-full bg-background p-1 shadow-[3px_3px_6px_var(--neu-dark),-3px_-3px_6px_var(--neu-light)] print:hidden"
    >
      {LOCALES.map((value) => {
        const isActive = value === locale;
        return (
          <button
            key={value}
            type="button"
            lang={value}
            onClick={() => setLocale(value)}
            aria-pressed={isActive}
            className={`cursor-pointer rounded-full px-3 py-1 text-xs font-bold transition-colors sm:text-sm ${
              isActive ? "bg-ink text-background" : "text-muted hover:text-ink"
            }`}
          >
            {LOCALE_NAMES[value]}
          </button>
        );
      })}
    </div>
  );
};

export default LanguageToggle;
