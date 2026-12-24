import { useSyncExternalStore } from "react";

/** 화면 문구 언어. 국제 교류일에 일본인 관람객도 쓸 수 있도록 일본어를 둠 */
export const LOCALES = ["ko", "ja"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "ko";

/** 고른 언어를 기기에 남겨, 부스 기기를 한 번 바꿔 두면 다음 관람객도 같은 언어로 쓰게 함 */
const LOCALE_STORAGE_KEY = "stitch:locale";

const isLocale = (value: unknown): value is Locale => LOCALES.includes(value as Locale);

const listeners = new Set<() => void>();

/** 저장소를 쓸 수 없는 브라우저에서 고른 언어 */
let fallbackLocale: Locale | null = null;

/**
 * 저장된 언어가 없으면 브라우저 언어를 따름
 * 부스 기기는 한국어라 그대로 한국어로 시작하고, QR로 공유 페이지를 여는 일본인 관람객의 폰은 일본어로 열림
 */
const readLocale = (): Locale => {
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isLocale(stored)) return stored;
  } catch {
    // 저장소를 쓸 수 없으면 브라우저 언어만 봄
  }
  return navigator.language.toLowerCase().startsWith("ja") ? "ja" : DEFAULT_LOCALE;
};

export const setLocale = (locale: Locale) => {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // 저장소를 쓸 수 없으면 이번 화면에서만 바뀌도록 아래 알림만 보냄
    fallbackLocale = locale;
  }
  document.documentElement.lang = locale;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  // 다른 탭(같이 하기 등)에서 바꾼 언어도 따라감
  const handleStorage = (event: StorageEvent) => {
    if (event.key === LOCALE_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
};

const getSnapshot = () => fallbackLocale ?? readLocale();

/** 서버에서 그릴 때는 기기 언어를 알 수 없으므로 한국어로 그리고, 브라우저에서 바로 저장된 언어로 바꿈 */
const getServerSnapshot = () => DEFAULT_LOCALE;

export const useLocale = () => useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
