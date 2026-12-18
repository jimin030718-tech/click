"use client"

import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react"
import { posterContent, questionsByCategory } from "@/lib/posters"
import { defaultTextStyle, moodPresets, adjustHexBrightness, type TextElement, type TextObjectStyle } from "@/lib/styles"
import { PosterArtwork } from "@/components/editor/PosterArtwork"
import { useImageUploads } from "@/components/create/useImageUploads"
import { fallbackPhotoDescription, requestAiPhoto, type AiPhotoJob } from "@/components/create/aiPhotoRequest"
import { getMyAiQuota } from "@/lib/db/actions"
import { rememberUploaded } from "@/lib/upload/uploadImage"

import type { Poster } from "@/lib/posters"
import type { FinalTemplateEntry } from "@/components/create/templateCatalog"
import { requiredTextNodeId } from "@/components/create/finalTextFields"
import {
  DEFAULT_LOGO_TRANSFORM,
  DEFAULT_TEXT_OVERRIDE,
  type FinalLogoTransform,
  type FinalTextOverride,
} from "@/components/editor/final/finalPosterStyle"

export type PosterForm = {
  eyebrow: string
  title: string
  subtitle: string
  price: string
  period: string
  flavor: string
  info: string
  brandName: string
}

export type EditorSnapshot = {
  form: PosterForm
  textStyles: Record<TextElement, TextObjectStyle>
  photoTransforms: { x: number; y: number; scale: number }[]
  logoTransform: { x: number; y: number; scale: number }
  backgroundVariation: string
  brightness: number
  /** 최종 템플릿 글자칸별 입력값 (예전 템플릿은 빈 객체) */
  finalTexts: Record<string, string>
  /** 최종 템플릿 글자칸별 위치·크기·색 등 (예전 템플릿은 빈 객체) */
  finalTextStyles: Record<string, FinalTextOverride>
  /** 최종 템플릿 로고 칸(slotId)별 위치·크기 (예전 템플릿은 빈 객체) */
  finalLogoTransforms: Record<string, FinalLogoTransform>
}

