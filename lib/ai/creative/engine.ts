import { extractProduct, compose, checkCopy } from "./content"
import { plan, won, dates, amount } from "./plan"
import { design } from "./design"
type Photo = { id: string, ratio: number, role: string }
type Doc = { id: string, text: string }
type RequestData = { memo: string, photos: Photo[], docs: Doc[], edits: string[] }
function check(v: unknown): asserts v {
  if (!v) throw Error("입력 형식 또는 수정 대상 확인 필요")
}
function fields(v: object, keys: string) {
  check(v && Object.keys(v).every((k) => keys.split(" ").includes(k)))
}
function validate(r: RequestData) {
  fields(r, "memo photos docs edits")
  check(
    typeof r.memo === "string" &&
      r.memo.length <= 5000 &&
      Array.isArray(r.docs) &&
      Array.isArray(r.photos) &&
      Array.isArray(r.edits) &&
      r.docs.length + r.photos.length <= 8 &&
      r.edits.length <= 20,
  )
  const ids = new Set()
  for (const d of r.docs) {
    fields(d, "id text")
    check(
      typeof d.id === "string" &&
        /^doc\d+$/.test(d.id) &&
        typeof d.text === "string" &&
        Buffer.byteLength(d.text) <= 51200,
    )
    ids.add(d.id)
  }
  for (const p of r.photos) {
    fields(p, "id ratio role")
    check(
      typeof p.id === "string" &&
        /^photo\d+$/.test(p.id) &&
        Number.isFinite(p.ratio) &&
        p.ratio >= 0.05 &&
        p.ratio <= 20 &&
        ["logo", "food", "reference"].includes(p.role),
    )
    ids.add(p.id)
  }
  check(ids.size === r.docs.length + r.photos.length)
  for (const e of r.edits)
    check(
      typeof e === "string" &&
        e.length <= 300 &&
        !/prototype|constructor|__|[<>/{}]/i.test(e),
    )
}
export function create(r: RequestData, asOf: string) {
  validate(r)
  const original = plan(r.memo, r.docs, asOf)
  const brief = extractProduct(original, r.memo)
  const initial = () => ({
    blocks: brief ? compose(brief) : structuredClone(original.blocks),
    product: structuredClone(brief),
    large: false,
    warm: false,
    memo: r.memo,
  })
  let state = initial()
  const history: string[] = []
  for (const e of r.edits) {
    const rows = state.blocks
    const prices = e.match(amount)
    const day = e.match(
      /(?:이번|다음)\s*주\s*[월화수목금토일]요일|내일|모레|오늘/,
    )
    if (/첫 번째|처음으로|최초/.test(e)) {
      state = initial()
      history.push("reset")
    } else if (prices && prices.length === 1 && /가격|변경|바꿔/.test(e)) {
      const hits = rows.filter((b) => b.text.match(amount))
      check(
        !original.question &&
          hits.length === 1 &&
          hits[0].text.match(amount)?.length === 1 &&
          !/할인|이상|이하|%/.test(hits[0].text),
      )
      hits[0].text = hits[0].text.replace(
        amount,
        won(prices[0]).toLocaleString("ko-KR") + "원",
      )
      if (state.product?.price)
        state.product.price = {
          value: won(prices[0]),
          factId: "edit-" + history.length,
        }
      history.push("price")
    } else if (day && /날짜/.test(e)) {
      const date = /\d{4}-\d\d-\d\d|\d+월\s*\d+일/g
      const hits = rows.filter((b) => b.text.match(date))
      check(
        hits.length === 1 &&
          hits[0].text.match(date)?.length === 1 &&
          !/[~～]/.test(hits[0].text),
      )
      hits[0].text = hits[0].text.replace(date, dates(day[0], asOf))
      history.push("date")
    } else if (/영어.*빼/.test(e)) {
      if (state.product) state.product.english = false
      state.blocks = rows.filter((b) =>
        state.product ? b.role !== "badge" : !/^[A-Za-z !.]+$/.test(b.text),
      )
      history.push("removeEnglish")
    } else if (/사진.*크게/.test(e)) {
      state.large = true
      history.push("enlarge")
    } else if (/따뜻/.test(e)) {
      state.warm = true
      history.push("warm")
    } else if (/고급/.test(e)) {
      state.memo += " 고급"
      history.push("premium")
    } else if (/강조|대표 메뉴/.test(e)) {
      check(!state.product)
      const hits = rows
        .slice(1)
        .filter(
          (b) => e.includes(b.text.split(/\s+\d/)[0]) || e.includes(b.text),
        )
      check(hits.length === 1)
      hits[0].role = "accent"
      rows.splice(rows.indexOf(hits[0]), 1)
      rows.splice(1, 0, hits[0])
      history.push("promote")
    } else check(false)
  }
  const photos = /참고로만|옆 가게|사진.*빼/.test(r.memo) ? [] : r.photos
  if (state.product) check(checkCopy(state.product, state.blocks))
  const layout = design({ ...state, goals: original.goals, photos })
  if (original.question) layout.quality.errors.push("핵심 정보 확인 필요")
  return {
    ...original,
    product: state.product,
    contentMode: state.product ? "product" : "general",
    groups: [{ id: "main", children: state.blocks.map((b) => b.id) }],
    reviewStatus: original.question ? "clarification" : "draft",
    asOf,
    history,
    blocks: state.blocks,
    version: history.length,
    design: layout,
    visualAnalysis: "미연결",
  }
}

// The studio receives only renderable fields. Developer analysis stays on /plan.
export function studioResult(draft: ReturnType<typeof create>) {
  const { question, mode, reviewStatus, publishable } = draft
  if (question) return { question, mode, reviewStatus, publishable }
  const { pages, bg, ink, font, quality } = draft.design
  const { direction, composition } = draft.design
  return {
    question,
    mode,
    reviewStatus,
    publishable,
    design: {
      pages,
      bg,
      ink,
      font,
      quality,
      composition,
      direction: Boolean(direction),
    },
  }
}
