// 최종 템플릿(templates/final)을 그릴 때 쓰는 "계산만 하는" 함수 모음입니다.
// 화면(React)과 상관없이 숫자·문자만 다루기 때문에 편집기와 저장 파일이 같은 값을 씁니다.
//
// 규칙
// - 템플릿 좌표는 이미 포스터 기준(1240 × 1754)입니다. 부모 위치를 다시 더하지 않습니다.
// - 화면에는 포스터 크기 대비 비율(%·cqw)로 그립니다.
// - JSON의 글꼴(Inter)과 색(#000/#fff/#d9d9d9)은 디자인 임시 값이라, 역할에 따라 바꿔 끼웁니다.

import { designMoods, isDesignMoodId } from "@/templates/designMoodPalettes"
import type { Bounds, Mask } from "@/templates/final/layoutGeometry"
import type { SemanticPosterTemplate } from "@/templates/final/parsePosterTemplate"
import { fontCombinations } from "@/lib/styles"

export type FinalPalette = { background: string; main: string; accent: string }
export type FinalTextField = SemanticPosterTemplate["texts"][number]["fields"][number]
export type FinalTextValues = Partial<Record<FinalTextField, string>>

// ───────────── 위치·크기 (포스터 대비 %) ─────────────

export function toPercentBox(bounds: Bounds, canvas: Bounds) {
  return {
    left: `${(bounds.x / canvas.width) * 100}%`,
    top: `${(bounds.y / canvas.height) * 100}%`,
    width: `${(bounds.width / canvas.width) * 100}%`,
    height: `${(bounds.height / canvas.height) * 100}%`,
  }
}