// 디자인 만들기 2~5단계가 함께 쓰는 값(입력 내용, 사진, 로고, 글자 위치, 되돌리기 기록 등)을 모두 여기서 관리합니다.
// 한 곳에 있기 때문에 단계를 넘겨도 내용이 그대로 유지됩니다.
// final: 최종 템플릿(templates/final)일 때만 넘깁니다. 예전 템플릿은 넘기지 않아서 지금과 똑같이 동작합니다.
export function useDesignFlow(poster: Poster, onBack: () => void, final?: FinalTemplateEntry) {
  const imageSlotCount = final
    ? final.template.imageSlots.length
    : poster.layout === "bottom" || poster.layout === "middle" ? 2 : 1
  const [step, setStep] = useState<2 | 3 | 4 | 5>(2)
  const [photoPreviews, setPhotoPreviews] = useState<string[]>(() =>
    Array(imageSlotCount).fill(""),
  )
  const [logoPreview, setLogoPreview] = useState("")
  const [useAiImage, setUseAiImage] = useState(false)
  // "직접 찍은 사진이 없어요": 사진 칸별 "어떤 사진이 필요한가요?" 설명, AI로 만든 칸 표시, 칸별 만들기 상태
  const [photoDescriptions, setPhotoDescriptions] = useState<string[]>(() => Array(imageSlotCount).fill(""))
  const [aiPhotoSlots, setAiPhotoSlots] = useState<boolean[]>(() => Array(imageSlotCount).fill(false))
  const [aiPhotoJobs, setAiPhotoJobs] = useState<AiPhotoJob[]>(() => Array(imageSlotCount).fill("idle"))
  // 만들기 결과 안내 (예: 남은 횟수가 모자라 일부 칸만 만들었을 때). 4단계 사진 패널에도 보여줍니다.
  const [aiPhotoNotice, setAiPhotoNotice] = useState("")
  // 오늘 남은 AI 사진 만들기 횟수 (서버가 알려준 마지막 값. 모르면 null)
  const [aiPhotoRemaining, setAiPhotoRemaining] = useState<number | null>(null)
  // "어떤 가게인가요?" (2단계). 화면 상태에만 두고 DB 에는 저장하지 않아요. 사진 프롬프트를 음식/상품으로 나눌 때 씀
  const [businessKind, setBusinessKind] = useState<"food" | "product">("food")
  const [skipLogo, setSkipLogo] = useState(false)
  // (C) 고른 사진·로고를 뒤에서 Blob 에 올려 두기 → AI 기능이 uploads.urlOf(사진) 으로 주소를 씀
  const uploads = useImageUploads([
    ...photoPreviews.map((src) => ({ src, folder: "photos" as const })),
    { src: skipLogo ? "" : logoPreview, folder: "logos" as const },
  ])
  const [activeField, setActiveField] = useState("TITLE")
  const baseContent = posterContent[poster.type]
  const categoryQuestions = questionsByCategory[poster.category] ?? []
  const placeFieldLabel =
    poster.category === "할인/프로모션"
      ? "가격"
      : poster.category === "공지/주의"
        ? "안내 대상 또는 장소"
        : "장소"
  const placeFieldPlaceholder =
    poster.category === "할인/프로모션"
      ? "예: 6,500원"
      : poster.category === "공지/주의"
        ? "예: 방문 고객 또는 1층 매장"
        : `예: ${baseContent.place}`
  const [form, setForm] = useState<PosterForm>({
    eyebrow: "",
    title: "",
    subtitle: "",
    price: "",
    period: "",
    flavor: "",
    info: "",
    brandName: "",
  })
  // 최종 템플릿 글자칸별 입력값 (키 규칙은 components/create/finalTextFields.ts)
  const [finalTexts, setFinalTexts] = useState<Record<string, string>>({})
  // 최종 템플릿 글자칸(노드 id)별 위치·크기·색 등, 지금 고른 글자칸 (편집기 4단계)
  const [finalTextStyles, setFinalTextStyles] = useState<Record<string, FinalTextOverride>>({})
  const [selectedFinalText, setSelectedFinalText] = useState<string | null>(() =>
    final ? requiredTextNodeId(final.template) ?? null : null,
  )
  // 최종 템플릿 로고 칸(slotId)별 위치·크기, 지금 고른 로고 칸 (로고 칸이 2개인 템플릿도 각각 따로)
  const [finalLogoTransforms, setFinalLogoTransforms] = useState<Record<string, FinalLogoTransform>>({})
  const [selectedFinalLogo, setSelectedFinalLogo] = useState<string | null>(() =>
    final?.template.logoSlots[0]?.slotId ?? null,
  )
  const [mood, setMood] = useState("modern")
  const [paletteIndex, setPaletteIndex] = useState(0)
  const [referencePreview, setReferencePreview] = useState("")
  const [extraKeyword, setExtraKeyword] = useState("")
  const [generating, setGenerating] = useState(false)
  const [generationStage, setGenerationStage] = useState(0)
  const [aiCredits, setAiCredits] = useState(10)
  const [posterGenerationCount, setPosterGenerationCount] = useState(0)
  const [showGenerationConfirm, setShowGenerationConfirm] = useState(false)
  const [editorTab, setEditorTab] = useState<
    "background" | "text" | "image" | "logo"
  >("background")
  const [backgroundVariation, setBackgroundVariation] = useState("a")
  const [brightness, setBrightness] = useState(100)
  const [photoTransforms, setPhotoTransforms] = useState(() =>
    Array.from({ length: imageSlotCount }, () => ({ x: 0, y: 0, scale: 1 })),
  )
  const [activePhotoIndex, setActivePhotoIndex] = useState(0)
  const [logoTransform, setLogoTransform] = useState({
    x: 0,
    y: 0,
    scale: 1,
  })
  const [textStyles, setTextStyles] = useState<
    Record<TextElement, TextObjectStyle>
  >(() => ({
    title: { ...defaultTextStyle },
    subtitle: { ...defaultTextStyle },
    flavor: { ...defaultTextStyle },
    info: { ...defaultTextStyle },
    date: { ...defaultTextStyle },
    place: { ...defaultTextStyle },
  }))
  const [selectedText, setSelectedText] = useState<TextElement>("title")
  const [downloaded, setDownloaded] = useState("")
  const [rating, setRating] = useState(0)
  const [timeSaved, setTimeSaved] = useState("")
  const [showTemplateExitDialog, setShowTemplateExitDialog] = useState(false)
  const [undoStack, setUndoStack] = useState<EditorSnapshot[]>([])
  const [redoStack, setRedoStack] = useState<EditorSnapshot[]>([])
  const [canvasZoom, setCanvasZoom] = useState(0)
  const canvasPosterRef = useRef<HTMLDivElement | null>(null)
  const photoDragRef = useRef({
    x: 0,
    y: 0,
    startX: 0,
    startY: 0,
    recorded: false,
  })
  const photoFrameRef = useRef<number | null>(null)
  const pendingPhotoTransform = useRef({ x: 0, y: 0 })
  const textStyle = textStyles[selectedText]
  const photoTransform = photoTransforms[activePhotoIndex]

  const createEditorSnapshot = (): EditorSnapshot => ({
      form: { ...form },
      textStyles: Object.fromEntries(
        Object.entries(textStyles).map(([key, style]) => [
          key,
          { ...style },
        ]),
      ) as Record<TextElement, TextObjectStyle>,
      photoTransforms: photoTransforms.map((transform) => ({ ...transform })),
      logoTransform: { ...logoTransform },
      backgroundVariation,
      brightness,
      finalTexts: { ...finalTexts },
      finalTextStyles: Object.fromEntries(
        Object.entries(finalTextStyles).map(([key, style]) => [key, { ...style }]),
      ),
      finalLogoTransforms: Object.fromEntries(
        Object.entries(finalLogoTransforms).map(([key, transform]) => [key, { ...transform }]),
      ),
  })

  const restoreEditorSnapshot = (snapshot: EditorSnapshot) => {
    setForm(snapshot.form)
    setTextStyles(snapshot.textStyles)
    setPhotoTransforms(snapshot.photoTransforms)
    setLogoTransform(snapshot.logoTransform)
    setBackgroundVariation(snapshot.backgroundVariation)
    setBrightness(snapshot.brightness)
    setFinalTexts(snapshot.finalTexts)
    setFinalTextStyles(snapshot.finalTextStyles)
    setFinalLogoTransforms(snapshot.finalLogoTransforms)
  }

  const captureUndoSnapshot = () => {
    const snapshot = createEditorSnapshot()
    setUndoStack((current) => [...current, snapshot].slice(-20))
    setRedoStack([])
  }

  const undoLastChange = () => {
    const snapshot = undoStack.at(-1)
    if (!snapshot) return
    setUndoStack((current) => current.slice(0, -1))
    setRedoStack((current) =>
      [...current, createEditorSnapshot()].slice(-20),
    )
    restoreEditorSnapshot(snapshot)
  }

  const redoLastChange = () => {
    const snapshot = redoStack.at(-1)
    if (!snapshot) return
    setRedoStack((current) => current.slice(0, -1))
    setUndoStack((current) =>
      [...current, createEditorSnapshot()].slice(-20),
    )
    restoreEditorSnapshot(snapshot)
  }

  const selectedMood =
    moodPresets.find((preset) => preset.id === mood) ?? moodPresets[1]
  const selectedPalette = selectedMood.palettes[paletteIndex]
  const previewBackground = adjustHexBrightness(selectedPalette[0], brightness)
  const generationMessages = [
    "사진을 레이아웃에 맞추는 중...",
    `‘${selectedMood.title}’ 배경을 만드는 중...`,
    "글자를 선명하게 올리는 중...",
  ]

  // ── AI 예시 사진 ("직접 찍은 사진이 없어요") ──
  // 템플릿 id: 최종 템플릿은 템플릿 id, 예전 템플릿은 poster id (서버가 사진 칸 비율·프롬프트를 이 값으로 찾음)
  const aiTemplateId = final?.id ?? poster.id
  // 칸 설명이 비어 있으면 입력한 제목·메뉴·내용으로 대신 설명합니다.
  const describePhoto = (index: number) =>
    photoDescriptions[index]?.trim() ||
    fallbackPhotoDescription(
      [form.title, form.subtitle, form.flavor, form.info, ...Object.values(finalTexts)],
      poster.category,
    )
  const setAiPhotoJob = (index: number, job: AiPhotoJob) =>
    setAiPhotoJobs((current) => current.map((value, jobIndex) => (jobIndex === index ? job : value)))
  const [aiPhotoRunning, setAiPhotoRunning] = useState(false)

  // 칸 하나를 AI로 만들어 넣습니다. (3단계 로딩 화면과 4단계 "AI로 다시 만들기"가 같이 씀)
  // 성공하면 null, 실패하면 사장님께 보여줄 안내 문구를 돌려줍니다. 실패한 칸의 사진은 그대로 둡니다.
  const generateAiPhoto = async (index: number) => {
    setAiPhotoJob(index, "working")
    const result = await requestAiPhoto({
      templateId: aiTemplateId,
      imageSlotIndex: index,
      imageDescription: describePhoto(index),
      moodId: mood,
      paletteIndex,
      extraKeyword: extraKeyword.trim() ? extraKeyword.trim().slice(0, 300) : undefined,
      subjectKind: businessKind,
    })
    if (result.remaining !== undefined) setAiPhotoRemaining(result.remaining)
    if (!result.ok) {
      setAiPhotoJob(index, "failed")
      return result.error
    }
    // 서버가 이미 우리 Blob 에 저장한 사진이라, 뒤에서 다시 올리지 않게 "올린 사진"으로 알려 둡니다.
    // (연습 모드의 회색 그림도 다시 올릴 필요가 없어요)
    rememberUploaded(result.url, result.url)
    setPhotoPreviews((current) => current.map((photo, photoIndex) => (photoIndex === index ? result.url : photo)))
    setAiPhotoSlots((current) => current.map((value, slotIndex) => (slotIndex === index ? true : value)))
    // 새 사진은 칸에 꽉 차게(cover) 처음 위치부터
    setPhotoTransforms((current) =>
      current.map((transform, photoIndex) => (photoIndex === index ? { x: 0, y: 0, scale: 1 } : transform)),
    )
    setAiPhotoJob(index, "done")
    return null
  }

  // 3단계 "AI 포스터 생성하기": 빈 사진 칸을 동시에 만듭니다.
  // 시작 전에 오늘 남은 횟수를 확인해서, 모자라면 앞 칸부터 남은 만큼만 만들고 나머지는 비워 둡니다.
  const runAiPhotoGeneration = async () => {
    const targets = photoPreviews.flatMap((photo, index) => (photo ? [] : [index]))
    setAiPhotoNotice("")
    let remaining = targets.length
    try {
      const quota = await getMyAiQuota("generate")
      if (quota) {
        remaining = quota.remaining
        setAiPhotoRemaining(quota.remaining)
      }
    } catch {
      // 남은 횟수를 못 읽어도 서버가 한 번 더 확인하므로 그대로 진행합니다.
    }
    const allowed = targets.slice(0, Math.max(0, remaining))
    const skipped = targets.slice(allowed.length)
    setAiPhotoJobs(
      Array.from({ length: imageSlotCount }, (_, index) =>
        skipped.includes(index) ? "skipped" : allowed.includes(index) ? "working" : "idle",
      ),
    )
    const errors = (await Promise.all(allowed.map(generateAiPhoto))).filter(Boolean) as string[]

    const notices: string[] = []
    if (skipped.length) {
      notices.push(
        allowed.length
          ? `오늘 남은 AI 사진 횟수가 ${allowed.length}회라서 앞의 ${allowed.length}칸만 만들었어요. 나머지 칸은 직접 사진을 넣어 주세요.`
          : "오늘 AI 사진 만들기 횟수를 모두 써서 사진을 만들지 못했어요. 빈 칸에 직접 사진을 넣어 주세요.",
      )
    }
    if (errors.length) {
      notices.push(`${errors.length}칸은 사진을 만들지 못했어요. (${errors[0]}) 빈 칸에 사진을 넣거나 다시 만들어 주세요.`)
    }
    setAiPhotoNotice(notices.join(" "))
  }

  const startAiPosterGeneration = () => {
    if (aiCredits === 0) return
    setAiCredits((credits) => credits - 1)
    setPosterGenerationCount((count) => count + 1)
    setGenerationStage(0)
    setGenerating(true)
    setShowGenerationConfirm(false)
    // 사진이 없는 칸이 있고 "직접 찍은 사진이 없어요"를 골랐으면, 기다리는 척 대신 진짜로 사진을 만듭니다.
    if (useAiImage && photoPreviews.some((photo) => !photo)) {
      setAiPhotoRunning(true)
      void runAiPhotoGeneration().finally(() => {
        setAiPhotoRunning(false)
        setGenerating(false)
        setStep(4)
      })
    }
  }

  const requestAiPosterGeneration = () => {
    if (aiCredits === 0) return
    if (posterGenerationCount > 0) {
      setShowGenerationConfirm(true)
      return
    }
    startAiPosterGeneration()
  }

  useEffect(() => {
    // AI 사진을 만드는 동안에는 진짜 요청이 끝날 때 4단계로 넘어갑니다. (runAiPhotoGeneration)
    if (!generating || aiPhotoRunning) return
    const timer = window.setTimeout(() => {
      if (generationStage < generationMessages.length - 1) {
        setGenerationStage((stage) => stage + 1)
      } else {
        setGenerating(false)
        setStep(4)
      }
    }, 1100)
    return () => window.clearTimeout(timer)
  }, [generating, aiPhotoRunning, generationStage, generationMessages.length])

  useEffect(
    () => () => {
      if (photoFrameRef.current !== null) {
        window.cancelAnimationFrame(photoFrameRef.current)
      }
    },
    [],
  )

  useEffect(() => {
    if (step !== 4 || !canvasPosterRef.current) return
    const canvas = canvasPosterRef.current
    const updateZoom = () => {
      setCanvasZoom(Math.round((canvas.getBoundingClientRect().width / 1240) * 100))
    }
    updateZoom()
    const observer = new ResizeObserver(updateZoom)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [step])

  const readFile = (
    event: ChangeEvent<HTMLInputElement>,
    setPreview: (value: string) => void,
  ) => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setPreview(String(reader.result))
    reader.readAsDataURL(file)
  }

  const readPhoto = (index: number, event: ChangeEvent<HTMLInputElement>) => {
    readFile(event, (value) => {
      setPhotoPreviews((current) =>
        current.map((photo, photoIndex) =>
          photoIndex === index ? value : photo,
        ),
      )
      // 직접 올린 사진으로 바꾸면 "AI 예시 사진" 표시를 뗍니다.
      setAiPhotoSlots((current) => current.map((value, slotIndex) => (slotIndex === index ? false : value)))
    })
  }

  const updateForm = (key: keyof PosterForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const updateFinalText = (key: string, value: string) => {
    setFinalTexts((current) => ({ ...current, [key]: value }))
  }

  // 편집기(4단계)에서 최종 템플릿 글자 내용을 고칠 때 (되돌리기 기록 남김)
  // mirrorTitle: 대표 글자칸이면 form.title 에도 같이 넣습니다.
  const editFinalText = (key: string, value: string, mirrorTitle: boolean) => {
    if ((finalTexts[key] ?? "") === value) return
    captureUndoSnapshot()
    updateFinalText(key, value)
    if (mirrorTitle) updateForm("title", value)
  }

  // 편집기(4단계)에서 최종 템플릿 로고 칸의 위치·크기를 패널로 바꿀 때 (되돌리기 기록 남김)
  const updateFinalLogoTransform = (slotId: string, patch: Partial<FinalLogoTransform>) => {
    const current = { ...DEFAULT_LOGO_TRANSFORM, ...finalLogoTransforms[slotId] }
    if (Object.entries(patch).every(([key, value]) => current[key as keyof FinalLogoTransform] === value)) return
    captureUndoSnapshot()
    setFinalLogoTransforms((transforms) => ({
      ...transforms,
      [slotId]: { ...DEFAULT_LOGO_TRANSFORM, ...transforms[slotId], ...patch },
    }))
  }

  // 편집기(4단계)에서 최종 템플릿 글자칸의 크기·색·글꼴·정렬을 바꿀 때 (되돌리기 기록 남김)
  const updateFinalTextStyle = (nodeId: string, patch: Partial<FinalTextOverride>) => {
    const current = { ...DEFAULT_TEXT_OVERRIDE, ...finalTextStyles[nodeId] }
    if (Object.entries(patch).every(([key, value]) => current[key as keyof FinalTextOverride] === value)) return
    captureUndoSnapshot()
    setFinalTextStyles((styles) => ({
      ...styles,
      [nodeId]: { ...DEFAULT_TEXT_OVERRIDE, ...styles[nodeId], ...patch },
    }))
  }

  // 편집기(4단계) 글자 탭에서 폰트 조합을 고를 때: 포스터 전체 글자에 적용 (2단계 폰트 선택과 같은 동작)
  // 예전에 칸별로 따로 고른 글꼴은 지워서 모든 칸이 같은 조합을 따르게 합니다. (되돌리기 1칸)
  const applyFinalFont = (fontId: string) => {
    const alreadyApplied =
      Object.values(textStyles).every((style) => style.font === fontId) &&
      Object.values(finalTextStyles).every((style) => style.font === undefined)
    if (alreadyApplied) return
    captureUndoSnapshot()
    setTextStyles((current) =>
      Object.fromEntries(
        Object.entries(current).map(([key, style]) => [key, { ...style, font: fontId }]),
      ) as Record<TextElement, TextObjectStyle>,
    )
    setFinalTextStyles((current) =>
      Object.fromEntries(
        Object.entries(current).map(([key, style]) => {
          const { font: _font, ...rest } = style
          return [key, rest]
        }),
      ),
    )
  }

  const formatPrice = (value: string) => {
    const digits = value.replace(/\D/g, "")
    updateForm(
      "price",
      digits ? `${Number(digits).toLocaleString("ko-KR")}원` : "",
    )
  }

  const selectMood = (nextMood: string) => {
    const preset =
      moodPresets.find((item) => item.id === nextMood) ?? moodPresets[1]
    setMood(nextMood)
    setPaletteIndex(0)
    setTextStyles((current) =>
      Object.fromEntries(
        Object.entries(current).map(([key, style]) => [
          key,
          { ...style, color: preset.palettes[0][1] },
        ]),
      ) as Record<TextElement, TextObjectStyle>,
    )
  }

  const selectPalette = (index: number) => {
    setPaletteIndex(index)
    setTextStyles((current) =>
      Object.fromEntries(
        Object.entries(current).map(([key, style]) => [
          key,
          { ...style, color: selectedMood.palettes[index][1] },
        ]),
      ) as Record<TextElement, TextObjectStyle>,
    )
  }

  const updateTextContent = (element: TextElement, value: string) => {
    const key =
      element === "title"
        ? "title"
        : element === "subtitle"
          ? "subtitle"
          : element === "flavor"
            ? "flavor"
            : element === "info"
              ? "info"
              : element === "date"
                ? "period"
                : "price"
    if (form[key] === value) return
    captureUndoSnapshot()
    updateForm(key, value)
  }

  const selectedTextContent =
    selectedText === "title"
      ? form.title
      : selectedText === "subtitle"
        ? form.subtitle
        : selectedText === "flavor"
          ? form.flavor
          : selectedText === "info"
            ? form.info
            : selectedText === "date"
              ? form.period
              : form.price

  const updateSelectedTextStyle = (patch: Partial<TextObjectStyle>) => {
    if (
      Object.entries(patch).every(
        ([key, value]) =>
          textStyles[selectedText][key as keyof TextObjectStyle] === value,
      )
    ) {
      return
    }
    captureUndoSnapshot()
    setTextStyles((current) => ({
      ...current,
      [selectedText]: { ...current[selectedText], ...patch },
    }))
  }

  const updatePhotoTransform = (
    index: number,
    patch: Partial<{ x: number; y: number; scale: number }>,
    recordHistory = true,
  ) => {
    const currentTransform = photoTransforms[index]
    if (
      Object.entries(patch).every(
        ([key, value]) =>
          currentTransform[key as keyof typeof currentTransform] === value,
      )
    ) {
      return
    }
    if (recordHistory) captureUndoSnapshot()
    setPhotoTransforms((current) =>
      current.map((transform, photoIndex) =>
        photoIndex === index ? { ...transform, ...patch } : transform,
      ),
    )
  }

  const updateLogoTransform = (
    patch: Partial<{ x: number; y: number; scale: number }>,
  ) => {
    if (
      Object.entries(patch).every(
        ([key, value]) =>
          logoTransform[key as keyof typeof logoTransform] === value,
      )
    ) {
      return
    }
    captureUndoSnapshot()
    setLogoTransform((current) => ({ ...current, ...patch }))
  }

  const updateBrightness = (value: number) => {
    if (brightness === value) return
    captureUndoSnapshot()
    setBrightness(value)
  }

  const startTextDrag = (
    event: ReactPointerEvent<HTMLElement>,
    element: TextElement,
  ) => {
    event.preventDefault()
    event.stopPropagation()
    setSelectedText(element)
    setEditorTab("text")
    const origin = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      x: textStyles[element].x,
      y: textStyles[element].y,
    }
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)
    const posterBounds = target
      .closest(".editorial-poster")
      ?.getBoundingClientRect()

    let recorded = false
    const move = (moveEvent: PointerEvent) => {
      const deltaX = moveEvent.clientX - origin.pointerX
      const deltaY = moveEvent.clientY - origin.pointerY
      if (Math.abs(deltaX) < 0.5 && Math.abs(deltaY) < 0.5) return
      if (!recorded) {
        captureUndoSnapshot()
        recorded = true
      }
      const posterWidth = posterBounds?.width ?? 405
      const posterHeight = posterBounds?.height ?? posterWidth * 1.414
      setTextStyles((current) => ({
        ...current,
        [element]: {
          ...current[element],
          x: Math.max(
            -45,
            Math.min(
              45,
              origin.x + (deltaX / posterWidth) * 100,
            ),
          ),
          y: Math.max(
            -45,
            Math.min(
              45,
              origin.y + (deltaY / posterHeight) * 100,
            ),
          ),
        },
      }))
    }
    const stop = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", stop)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", stop)
  }

  const startPhotoDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    photoDragRef.current = {
      x: event.clientX,
      y: event.clientY,
      startX: photoTransform.x,
      startY: photoTransform.y,
      recorded: false,
    }
  }

  const movePhoto = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const bounds = event.currentTarget.getBoundingClientRect()
    pendingPhotoTransform.current = {
      x: Math.max(
        -9,
        Math.min(
          9,
          photoDragRef.current.startX +
            ((event.clientX - photoDragRef.current.x) / bounds.width) * 20,
        ),
      ),
      y: Math.max(
        -9,
        Math.min(
          9,
          photoDragRef.current.startY +
            ((event.clientY - photoDragRef.current.y) / bounds.height) * 20,
        ),
      ),
    }
    if (
      pendingPhotoTransform.current.x === photoTransform.x &&
      pendingPhotoTransform.current.y === photoTransform.y
    ) {
      return
    }
    if (!photoDragRef.current.recorded) {
      captureUndoSnapshot()
      photoDragRef.current.recorded = true
    }
    if (photoFrameRef.current !== null) return
    photoFrameRef.current = window.requestAnimationFrame(() => {
      updatePhotoTransform(
        activePhotoIndex,
        pendingPhotoTransform.current,
        false,
      )
      photoFrameRef.current = null
    })
  }

  const goBackStep = () => {
    if (step === 2) onBack()
    else setStep((current) => (current - 1) as 2 | 3 | 4 | 5)
  }

  const customContent = {
    eyebrow: form.eyebrow,
    title: form.title,
    subtitle: form.subtitle,
    flavor: form.flavor,
    info: form.info,
    date: form.period,
    place: form.price,
    brandName: form.brandName,
  }

  const placeholderContent = {
    title: baseContent.titleAccent,
    subtitle: baseContent.title,
    flavor:
      poster.category === "소개" || poster.category === "할인/프로모션"
        ? "예: 상큼한 과육과 부드러운 크림"
        : "",
    info: baseContent.copy,
    date: baseContent.date,
    place:
      poster.category === "할인/프로모션"
        ? "예: 6,500원"
        : poster.category === "공지/주의"
          ? "예: 방문 고객 또는 1층 매장"
          : baseContent.place,
  }
  const hasEnteredContent =
    Object.values(form).some((value) => value.trim()) ||
    Object.values(finalTexts).some((value) => value.trim()) ||
    photoPreviews.some(Boolean) ||
    Boolean(logoPreview) ||
    useAiImage ||
    skipLogo

  const preview = (
    <div
      className={`flow-poster mood-${mood} variation-${backgroundVariation}`}
      style={
        {
          "--preview-background": previewBackground,
          "--preview-ink": selectedPalette[1],
          "--preview-accent": selectedPalette[2],
        } as CSSProperties
      }
    >
      <PosterArtwork
        type={poster.type}
        layout={poster.layout}
        photoSrcs={photoPreviews}
        logoSrc={skipLogo ? "" : logoPreview}
        customContent={customContent}
        placeholderContent={placeholderContent}
        photoTransforms={photoTransforms}
        textStyles={textStyles}
        logoTransform={logoTransform}
        showPlaceholders={step === 2}
        hideIssue
        editable={step === 4}
        selectedText={selectedText}
        onSelectText={(element) => {
          setSelectedText(element)
          setEditorTab("text")
        }}
        onTextInput={updateTextContent}
        onTextPointerDown={startTextDrag}
      />
      {step === 2 && (
        <span
          className={`guide-highlight guide-${activeField.toLowerCase()}`}
          aria-hidden="true"
        />
      )}
    </div>
  )

  return {
    poster,
    final,
    finalTexts,
    setFinalTexts,
    updateFinalText,
    editFinalText,
    finalTextStyles,
    setFinalTextStyles,
    updateFinalTextStyle,
    applyFinalFont,
    selectedFinalText,
    setSelectedFinalText,
    finalLogoTransforms,
    setFinalLogoTransforms,
    updateFinalLogoTransform,
    selectedFinalLogo,
    setSelectedFinalLogo,
    onBack,
    imageSlotCount,
    step,
    setStep,
    photoPreviews,
    setPhotoPreviews,
    logoPreview,
    uploads,
    setLogoPreview,
    useAiImage,
    photoDescriptions,
    setPhotoDescriptions,
    aiPhotoSlots,
    setAiPhotoSlots,
    aiPhotoJobs,
    aiPhotoNotice,
    aiPhotoRemaining,
    aiPhotoRunning,
    generateAiPhoto,
    businessKind,
    setBusinessKind,
    setUseAiImage,
    skipLogo,
    setSkipLogo,
    activeField,
    setActiveField,
    baseContent,
    categoryQuestions,
    placeFieldLabel,
    placeFieldPlaceholder,
    form,
    setForm,
    mood,
    setMood,
    paletteIndex,
    setPaletteIndex,
    referencePreview,
    setReferencePreview,
    extraKeyword,
    setExtraKeyword,
    generating,
    setGenerating,
    generationStage,
    setGenerationStage,
    aiCredits,
    setAiCredits,
    posterGenerationCount,
    setPosterGenerationCount,
    showGenerationConfirm,
    setShowGenerationConfirm,
    editorTab,
    setEditorTab,
    backgroundVariation,
    setBackgroundVariation,
    brightness,
    setBrightness,
    photoTransforms,
    setPhotoTransforms,
    activePhotoIndex,
    setActivePhotoIndex,
    logoTransform,
    setLogoTransform,
    textStyles,
    setTextStyles,
    selectedText,
    setSelectedText,
    downloaded,
    setDownloaded,
    rating,
    setRating,
    timeSaved,
    setTimeSaved,
    showTemplateExitDialog,
    setShowTemplateExitDialog,
    undoStack,
    setUndoStack,
    redoStack,
    setRedoStack,
    canvasZoom,
    setCanvasZoom,
    canvasPosterRef,
    photoDragRef,
    photoFrameRef,
    pendingPhotoTransform,
    textStyle,
    photoTransform,
    createEditorSnapshot,
    restoreEditorSnapshot,
    captureUndoSnapshot,
    undoLastChange,
    redoLastChange,
    selectedMood,
    selectedPalette,
    previewBackground,
    generationMessages,
    startAiPosterGeneration,
    requestAiPosterGeneration,
    readFile,
    readPhoto,
    updateForm,
    formatPrice,
    selectMood,
    selectPalette,
    updateTextContent,
    selectedTextContent,
    updateSelectedTextStyle,
    updatePhotoTransform,
    updateLogoTransform,
    updateBrightness,
    startTextDrag,
    startPhotoDrag,
    movePhoto,
    goBackStep,
    customContent,
    placeholderContent,
    hasEnteredContent,
    preview,
  }
}

export type DesignFlowState = ReturnType<typeof useDesignFlow>
