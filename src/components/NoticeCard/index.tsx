import { useLocale, useMessages } from "@/i18n";

/** 시작·출력 화면 아래에 두는 저작권 및 이용 안내 (스티커 용도와 저작권 책임) */
const NoticeCard = () => {
  const locale = useLocale();
  const { notice } = useMessages();

  return (
    <section className="flex w-full max-w-3xl flex-col gap-2 border-t border-hairline pt-5 text-left text-xs font-medium text-muted sm:text-sm">
      <h2 className="font-bold text-ink">{notice.title}</h2>
      {/* 띄어쓰기가 없는 일본어는 단어 단위로 묶으면 카드 밖으로 넘치므로 한국어에서만 묶음 */}
      <ul className={`flex list-disc flex-col gap-1.5 pl-5 ${locale === "ko" ? "break-keep" : ""}`}>
        {notice.items.map(({ before, strong, after }, index) => (
          <li key={index}>
            {before}
            {strong && <strong className="font-bold text-ink">{strong}</strong>}
            {after}
          </li>
        ))}
      </ul>
    </section>
  );
};

export default NoticeCard;