/** 같은 상자인지 (부모 클립이 포스터 전체와 같으면 따로 자를 필요가 없음) */
export function sameBounds(a: Bounds, b: Bounds) {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

/** 바깥 상자(outer) 기준으로 안쪽 상자(inner)의 위치를 % 로 */
export function toLocalPercentBox(inner: Bounds, outer: Bounds) {
  return toPercentBox({ ...inner, x: inner.x - outer.x, y: inner.y - outer.y }, { ...outer, x: 0, y: 0 })
}

// ───────────── 마스크 → CSS clip-path ─────────────

/** 사각형은 overflow:hidden 으로 충분해서 undefined 를 돌려줍니다. */
export function maskToClipPath(mask: Mask, bounds: Bounds): string | undefined {
  if (mask.type === "ellipse") return "ellipse(50% 50% at 50% 50%)"
  if (mask.type === "polygon") {
    // maskPoints 는 슬롯 왼쪽 위를 (0,0)으로 한 좌표입니다.
    const points = mask.points.map(
      ([x, y]) => `${(x / bounds.width) * 100}% ${(y / bounds.height) * 100}%`,
    )
    return `polygon(${points.join(", ")})`
  }
  return undefined
}

// ───────────── 무드 색 ─────────────

/** 무드·팔레트 번호 → 색 3가지. "auto"나 모르는 무드는 modern 첫 팔레트로 대신합니다. */
export function resolvePalette(moodId: string, paletteIndex: number): FinalPalette {
  const mood = isDesignMoodId(moodId) ? designMoods[moodId] : designMoods.modern
  const palette = isDesignMoodId(moodId) ? mood.palettes[paletteIndex] ?? mood.palettes[0] : mood.palettes[0]
  return { background: palette.background, main: palette.main, accent: palette.accent }
}

export function paletteCount(moodId: string) {
  return isDesignMoodId(moodId) ? designMoods[moodId].palettes.length : 1
}

const channel = (value: number) => {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string) {
  const value = hex.replace("#", "")
  const full = value.length === 3 ? value.split("").map((c) => c + c).join("") : value.slice(0, 6)
  const [r, g, b] = [0, 2, 4].map((offset) => parseInt(full.slice(offset, offset + 2), 16))
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

/** 두 색의 대비(1 ~ 21). 클수록 잘 읽힙니다. */
export function contrastRatio(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** 후보 중 바탕색과 대비가 가장 큰 색 */
export function pickReadable(backdrop: string, candidates: readonly string[]) {
  return candidates.reduce((best, color) =>
    contrastRatio(color, backdrop) > contrastRatio(best, backdrop) ? color : best,
  )
}

/** JSON의 임시 색을 무드 색으로: 흰색→배경, 검정→주색, 그 밖(회색 장식 등)→포인트색 */
export function mapFillColor(color: string | undefined, palette: FinalPalette) {
  const value = color?.toLowerCase()
  if (value === "#ffffff" || value === "#fff") return palette.background
  if (value === "#000000" || value === "#000") return palette.main
  return palette.accent
}

type ContentLayer = SemanticPosterTemplate["contentLayers"][number]

function solidFill(layer: ContentLayer) {
  return layer.node.fills?.find((fill) => fill.type === "SOLID" && fill.visible !== false && fill.color)
}

/** 레이어가 그릴 칠(장식 도형 배경색). 칠이 없으면 undefined */
export function decorationColor(layer: ContentLayer, palette: FinalPalette) {
  const fill = solidFill(layer)
  return fill ? mapFillColor(fill.color, palette) : undefined
}

/** 글자가 잘 읽히는 최소 대비 (WCAG AA 일반 글자 기준) */
export const MIN_TEXT_CONTRAST = 4.5
const FALLBACK_DARK = "#111111"
const FALLBACK_LIGHT = "#ffffff"

/**
 * 받침판 색 위에 올릴 글자색.
 * 1) main·background 중 대비가 큰 쪽 → 4.5:1 이상이면 그 색
 * 2) 그래도 부족하면 검정(#111)·흰색(#fff) 중 대비가 큰 쪽
 */
export function readableOnPanel(panel: string, palette: FinalPalette) {
  const best = pickReadable(panel, [palette.main, palette.background])
  if (contrastRatio(best, panel) >= MIN_TEXT_CONTRAST) return best
  return pickReadable(panel, [FALLBACK_DARK, FALLBACK_LIGHT])
}

/**
 * 글자색: 기본은 주색(main).
 * 글자 가운데 점 아래에 장식 판(받침판)이 깔려 있으면 readableOnPanel 규칙으로 고릅니다.
 * (사진 위 글자 처리는 나중에)
 */
export function textColor(template: SemanticPosterTemplate, text: ContentLayer, palette: FinalPalette) {
  const centerX = text.bounds.x + text.bounds.width / 2
  const centerY = text.bounds.y + text.bounds.height / 2
  const under = template.contentLayers
    .filter((layer) => layer.kind === "decoration" && layer.layerOrder < text.layerOrder &&
      layer.node.id !== template.root.id && solidFill(layer))
    .filter(({ bounds }) => centerX >= bounds.x && centerX <= bounds.x + bounds.width &&
      centerY >= bounds.y && centerY <= bounds.y + bounds.height)
    .at(-1)
  if (!under) return palette.main
  return readableOnPanel(decorationColor(under, palette)!, palette)
}

// ───────────── 글꼴 ─────────────

type FontCombinationId = (typeof fontCombinations)[number]["id"]

/** 글자칸 역할 → 지금 사이트의 글꼴 조합(제목·부제·본문)과 굵기 */
export function resolveFont(fields: readonly FinalTextField[], combinationId: string) {
  const combination =
    fontCombinations.find((item) => item.id === (combinationId as FontCombinationId)) ?? fontCombinations[0]
  if (fields.includes("title")) return { family: combination.families.title, weight: 700 }
  if (fields.includes("subtitle")) return { family: combination.families.subtitle, weight: 400 }
  return { family: combination.families.body, weight: 400 }
}

/** JSON 글자 크기(px) → 포스터 너비 대비 cqw */
export function fontSizeCqw(fontSize: number | undefined, canvas: Bounds) {
  return ((fontSize ?? 40) / canvas.width) * 100
}

export function textAlign(value: string | undefined): "left" | "center" | "right" {
  if (value === "CENTER") return "center"
  if (value === "RIGHT") return "right"
  return "left"
}

// ───────────── 글자 내용 ─────────────

/** "가격 · 기간"처럼 여러 역할을 가진 칸은 값이 있는 것만 " · "로 잇습니다. */
export function joinFieldValues(fields: readonly FinalTextField[], values: FinalTextValues) {
  return fields.map((field) => values[field]?.trim() ?? "").filter(Boolean).join(" · ")
}

// ───────────── 편집기에서 바꾼 글자 (글자칸 노드 id 별) ─────────────

/**
 * x·y: 원래 상자 위치에서 옮긴 거리 (포스터 너비·높이 대비 %, cqw/cqh)
 * size: 원래 크기 대비 % (100 = 그대로)
 * color·font·align: 고르면 자동 값보다 먼저 씁니다. (없으면 자동)
 */
export type FinalTextOverride = {
  x: number
  y: number
  size: number
  color?: string
  font?: string
  align?: "left" | "center" | "right"
}

export const DEFAULT_TEXT_OVERRIDE: FinalTextOverride = { x: 0, y: 0, size: 100 }
export const FINAL_TEXT_SIZE_RANGE = { min: 50, max: 200 } // 글자 크기(%)
export const FINAL_TEXT_POSITION_LIMIT = 100 // 위치: 포스터 대비 ±100%

// ───────────── 사진 칸: 마스크 안인지, 사진 놓을 자리 ─────────────

/** 포스터 좌표의 점이 칸 마스크(사각형·타원·다각형) 안에 있는지 */
export function pointInMask(mask: Mask, bounds: Bounds, [x, y]: readonly [number, number]) {
  const { x: left, y: top, width, height } = bounds
  if (x < left || y < top || x > left + width || y > top + height) return false
  if (mask.type === "ellipse") return ((x - left) / width * 2 - 1) ** 2 + ((y - top) / height * 2 - 1) ** 2 <= 1
  if (mask.type === "polygon") {
    // 볼록 다각형: 모든 변에 대해 같은 쪽에 있으면 안쪽 (maskPoints 는 칸 왼쪽 위 기준)
    const px = x - left
    const py = y - top
    const turns = mask.points.map(([ax, ay], i) => {
      const [bx, by] = mask.points[(i + 1) % mask.points.length]
      return (bx - ax) * (py - ay) - (by - ay) * (px - ax)
    })
    return turns.every((v) => v >= -1e-6) || turns.every((v) => v <= 1e-6)
  }
  return true
}

/** 사진 칸 편집 값. x·y: 기본 위치(slot.position)에서 옮긴 정도(%), scale: 1 = 칸을 꼭 덮는 크기 */
export type FinalPhotoTransform = { x: number; y: number; scale: number }
export const FINAL_PHOTO_SCALE_RANGE = { min: 1, max: 1.8 }

/** 옮긴 정도(x 또는 y)가 사진이 칸을 빈틈없이 덮는 범위를 넘지 않게 제한 (기본 위치 0~1 기준) */
export function clampPhotoPan(base: number, value: number) {
  return Math.max(-base * 100, Math.min((1 - base) * 100, value))
}

/**
 * 사진이 칸 안에서 놓일 자리 (칸 대비 %).
 * cover 크기 × scale 로 키운 뒤, object-position 처럼 0~1 위치(기본 위치 + 옮긴 정도)로 놓습니다.
 * 위치가 0~1 안이면 사진이 언제나 칸을 빈틈없이 덮습니다.
 */
export function photoPlacement(
  natural: { width: number; height: number },
  slot: Bounds,
  base: { x: number; y: number },
  transform: FinalPhotoTransform,
) {
  const cover = Math.max(slot.width / natural.width, slot.height / natural.height) * transform.scale
  const width = natural.width * cover
  const height = natural.height * cover
  const px = Math.max(0, Math.min(1, base.x + transform.x / 100))
  const py = Math.max(0, Math.min(1, base.y + transform.y / 100))
  return {
    left: `${(((slot.width - width) * px) / slot.width) * 100}%`,
    top: `${(((slot.height - height) * py) / slot.height) * 100}%`,
    width: `${(width / slot.width) * 100}%`,
    height: `${(height / slot.height) * 100}%`,
  }
}

// ───────────── 로고 칸 편집 값 ─────────────

/** x·y: 원래 자리에서 옮긴 거리 (포스터 대비 %, cqw/cqh), size: 원래 크기 대비 % */
export type FinalLogoTransform = { x: number; y: number; size: number }
export const DEFAULT_LOGO_TRANSFORM: FinalLogoTransform = { x: 0, y: 0, size: 100 }
export const FINAL_LOGO_SIZE_RANGE = { min: 50, max: 180 }
export const FINAL_LOGO_POSITION_LIMIT = 100

// ───────────── 글자 자동 맞춤 ─────────────

export const MIN_TEXT_SCALE = 0.6
export const TEXT_SCALE_STEP = 0.05
export const TEXT_LINE_HEIGHT = 1.2
