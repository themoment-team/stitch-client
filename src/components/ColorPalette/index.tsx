import { useCallback, useId, useState } from "react";
import { PALETTE } from "@/constants";
import { useMessages } from "@/i18n";
import ToolButton from "../ToolButton";

interface ColorPaletteProps {
  value: string;
  onChange: (color: string) => void;
  /** 기본 팔레트와 탭으로 바꿔 볼 수 있는 색 (도안에 쓰인 색 등). 비어 있으면 탭 없이 기본 팔레트만 보임 */
  suggestedColors?: string[];
  /** 추가 색 탭에 붙일 이름 */
  suggestedLabel?: string;
  /**
   * 추가 색의 출처 (도안 등). 이 값이 바뀌면 추가 색 탭을 다시 먼저 보여줌
   * 색 구성이 같은 새 도안으로 바뀌어도 알아챌 수 있도록 색 목록과 따로 받음. 없으면 색 목록으로 비교
   */
  suggestedSource?: unknown;
  disabled?: boolean;
  /** 브라우저 기본 색상 선택기가 열리고 닫힐 때 */
  onPickerOpenChange?: (open: boolean) => void;
}

const selectedStyles = "ring-2 ring-ink ring-offset-2 ring-offset-background";
const swatchStyles =
  "aspect-square w-full max-w-10 cursor-pointer rounded-full shadow-[3px_3px_6px_var(--neu-dark),-3px_-3px_6px_var(--neu-light)] transition-transform duration-200 hover:scale-110 active:scale-90";

interface SwatchProps {
  color: string;
  /** 화면 낭독기가 읽을 이름 */
  label: string;
  selected: boolean;
  disabled: boolean;
  onSelect: (color: string) => void;
}

const Swatch = ({ color, label, selected, disabled, onSelect }: SwatchProps) => (
  <button
    type="button"
    className={`${swatchStyles} border border-black/5 ${selected ? selectedStyles : ""}`}
    style={{ backgroundColor: color }}
    onClick={() => onSelect(color)}
    disabled={disabled}
    aria-label={label}
    aria-pressed={selected}
  />
);

const ColorPalette = ({
  value,
  onChange,
  suggestedColors = [],
  suggestedLabel,
  suggestedSource,
  disabled = false,
  onPickerOpenChange,
}: ColorPaletteProps) => {
  const tabsLabelId = useId();
  // 빈 문자열을 넘겨도 이름 없는 버튼이 되지 않도록 함
  const m = useMessages();
  const suggestedTabLabel = suggestedLabel || m.palette.suggestedFallback;

  const hasSuggested = suggestedColors.length > 0;
  // 새 도안이 생기면(추가 색의 출처가 바뀌면) 바로 따라 그릴 수 있도록 추가 색 탭을 먼저 보여줌
  // 그 뒤로는 사용자가 고른 탭을 유지. 렌더 중에 이전 값과 비교해 effect 없이 한 번에 반영함
  const source = suggestedSource ?? suggestedColors.join();
  const [showSuggested, setShowSuggested] = useState(hasSuggested);
  const [prevSource, setPrevSource] = useState(source);
  if (source !== prevSource) {
    setPrevSource(source);
    setShowSuggested(hasSuggested);
  }
  // 추가 색이 없으면 고를 탭도 없으므로 항상 기본 팔레트
  const isSuggestedTab = hasSuggested && showSuggested;
  const visibleColors = isSuggestedTab ? suggestedColors : PALETTE;
  // 지금 보이는 칸에 없는 색을 쓰는 중이면 직접 선택 칸에 그 색을 보여줘, 어느 탭에서든 현재 색을 알 수 있게 함
  const isCustom = !visibleColors.includes(value);

  // 선택기는 색을 확정하면 change, Esc·취소로 닫으면 cancel을 보냄 (React onChange는 input 이벤트라 직접 구독)
  // 요소가 다시 붙어도 리스너가 따라가도록 ref 콜백으로 붙임
  const colorInputRef = useCallback(
    (input: HTMLInputElement | null) => {
      if (!input || !onPickerOpenChange) return;

      const handleClose = () => onPickerOpenChange(false);
      input.addEventListener("change", handleClose);
      input.addEventListener("cancel", handleClose);
      return () => {
        input.removeEventListener("change", handleClose);
        input.removeEventListener("cancel", handleClose);
      };
    },
    [onPickerOpenChange],
  );

  return (
    <div className={`flex flex-col gap-4 ${disabled ? "pointer-events-none opacity-40" : ""}`}>
      {hasSuggested && (
        // 두 팔레트를 한 번에 하나만 보여 줘, 패널이 길어져 색을 고르러 스크롤하지 않게 함
        <div role="group" aria-labelledby={tabsLabelId} className="grid grid-cols-2 gap-3">
          <span id={tabsLabelId} className="sr-only">
            {m.palette.tabsLabel}
          </span>
          <ToolButton label={m.palette.basicTab} onClick={() => setShowSuggested(false)} active={!isSuggestedTab} disabled={disabled} />
          <ToolButton
            label={suggestedTabLabel}
            onClick={() => setShowSuggested(true)}
            active={isSuggestedTab}
            disabled={disabled}
          />
        </div>
      )}

      {/* 탭과 상관없이 같은 격자를 써서, 직접 선택 칸(색상 선택기)이 탭을 바꿔도 다시 붙지 않게 함
          선택기가 열린 채로 탭이 바뀌어도 닫힘 신호를 놓치지 않고, 도안 색 탭에서도 직접 고를 수 있음 */}
      <div
        role="group"
        aria-label={isSuggestedTab ? suggestedTabLabel : m.palette.basicGrid}
        className="grid grid-cols-6 justify-items-center gap-3"
      >
        {visibleColors.map((color) => (
          <Swatch key={color} color={color} label={m.palette.swatch(color)} selected={value === color} disabled={disabled} onSelect={onChange} />
        ))}

        <label
          className={`relative overflow-hidden ${swatchStyles} ${isCustom ? selectedStyles : ""}`}
          style={{
            background: isCustom
              ? value
              : "conic-gradient(#ff5a5f, #ffd93d, #6bcb77, #4d96ff, #6c5ce7, #f78fb3, #ff5a5f)",
          }}
        >
          <input
            type="color"
            className="absolute inset-0 cursor-pointer opacity-0"
            value={value}
            ref={colorInputRef}
            onChange={(event) => onChange(event.target.value)}
            // Tab으로 포커스만 옮긴 경우는 열린 게 아니므로, 눌러서 선택기를 열 때만 열림으로 봄
            // blur는 선택기가 별도 창으로 뜰 때(macOS 등) 열자마자 올 수 있어 닫힘 신호로 쓰지 않음
            onClick={() => onPickerOpenChange?.(true)}
            disabled={disabled}
          />
          <span className="sr-only">{m.palette.custom}</span>
        </label>
      </div>
    </div>
  );
};

export default ColorPalette;
