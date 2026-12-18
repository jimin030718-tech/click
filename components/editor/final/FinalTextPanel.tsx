"use client"

// 4단계 편집기 → 글자 탭 (최종 템플릿 전용)
// - 글자칸 목록에서 고르기 (캔버스에서 글자를 눌러도 골라집니다)
// - 글자 내용 고치기 ("가격 · 기간"처럼 묶인 칸은 입력칸 2개)
// - 크기, 색(고르면 자동 색보다 우선), 정렬은 고른 글자칸만 바뀌고
// - 글꼴 조합은 포스터 전체 글자에 적용됩니다 (2단계 폰트 선택과 같은 동작, applyFinalFont)
// 위치·크기·색 등은 글자칸(노드 id)별로 useDesignFlow 의 finalTextStyles 에 저장되고, 바꿀 때마다 되돌리기 1칸입니다.
// 상태는 useDesignFlow 에 있고, 이 함수는 화면만 그립니다(함수로 호출).

import type { DesignFlowState } from "@/components/create/useDesignFlow"
import type { FinalTemplateEntry } from "@/components/create/templateCatalog"
import { buildFinalTextInputs } from "@/components/create/finalTextFields"
import {
  DEFAULT_TEXT_OVERRIDE,
  FINAL_TEXT_SIZE_RANGE,
  resolveFont,
  resolvePalette,
  textAlign,
  textColor,
} from "@/components/editor/final/finalPosterStyle"
import { adjustHexBrightness, fontCombinations } from "@/lib/styles"
import styles from "./FinalTextPanel.module.css"

const ALIGN_LABEL = { left: "왼쪽 정렬", center: "가운데 정렬", right: "오른쪽 정렬" } as const

export function renderFinalTextPanel(flow: DesignFlowState, entry: FinalTemplateEntry) {
  const {
    finalTexts,
    finalTextStyles,
    selectedFinalText,
    setSelectedFinalText,
    editFinalText,
    updateFinalTextStyle,
    applyFinalFont,
    textStyles,
    mood,
    paletteIndex,
    brightness,
  } = flow
  const { template } = entry
  const inputs = buildFinalTextInputs(template)

  // 글자칸 목록 (포스터 위 → 아래 순서). 묶인 칸은 하나로 보여줍니다.
  const nodes = inputs.reduce<{ nodeId: string; label: string }[]>((list, input) => {
    if (!list.some((item) => item.nodeId === input.nodeId)) {
      list.push({ nodeId: input.nodeId, label: input.groupName ?? input.label })
    }
    return list
  }, [])
  const selectedId = selectedFinalText ?? nodes[0]?.nodeId
  const selected = nodes.find((node) => node.nodeId === selectedId)
  const text = template.texts.find((item) => item.node.id === selectedId)
  const layer = template.contentLayers.find((item) => item.node.id === selectedId)
  if (!selected || !text || !layer) return null

  const override = { ...DEFAULT_TEXT_OVERRIDE, ...finalTextStyles[selected.nodeId] }
  const globalFont = textStyles.title.font
  const fontId = override.font ?? globalFont
  const palette = resolvePalette(mood, paletteIndex)
  const autoColor = textColor(
    template,
    layer,
    { ...palette, background: adjustHexBrightness(palette.background, brightness) },
  )
  const color = override.color ?? autoColor
  const align = override.align ?? textAlign(text.node.textAlignHorizontal)
  const nodeInputs = inputs.filter((input) => input.nodeId === selected.nodeId)

  return (
    <div className="editor-controls text-controls">
      <div className="control-heading">
        <span>{selected.label}</span>
        <p>글자를 누르면 바로 고칠 수 있고, 선택 상자의 핸들을 끌면 위치가 바뀌어요.</p>
      </div>

      <div className={styles.nodeList} role="tablist" aria-label="글자칸 고르기">
        {nodes.map((node) => (
          <button
            type="button"
            role="tab"
            key={node.nodeId}
            aria-selected={node.nodeId === selected.nodeId}
            className={node.nodeId === selected.nodeId ? styles.nodeActive : styles.node}
            onClick={() => setSelectedFinalText(node.nodeId)}
          >
            {node.label}
            {inputs.some((input) => input.nodeId === node.nodeId && finalTexts[input.key]?.trim())
              ? ""
              : " (비어 있음)"}
          </button>
        ))}
      </div>

      <div className={styles.contentFields}>
        {nodeInputs.map((input) => (
          <label key={input.key}>
            <span>{nodeInputs.length > 1 ? input.label : "글자 내용"}</span>
            <textarea
              rows={input.field === "info" ? 3 : 2}
              maxLength={input.maxLength}
              value={finalTexts[input.key] ?? ""}
              placeholder={input.placeholder}
              onChange={(event) => editFinalText(input.key, event.target.value, input.required)}
            />
          </label>
        ))}
        {!nodeInputs.some((input) => finalTexts[input.key]?.trim()) && (
          <small>비어 있는 칸은 포스터에 나오지 않아요.</small>
        )}
      </div>

      <div className="editor-font-picker">
        <span>폰트 조합 <small className={styles.fontHint}>· 포스터 전체 글자에 적용돼요</small></span>
        <div className="editor-font-list" role="radiogroup" aria-label="폰트 조합 선택">
          {fontCombinations.map((combination) => {
            const preview = resolveFont(text.fields, combination.id)
            const sample = nodeInputs.map((input) => finalTexts[input.key]?.trim()).filter(Boolean).join(" · ")
            return (
              <button
                type="button"
                role="radio"
                aria-checked={fontId === combination.id}
                className={fontId === combination.id ? "selected" : ""}
                key={combination.id}
                onClick={() => applyFinalFont(combination.id)}
              >
                <strong style={{ fontFamily: preview.family, fontWeight: preview.weight }}>
                  {sample || "가나다라마바사"}
                </strong>
                <span>
                  <b>{combination.name}</b>
                  <small>
                    {text.fields.includes("title")
                      ? combination.title
                      : text.fields.includes("subtitle")
                        ? combination.subtitle
                        : combination.body}
                  </small>
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <label className="range-control compact">
        <span>
          <b>글자 크기</b>
          <em>{override.size}%</em>
        </span>
        <input
          type="range"
          min={FINAL_TEXT_SIZE_RANGE.min}
          max={FINAL_TEXT_SIZE_RANGE.max}
          value={override.size}
          onChange={(event) => updateFinalTextStyle(selected.nodeId, { size: Number(event.target.value) })}
        />
      </label>

      <div className="inline-controls">
        <label>
          <span>글자 색상</span>
          <input
            type="color"
            value={color}
            onChange={(event) => updateFinalTextStyle(selected.nodeId, { color: event.target.value })}
          />
        </label>
        <div>
          <span>정렬</span>
          <div>
            {(["left", "center", "right"] as const).map((value) => (
              <button
                type="button"
                key={value}
                className={align === value ? "active" : ""}
                onClick={() => updateFinalTextStyle(selected.nodeId, { align: value })}
                aria-label={ALIGN_LABEL[value]}
              >
                <i className={`align-icon align-${value}`}>
                  <span />
                  <span />
                  <span />
                </i>
              </button>
            ))}
          </div>
        </div>
      </div>
      {override.color && (
        <button
          type="button"
          className={styles.resetButton}
          onClick={() => updateFinalTextStyle(selected.nodeId, { color: undefined })}
        >
          자동 색으로 되돌리기
        </button>
      )}
    </div>
  )
}
