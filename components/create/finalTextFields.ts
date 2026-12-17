// 최종 템플릿의 글자 입력칸 규칙 (2단계 입력칸 · 미리보기 · 편집기가 같이 씁니다).
// - 템플릿의 글자칸(texts)마다 입력칸 하나. "가격 · 기간"처럼 묶인 칸은 입력칸 2개.
// - 입력값은 useDesignFlow 의 finalTexts 에 저장합니다.
//     한 역할 칸: 키 = 글자칸 노드 id            (예: "91:22")
//     묶인 칸:    키 = "노드 id:역할"            (예: "91:72:price")
// - "대표 글자칸"(제목, 제목이 없으면 가장 큰 글자칸)은 꼭 입력해야 하고,
//   값이 form.title 에도 같이 들어갑니다(다음 단계 버튼·글꼴 미리보기·AI 가 그대로 동작하도록).

import type { SemanticPosterTemplate } from "@/templates/final/parsePosterTemplate"
import { SHORT_SAMPLE_TEXT } from "@/components/editor/final/finalSampleContent"
import type { FinalTextField } from "@/components/editor/final/finalPosterStyle"

type TextLayer = SemanticPosterTemplate["texts"][number]

export type FinalTextInput = {
  key: string
  nodeId: string
  field: FinalTextField
  label: string
  placeholder: string
  maxLength: number
  /** 대표 글자칸이면 true (필수) */
  required: boolean
  /** 묶인 칸이면 함께 묶인 칸 이름 (예: "가격 · 기간") */
  groupName?: string
}

const fieldLabel: Record<FinalTextField, string> = {
  title: "제목",
  subtitle: "보조 문구",
  price: "가격",
  period: "기간·날짜",
  flavor: "맛·특징",
  info: "안내 문구",
}

const fieldPlaceholder: Record<FinalTextField, string> = {
  title: `예: ${SHORT_SAMPLE_TEXT.title}`,
  subtitle: `예: ${SHORT_SAMPLE_TEXT.subtitle}`,
  price: `예: ${SHORT_SAMPLE_TEXT.price}`,
  period: `예: ${SHORT_SAMPLE_TEXT.period}`,
  flavor: `예: ${SHORT_SAMPLE_TEXT.flavor}`,
  info: `예: ${SHORT_SAMPLE_TEXT.info}`,
}

const fieldMaxLength: Record<FinalTextField, number> = {
  title: 24,
  subtitle: 32,
  price: 24,
  period: 24,
  flavor: 24,
  info: 80,
}

export function finalTextKey(text: TextLayer, field: FinalTextField) {
  return text.fields.length > 1 ? `${text.node.id}:${field}` : text.node.id
}

const fontSizeOf = (text: TextLayer) => (text.node as TextLayer["node"] & { fontSize?: number }).fontSize ?? 0

/** 대표 글자칸: 제목 칸, 제목이 없으면 글자가 가장 큰 칸 (예: 한솔 b-1 "문어발") */
export function requiredTextNodeId(template: SemanticPosterTemplate) {
  const title = template.texts.find((text) => text.fields.includes("title"))
  if (title) return title.node.id
  return [...template.texts].sort((a, b) => fontSizeOf(b) - fontSizeOf(a))[0]?.node.id
}

/** 포스터 위 → 아래, 왼쪽 → 오른쪽 순서 */
function visualOrder(template: SemanticPosterTemplate) {
  return [...template.texts].sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x)
}

export function buildFinalTextInputs(template: SemanticPosterTemplate): FinalTextInput[] {
  const requiredId = requiredTextNodeId(template)
  const inputs = visualOrder(template).flatMap((text) =>
    text.fields.map((field) => ({
      key: finalTextKey(text, field),
      nodeId: text.node.id,
      field,
      label: fieldLabel[field],
      placeholder: fieldPlaceholder[field],
      maxLength: fieldMaxLength[field],
      required: text.node.id === requiredId,
      groupName: text.fields.length > 1 ? text.node.name : undefined,
    })),
  )
  // 같은 이름이 여러 개면 번호를 붙입니다. (보조 문구 1, 보조 문구 2 …)
  const total = new Map<string, number>()
  inputs.forEach((input) => total.set(input.label, (total.get(input.label) ?? 0) + 1))
  const seen = new Map<string, number>()
  return inputs.map((input) => {
    if ((total.get(input.label) ?? 0) < 2) return input
    const index = (seen.get(input.label) ?? 0) + 1
    seen.set(input.label, index)
    return { ...input, label: `${input.label} ${index}` }
  })
}

/**
 * 미리보기에 넣을 글자칸별 글자.
 * - 묶인 칸은 값이 있는 것만 " · "로 잇습니다.
 * - 비어 있는 칸은 숨깁니다(""), 단 대표 글자칸은 showSample 일 때 예시 글자를 보여줍니다.
 */
export function finalNodeTextValues(
  template: SemanticPosterTemplate,
  finalTexts: Record<string, string>,
  showSample: boolean,
) {
  const requiredId = requiredTextNodeId(template)
  return Object.fromEntries(
    template.texts.map((text) => {
      const value = text.fields
        .map((field) => finalTexts[finalTextKey(text, field)]?.trim() ?? "")
        .filter(Boolean)
        .join(" · ")
      const sample = showSample && text.node.id === requiredId
        ? text.fields.map((field) => SHORT_SAMPLE_TEXT[field]).join(" · ")
        : ""
      return [text.node.id, value || sample]
    }),
  )
}
