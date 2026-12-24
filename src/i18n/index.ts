import { ja } from "./messages/ja";
import { ko, type Messages } from "./messages/ko";
import { type Locale, useLocale } from "./locale";

export { LOCALES, type Locale, setLocale, useLocale } from "./locale";
export type { Messages } from "./messages/ko";

const MESSAGES: Record<Locale, Messages> = { ko, ja };

/** 지금 언어의 화면 문구. 문구는 화면별로 묶여 있고, 값이 들어가는 문구는 함수 */
export const useMessages = () => MESSAGES[useLocale()];
