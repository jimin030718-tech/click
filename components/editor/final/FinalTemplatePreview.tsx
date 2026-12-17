"use client"

// 개발용 확인 페이지(/editor/preview) 화면.
// 최종 템플릿 16개를 한눈에 보고, 무드·팔레트·글꼴·예시 사진을 바꿔 보고,
// 하나를 골라 지금의 저장 방식(exportPoster)으로 PNG를 저장해 봅니다.

import { useState } from "react"
import { finalPosterTemplates } from "@/templates/final/catalog"
import { fontCombinations, moodPresets } from "@/lib/styles"
import { savePosterPng } from "@/components/editor/exportPoster"
import { FinalPosterArtwork } from "@/components/editor/final/FinalPosterArtwork"
import { paletteCount, resolvePalette, type FinalTextValues } from "@/components/editor/final/finalPosterStyle"
import styles from "./FinalPosterArtwork.module.css"

// 예시 사진은 지금 있는 /assets/posters/*.jpg 로 임시 대체
const SAMPLE_PHOTOS = ["promotion", "music", "bookstore", "community", "notice"].map(
  (name) => `/assets/posters/${name}.jpg`,
)
const SAMPLE_LOGO = "/assets/click-logo.png"

const SHORT_TEXT: FinalTextValues = {
  title: "수박 빙수",
  subtitle: "여름 한정 메뉴",
  price: "6,500원",
  period: "7.1 – 8.31",
  flavor: "수박 · 연유",
  info: "매일 11시 오픈",
}

const LONG_TEXT: FinalTextValues = {
  title: "시원하고 달콤한 여름 한정 생과일 수박 빙수",
  subtitle: "직접 갈아 만든 수박 얼음 위에 연유를 듬뿍 올렸어요",
  price: "6,500원 (2인 세트 12,000원)",
  period: "2026년 7월 1일 – 8월 31일",
  flavor: "수박 · 연유 · 팥 · 떡",
  info: "매일 오전 11시부터 밤 10시까지, 재료 소진 시 조기 마감",
}

