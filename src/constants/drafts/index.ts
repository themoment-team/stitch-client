import type { DraftTemplate } from "@/types";
import { ANIMAL_DRAFTS } from "./animals";
import { CHARACTER_DRAFTS } from "./characters";
import { FOOD_DRAFTS } from "./food";
import { JA_DRAFT_ALIASES } from "./jaAliases";
import { NATURE_DRAFTS } from "./nature";
import { OBJECT_DRAFTS } from "./objects";

/**
 * 미리 그려 둔 도안 라이브러리
 * rows(16×16)의 각 글자는 palette의 색, "."은 빈 칸
 * 캔버스에서는 정수 배율로 키워 가운데에 두고, rows32가 있으면 캔버스를 더 많이 채우는 쪽을 사용 (utils/draft.ts)
 * 일본어 별칭은 도안 파일마다 섞지 않고 jaAliases.ts에 모아 두고 여기서 합침
 */
export const DRAFT_LIBRARY: DraftTemplate[] = [
  ...ANIMAL_DRAFTS,
  ...FOOD_DRAFTS,
  ...NATURE_DRAFTS,
  ...CHARACTER_DRAFTS,
  ...OBJECT_DRAFTS,
].map((template) => ({ ...template, aliases: [...template.aliases, ...(JA_DRAFT_ALIASES[template.id] ?? [])] }));
