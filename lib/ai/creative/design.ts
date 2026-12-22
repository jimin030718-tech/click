import { designContext, materialize, productDirection } from "./artDirection"
import { profiles } from "./profiles"
type Block = { id: string, text: string, role: string }
type Input = {
  memo: string
  goals: string[]
  blocks: Block[]
  photos: { id: string, ratio: number, role: string, space?: string }[]
  large?: boolean
  warm?: boolean
  brand?: string
  widthMm?: number
  product?: import("./content").ProductBrief
}
type Box = Block & { x: number, y: number, w: number, h: number, size: number }
function light(hex: string) {
  return [0.2126, 0.7152, 0.0722].reduce((sum, k, i) => {
    const v = parseInt(hex.slice(i * 2 + 1, i * 2 + 3), 16) / 255
    return sum + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  }, 0)
}
function contrast(a: string, b: string) {
  const l = light(a),
    r = light(b)
  return (Math.max(l, r) + 0.05) / (Math.min(l, r) + 0.05)
}
function lines(text: string, w: number, size: number) {
  return text
    .split("\n")
    .reduce(
      (n, line) =>
        n +
        Math.max(
          1,
          Math.ceil(
            Array.from(line).length /
              Math.max(1, Math.floor(w / (size * 1.08))),
          ),
        ),
      0,
    )
}
export function review(input: Input, pages: Box[][], bg: string, ink: string) {
  const errors = new Set<string>()
  const ratio = contrast(bg, ink)
  if (!(ratio >= 4.5)) errors.add("대비 부족")
  const flat = pages.flat()
  for (const block of input.blocks) {
    if (
      !block.text.trim() ||
      flat
        .filter((b) => b.id === block.id)
        .map((b) => b.text)
        .join("") !== block.text
    )
      errors.add("누락 또는 원문 불일치 " + block.id)
  }
  for (const page of pages)
    page.forEach((a, i) => {
      if (a.x < 36 || a.y < 36 || a.x + a.w > 564 || a.y + a.h > 804)
        errors.add("인쇄 영역")
      if (
        page
          .slice(0, i)
          .some(
            (b) =>
              b.x < a.x + a.w &&
              a.x < b.x + b.w &&
              b.y < a.y + a.h &&
              a.y < b.y + b.h,
          )
      )
        errors.add("보호 영역 겹침")
      if (a.role === "photo") {
        const src = input.photos.find((p) => p.id === a.id)
        if (!src || !(src.ratio > 0 && Number.isFinite(src.ratio)))
          errors.add("이미지 비율")
      } else {
        if (
          a.size < 18 ||
          (((a.size * (input.widthMm ?? 210)) / 600) * 72) / 25.4 < 8
        )
          errors.add("작은 글자")
        if (lines(a.text, a.w, a.size) * a.size * 1.35 > a.h)
          errors.add("넘침 예상")
        if (!input.blocks.some((b) => b.id === a.id && b.role === a.role))
          errors.add("출처 없음")
      }
      if (
        a.role === "price" &&
        !input.blocks.some((b) => b.role === "item" || b.role === "title")
      )
        errors.add("가격 대상 확인")
    })
  return {
    errors: [...errors],
    contrast: ratio,
    render: "미검증",
    visualAI: "미연결",
    manual: ["상품·사진·가격 의미 연결", "글꼴 실측", "실물 인쇄"],
  }
}
export function design(input: Input) {
  const { blocks, memo } = input
  const photos = input.photos.filter(
    (p) => !/logo|로고|menu|reference|참고|메뉴판/i.test(p.role),
  )
  const logo = input.photos.find((p) => /logo|로고/i.test(p.role))
  const length = blocks.reduce((n, b) => n + b.text.length, 0)
  const ranked = profiles
    .map((p) => {
      const reject: string[] = []
      if (p.count > photos.length) reject.push("사진 부족")
      if (length > p.capacity) reject.push("글자 수 초과")
      if (p.focus === "price" && !blocks.some((b) => /원|%|1\+1/.test(b.text)))
        reject.push("금액 없음")
      if (reject.length) return { profile: p, reasons: reject, score: -1 }
      const reasons: string[] = []
      let score = 10
      function add(value: number, reason: string) {
        score += value
        reasons.push(reason)
      }
      if (
        input.goals.some((g) => p.goals.split(" ").some((k) => g.includes(k)))
      )
        add(34, "목적")
      if (input.product && p.id === (photos.length ? "hero" : "type"))
        add(45, "상품 중심 구성")
      if (memo.includes(p.style)) add(42, "취향")
      if (memo.includes(p.business) || memo.includes(p.food)) add(12, "업종")
      if (input.brand === p.bg) add(15, "브랜드")
      if (p.count === photos.length) add(12, "사진 수")
      if (photos.some((f) => Math.abs(f.ratio - p.ratio) < 0.35)) add(8, "비율")
      if (photos.some((f) => /없|좁/.test(f.space ?? "")) && p.height >= 300)
        add(5, "피사체 여유")
      if (length + blocks.length * 18 > 200 && p.height < 200) add(10, "정보량")
      if ((input.widthMm ?? 210) < 150 && p.focus === "title")
        add(9, "소형 출력")
      if (contrast(p.bg, p.ink) > 10) add(3, "대비")
      return { profile: p, reasons, score }
    })
    .sort((a, b) => b.score - a.score)
  const candidates = ranked.filter((c) => c.score >= 0).slice(0, 3)
  const rejected = ranked
    .filter((c) => !candidates.includes(c))
    .map((c) => ({
      id: c.profile.id,
      reasons: c.score < 0 ? c.reasons : ["점수 순위", ...c.reasons],
    }))
  const profile = candidates[0]?.profile ?? profiles[11]
  const bg = input.warm ? "#ffe1b9" : profile.bg,
    ink = input.warm ? "#47200f" : profile.ink
  if (input.product && photos.length <= 1 && !logo) {
    const context = designContext(
      blocks,
      photos,
      candidates.map((c) => c.profile),
    )
    const direction = productDirection(context, input.large)
    const pages = [materialize(context, direction)]
    return {
      pages,
      bg,
      ink,
      candidates,
      rejected,
      font: profile.font,
      fit: "contain",
      direction,
      composition: photos.length ? "product-photo" : "product-type",
      extension: "상품 사진 원본 비율 유지",
      quality: review(input, pages, bg, ink),
    }
  }
  const pages: Box[][] = [[]]
  let y = 36
  function reserve(h: number) {
    if (y + h > 804) {
      pages.push([])
      y = 36
    }
  }
  function place(b: Box) {
    pages[pages.length - 1].push(b)
  }
  if (logo) {
    place({
      id: logo.id,
      role: "photo",
      text: "",
      x: 436,
      y,
      w: 128,
      h: 54,
      size: 0,
    })
    y += 64
  }
  function write(block: Block) {
    let size =
      block.role === "title"
        ? 54
        : block.role === "price"
          ? 40
          : block.role === "accent"
            ? 34
            : 24
    if (block.role === profile.focus) size += block.role === "detail" ? 4 : 10
    while (size > 19 && lines(block.text, 528, size) > 2) size -= 2
    let rest = Array.from(block.text)
    do {
      let count = rest.length
      const height = (n: number) =>
        Math.ceil(lines(rest.slice(0, n).join(""), 528, size) * size * 1.35) + 4
      if (height(count) > 768) {
        let lo = 1,
          hi = Math.min(760, count)
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2)
          if (height(mid) <= 768) lo = mid
          else hi = mid - 1
        }
        count = lo
      }
      const h = height(count)
      reserve(h)
      place({
        ...block,
        text: rest.splice(0, count).join(""),
        x: 36,
        y,
        w: 528,
        h,
        size,
      })
      y += 14 + h
    } while (rest.length)
  }
  const first = blocks[0]?.role === "title" && profile.id !== "hero"
  if (first) write(blocks[0])
  for (let i = 0; i < photos.length; ) {
    const row = photos.slice(i, i + (profile.id === "hero" && i === 0 ? 1 : 2))
    const w = row.length === 1 ? 528 : 258
    const h = input.large ? 490 : profile.height
    reserve(h)
    row.forEach((f, k) =>
      place({
        id: f.id,
        role: "photo",
        text: "",
        x: 36 + k * 270,
        y,
        w,
        h,
        size: 0,
      }),
    )
    i += row.length
    y += h + 18
  }
  blocks.slice(first ? 1 : 0).forEach(write)
  // Give short photo-free announcements a centered hierarchy.
  const [heading, body] = pages[0]
  if (
    pages.length === 1 &&
    pages[0].length === 2 &&
    heading.role === "title" &&
    body.role !== "photo" &&
    body.text.length <= 48
  ) {
    heading.size = heading.text.length <= 4 ? 100 : 56
    heading.y = 88
    heading.h = 180
    body.y = 300
    body.h = 446
    body.size = 74
    while (
      body.size > 20 &&
      lines(body.text, body.w, body.size) * body.size * 1.35 > body.h
    )
      body.size -= 2
  }
  return {
    pages,
    bg,
    ink,
    candidates,
    rejected,
    font: profile.font,
    fit: "contain",
    extension: "사진 뒤 단색 배경 확장, 보호 영역 제외",
    quality: review(input, pages, bg, ink),
  }
}