export function FinalTemplatePreview() {
  const [mood, setMood] = useState("modern")
  const [paletteIndex, setPaletteIndex] = useState(0)
  const [fontId, setFontId] = useState<string>(fontCombinations[0].id)
  const [withPhotos, setWithPhotos] = useState(true)
  const [withLogo, setWithLogo] = useState(true)
  const [longText, setLongText] = useState(false)
  const [showHint, setShowHint] = useState(true)
  const [selectedId, setSelectedId] = useState(finalPosterTemplates[0].id)
  const [posterNode, setPosterNode] = useState<HTMLDivElement | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")

  const palette = resolvePalette(mood, paletteIndex)
  const textValues = longText ? LONG_TEXT : SHORT_TEXT
  const selected = finalPosterTemplates.find((template) => template.id === selectedId) ?? finalPosterTemplates[0]

  const photosFor = (templateIndex: number, count: number) =>
    withPhotos
      ? Array.from({ length: count }, (_, i) => SAMPLE_PHOTOS[(templateIndex + i) % SAMPLE_PHOTOS.length])
      : []

  const commonProps = {
    palette,
    fontCombinationId: fontId,
    textValues,
    logoSrc: withLogo ? SAMPLE_LOGO : "",
  }

  const selectMood = (id: string) => {
    setMood(id)
    setPaletteIndex(0)
  }

  // 저장 파일에는 "사진 넣기" 안내가 나오면 안 되므로, 저장하는 동안만 안내를 끕니다.
  const savePng = async () => {
    if (!posterNode || saving) return
    setSaving(true)
    setMessage("")
    try {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      await savePosterPng(posterNode, { width: 1240, height: 1754 }, `${selected.id}.png`)
      setMessage("PNG를 저장했어요. 화면과 나란히 놓고 비교해 보세요.")
    } catch (error) {
      setMessage(`저장 실패: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSaving(false)
    }
  }

  const selectedIndex = finalPosterTemplates.indexOf(selected)

  return (
    <main className={styles.previewPage}>
      <header className={styles.previewHeader}>
        <h1>최종 템플릿 확인 (개발용)</h1>
        <p>npm run dev 에서만 열리는 페이지예요. 회색 가이드 상자는 나오지 않아야 해요.</p>
      </header>

      <section className={styles.controls} aria-label="미리보기 설정">
        <div className={styles.controlRow}>
          <span className={styles.controlLabel}>무드</span>
          {moodPresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={mood === preset.id ? styles.chipActive : styles.chip}
              onClick={() => selectMood(preset.id)}
            >
              {preset.title}
            </button>
          ))}
        </div>
        <div className={styles.controlRow}>
          <span className={styles.controlLabel}>팔레트</span>
          {Array.from({ length: paletteCount(mood) }, (_, index) => {
            const colors = resolvePalette(mood, index)
            return (
              <button
                key={index}
                type="button"
                className={paletteIndex === index ? styles.chipActive : styles.chip}
                onClick={() => setPaletteIndex(index)}
                aria-label={`팔레트 ${index + 1}`}
              >
                {[colors.background, colors.main, colors.accent].map((color) => (
                  <span key={color} className={styles.swatch} style={{ background: color }} />
                ))}
              </button>
            )
          })}
        </div>
        <div className={styles.controlRow}>
          <label className={styles.controlLabel} htmlFor="font-combination">글꼴</label>
          <select id="font-combination" value={fontId} onChange={(event) => setFontId(event.target.value)}>
            {fontCombinations.map((combination) => (
              <option key={combination.id} value={combination.id}>
                {combination.name} ({combination.title})
              </option>
            ))}
          </select>
        </div>
        <div className={styles.controlRow}>
          <label><input type="checkbox" checked={withPhotos} onChange={(e) => setWithPhotos(e.target.checked)} /> 예시 사진</label>
          <label><input type="checkbox" checked={withLogo} onChange={(e) => setWithLogo(e.target.checked)} /> 예시 로고</label>
          <label><input type="checkbox" checked={longText} onChange={(e) => setLongText(e.target.checked)} /> 긴 문구로 시험</label>
          <label><input type="checkbox" checked={showHint} onChange={(e) => setShowHint(e.target.checked)} /> 빈 칸 안내(편집 화면처럼)</label>
        </div>
      </section>

      <section className={styles.detail} aria-label="고른 템플릿">
        <div className={styles.detailPoster}>
          <FinalPosterArtwork
            {...commonProps}
            template={selected}
            photoSrcs={photosFor(selectedIndex, selected.imageSlots.length)}
            showEmptySlotHint={showHint && !saving}
            posterRef={setPosterNode}
          />
        </div>
        <div className={styles.detailInfo}>
          <h2>{selected.root.name}</h2>
          <p><code>{selected.id}</code></p>
          <ul>
            <li>사진 칸 {selected.imageSlots.length}개 ({selected.imageSlots.map((slot) => slot.mask.type).join(", ")})</li>
            <li>로고 칸 {selected.logoSlots.length}개</li>
            <li>글자 칸 {selected.texts.length}개: {selected.texts.map((text) => text.node.name).join(", ")}</li>
            <li>숨긴 가이드 {selected.guides.length}개 · 받침판으로 남긴 것(reviewGuides) {selected.reviewGuides.length}개</li>
          </ul>
          <button type="button" className={styles.saveButton} onClick={savePng} disabled={saving || !posterNode}>
            {saving ? "저장 중…" : "PNG 저장 (1240 × 1754)"}
          </button>
          {message && <p className={styles.message} role="status">{message}</p>}
        </div>
      </section>

      <section className={styles.grid} aria-label="템플릿 16개">
        {finalPosterTemplates.map((template, index) => (
          <button
            key={template.id}
            type="button"
            className={template.id === selected.id ? styles.cardActive : styles.card}
            onClick={() => setSelectedId(template.id)}
            aria-pressed={template.id === selected.id}
          >
            <FinalPosterArtwork
              {...commonProps}
              template={template}
              photoSrcs={photosFor(index, template.imageSlots.length)}
              showEmptySlotHint={showHint}
            />
            <span className={styles.cardLabel}>
              <strong>{template.root.name}</strong>
              <small>{template.id}</small>
            </span>
          </button>
        ))}
      </section>
    </main>
  )
}
