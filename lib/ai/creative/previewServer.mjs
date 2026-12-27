import {
  chooseBox,
  editable,
  inspectReveal,
  inspectText,
  parsePrice,
  proveRegion,
  readScene,
  regenerateText,
  regionInstruction,
  textIdentity,
} from "./textEdit.mjs"
import { claim, hasSaved, slotStatus } from "./phase10Slots.mjs"
import { separatePoster, regenerate, posterParts } from "./posterParts.mjs"
import { randomUUID, createHash } from "node:crypto"
import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import sharp from "sharp"
import { campaign, editRegion, uri } from "./campaign.mjs"
import { experiment } from "./phase11Slots.mjs"
import { checkPrice, recordPrice } from "./priceCheck.mjs"
import { createTransport, ensure, png, StudioError } from "./transport.mjs"

const examples = {
  latte: ["phase6-edits-20261222174848287-aa667ff1", "premium-latte-price"],
  title: ["phase6-edits-20261222175410700-1a0e3815", "brush-latte-title"],
  burger: ["phase6-edits-20261222175410700-1a0e3815", "burger-price"],
}
const pastaRect = { x: 715, y: 2125, width: 60, height: 104 }
const proof = (name) =>
  readFileSync(join(process.cwd(), ".tmp-phase7-proof", name + ".png"))
const posters = [
  "cafe-strawberry-latte",
  "korean-kimchi-stew",
  "bakery-strawberry-cake",
  "restaurant-cheeseburger",
  "pub-haemul-pajeon",
]
const store = (globalThis.__clickPreview ??= new Map())
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
}
const json = (data, status = 200) => Response.json(data, { status, headers })
const replay = () => process.env.CLICK_PHASE9 === "review"
const live = () =>
  replay() ||
  (process.env.CLICK_PHASE7 === "live" && process.env.CLICK_AI_MODE === "live")
export function allowed(request) {
  const host = request.headers.get("host")
  return (
    process.env.NODE_ENV === "development" &&
    !process.env.VERCEL &&
    /^(localhost|127\.0\.0\.1):\d+$/.test(host) &&
    (request.method === "GET" ||
      request.headers.get("origin") === "http://" + host)
  )
}
function artworkPath(key) {
  const root = join(process.cwd(), ".tmp-press")
  if (key === "pasta")
    return join(process.cwd(), ".tmp-phase7-proof", "before.png")
  if (Object.hasOwn(examples, key))
    return join(root, ...examples[key], "original.png")
  if (posters.includes(key))
    return join(root, "phase6-20261222174309781-30fea394", key, "poster.png")
}

export async function previewGet(req) {
  if (!allowed(req)) return json({}, 404)
  const params = new URL(req.url).searchParams
  const id = params.get("id")
  if (params.has("cover")) {
    const path = artworkPath(params.get("cover"))
    if (!path || !existsSync(path)) return json({}, 404)
    const data = await sharp(path)
      .resize({ width: 840, withoutEnlargement: true })
      .webp({ quality: 88 })
      .toBuffer()
    return new Response(data, {
      headers: { ...headers, "Content-Type": "image/webp" },
    })
  }
  if (!id)
    return json({
      live: live(),
      objects: live() && (replay() || process.env.CLICK_PHASE9 === "live"),
      replay: replay(),
      available: ["pasta", "title", "burger", "latte", ...posters].filter(
        (key) =>
          existsSync(artworkPath(key)) &&
          (key !== "pasta" ||
            existsSync(join(process.cwd(), ".tmp-phase7-proof", "after.png"))),
      ),
      pasta: existsSync(join(process.cwd(), ".tmp-phase7-proof", "after.png")),
    })
  const item = store.get(id)
  if (!item || item.expires < Date.now()) return json({}, 404)
  return new Response(item.data, {
    headers: { ...headers, "Content-Type": "image/png" },
  })
}
async function upload(file) {
  if (!file || (file instanceof File && !file.name && !file.size)) return null
  ensure(
    file instanceof File &&
      file.size <= 5000000 &&
      /^image\/(png|jpeg|webp)$/.test(file.type),
    "첨부는 5MB 이하 PNG, JPEG, WebP만 가능합니다.",
  )
  const photo = sharp(Buffer.from(await file.arrayBuffer()), {
    limitInputPixels: 24000000,
  })
  const meta = await photo.metadata()
  ensure(
    ["png", "jpeg", "webp"].includes(meta.format) && !((meta.pages || 1) > 1),
    "지원하지 않는 이미지입니다.",
  )
  return uri(
    await photo
      .rotate()
      .resize(1400, 1400, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer(),
  )
}
export function literalCopy(memo) {
  const m =
    /^(신메뉴\s+)?([^\d,.!?\n]{1,32}?)\s+([1-9]\d{0,6}|[1-9]\d{0,2}(?:,\d{3}){1,2})\s*원(?:\s|[.,!]|$)/u.exec(
      memo,
    )
  if (
    !m ||
    /할인|증정|기간|특가|세트 구매|\d+원.*\d+원|[%]/.test(memo) ||
    /[은는이가을를] |우리 |가격|출시/.test(m[2])
  )
    return ""
  return [
    m[1]?.trim(),
    m[2].trim(),
    Number(m[3].replaceAll(",", "")).toLocaleString("ko-KR") + "원",
  ]
    .filter(Boolean)
    .join("\n")
}
export function reserve(kind, identity, resume = false) {
  // Phase 11C 실험은 이름별 폴더와 승인을 쓰고, 설정이 없으면 기존과 같습니다.
  const trial = experiment()
  const phase9 = !!trial || replay() || process.env.CLICK_PHASE9 === "live"
  const root =
    trial?.root ?? join(process.cwd(), phase9 ? ".tmp-phase9" : ".tmp-phase7")
  mkdirSync(root, { recursive: true })
  const hash = createHash("sha256").update(identity).digest("hex")
  const folder = join(root, kind + "-" + hash)
  if (phase9 && kind === "split" && existsSync(join(folder, "usage.json"))) {
    const write = (file, obj) =>
      writeFileSync(
        join(folder, "rechecked-" + file),
        Buffer.isBuffer(obj) ? obj : JSON.stringify(obj, null, 2),
        { mode: 0o600 },
      )
    write.read = (part) => readFileSync(join(folder, part.id + ".png"))
    return write
  }
  if (resume && kind === "generate") {
    for (const file of ["resumed-result.png", "result.png"]) {
      if (existsSync(join(folder, file))) {
        const saved = readFileSync(join(folder, file))
        png(uri(saved))
        const shown =
          JSON.parse(readFileSync(join(folder, "review.json"), "utf8")).final
            ?.copy || ""
        return { saved, copy: shown, hasPrice: /\d\s*원|₩/.test(shown) }
      }
    }
    ensure(!phase9, "저장된 포스터가 없습니다.")
    const load = (file) => JSON.parse(readFileSync(join(folder, file), "utf8"))
    const prior = load("usage.json")
    ensure(
      prior.llmCalls === 1 &&
        prior.imageCalls === 0 &&
        load("review.json").accepted === false,
      "이미지 호출 전 기획 검증 실패만 복구할 수 있습니다.",
    )
    const raw = load("helium.json").text
    ensure(typeof raw === "string" && raw.length > 0, "원문 없음")
    try {
      writeFileSync(join(folder, "resume.lock"), "once", { flag: "wx" })
    } catch {
      throw new StudioError("이미 이어서 실행한 기획입니다.")
    }
    const write = (file, obj) =>
      writeFileSync(
        join(folder, "resumed-" + file),
        Buffer.isBuffer(obj) ? obj : JSON.stringify(obj, null, 2),
        { mode: 0o600 },
      )
    write.raw = raw
    return write
  }
  ensure(!replay(), "저장된 작업을 찾을 수 없습니다.")
  const limit = Number(
    process.env[
      trial
        ? trial.limit(kind)[0]
        : phase9
        ? "CLICK_P9_" + kind.toUpperCase()
        : kind === "edit"
          ? "CLICK_P7_EDITS"
          : "CLICK_P7_POSTERS"
    ],
  )
  const max = trial
    ? trial.limit(kind)[1]
    : phase9 ? (kind === "generate" ? 3 : 1) : kind === "edit" ? 3 : 2
  ensure(
    Number.isInteger(limit) &&
      limit > 0 &&
      limit <= max &&
      Array.from({ length: limit }, (_, i) =>
        join(root, kind + i + ".lock"),
      ).some((file) => !existsSync(file)),
    "개발용 승인 횟수를 모두 사용했거나 한도가 없습니다.",
  )
  try {
    mkdirSync(folder, { mode: 0o700 })
  } catch {
    throw new StudioError("이미 접수한 요청입니다. 중복 호출을 차단했습니다.")
  }
  for (let i = 0; i < limit; i++) {
    try {
      writeFileSync(join(root, kind + i + ".lock"), hash, { flag: "wx" })
      const write = (file, obj) =>
        writeFileSync(
          join(folder, file),
          Buffer.isBuffer(obj) ? obj : JSON.stringify(obj, null, 2),
          { mode: 0o600 },
        )
      write.folder = folder
      return write
    } catch (e) {
      if (e.code !== "EEXIST") throw e
    }
  }
  throw new StudioError("개발용 승인 횟수를 모두 사용했거나 한도가 없습니다.")
}
export async function previewPost(req) {
  if (!allowed(req)) return json({}, 404)
  const length = Number(req.headers.get("content-length"))
  if (!length || length > 10500000)
    return json({ error: "첨부 용량을 확인하세요." }, 413)
  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      let step = "요청 확인",
        save
      const usage = { llmCalls: 0, imageCalls: 0, layerCalls: 0 }
      const emit = (data) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(data) + "\n"))
        } catch {}
      }
      const stage = (label) => {
        step = label
        emit({ stage: step })
      }
      try {
        const form = await req.formData()
        const get = (k) => String(form.get(k) || "").trim()
        const paid = live(),
          kind = get("action")
        ensure(
          ["generate", "edit", "split", "object", "textCheck", "text"].includes(
            kind,
          ) &&
            get("mode") === (replay() ? "review" : paid ? "live" : "mock"),
          "모드를 다시 확인하세요.",
        )
        const config = {
          provider: "fal-openrouter",
          model: "google/gemini-helium",
          fal: process.env.FAL_KEY,
        }
        if (replay())
          ensure(
            ["generate", "split", "textCheck", "text"].includes(kind),
            "저장 결과 검토 전용입니다.",
          )
        else if (paid && kind !== "textCheck")
          ensure(
            config.fal && get("consent") === "yes",
            "fal 설정 및 전송 동의가 필요합니다.",
          )
        const memo = get("memo"),
          sample = get("sample")
        // 대화체 입력은 기획에서 확정한 표시 문구로 바뀝니다. 상품명 수정의 근거로 씁니다.
        let copy = get("copy") || literalCopy(memo)
        ensure(memo && memo.length <= 2000, "홍보할 내용을 입력하세요.")
        const root = join(process.cwd(), ".tmp-press")
        let source, data, rect, validation, expected, report
        if (kind === "generate") {
          stage("첨부 확인")
          const photo = await upload(form.get("photo")),
            logo = await upload(form.get("logo"))
          if (paid) {
            ensure(
              copy.length <= 400 &&
                (copy || !/할인|증정|특가|기간|%|\d+원.*\d+원/.test(memo)),
              "표시할 정확한 문구를 확인하세요.",
            )
            save = reserve(
              kind,
              JSON.stringify([memo, copy, photo, logo]),
              replay() || get("resume") === "yes",
            )
            if (save.saved) {
              data = save.saved
              usage.hasPrice = save.hasPrice
              copy = save.copy || copy
              save = undefined
              stage("저장된 포스터 복원")
            } else
              data = await campaign({
                onCopy: (text) => {
                  copy = text
                },
                onSource: (url) => {
                  source = url
                },
                config,
                memo,
                copy,
                photo,
                logo,
                usage,
                stage,
                save,
                recovered: save.raw,
              })
          } else {
            stage("저장된 기획과 포스터 확인")
            if (sample === "pasta") {
              data = proof("before")
              rect = pastaRect
              expected = "16,000원"
            } else if (Object.hasOwn(examples, sample)) {
              const dir = join(root, ...examples[sample])
              data = readFileSync(join(dir, "original.png"))
              const c = JSON.parse(readFileSync(join(dir, "case.json"), "utf8"))
              rect = c.maskBounds
              expected = c.expectedText
            } else {
              ensure(posters.includes(sample), "저장된 사례를 선택하세요.")
              data = readFileSync(
                join(
                  root,
                  "phase6-20261222174309781-30fea394",
                  sample,
                  "poster.png",
                ),
              )
            }
          }
        } else {
          const base = store.get(get("id"))
          ensure(
            base && base.expires > Date.now() && base.paid === paid,
            "원본이 만료되었습니다.",
          )
          if (["split", "object", "textCheck", "text"].includes(kind)) {
            ensure(
              paid && (replay() || process.env.CLICK_PHASE9 === "live"),
              "라이브 모드 전용입니다.",
            )
            const io = createTransport(config)
            if (kind === "textCheck" || kind === "text") {
              const id = get("part")
              ensure(
                Object.hasOwn(editable, id) && base.parts,
                "가격이나 상품명 객체를 먼저 선택하세요.",
              )
              const slotName = editable[id].slot
              const scene = await readScene(base, id, get("scene"))
              const checked = await inspectText(base, id, get("value"), scene, { redraw: get("redraw") === "yes" })
              const identity = textIdentity(base, id, checked.value + (checked.redraw ? " (다시 그리기)" : ""))
              if (id === "price") base.ghost = checked.ghost.verdict
              if (kind === "textCheck") {
                emit({
                  check: {
                    value: checked.value,
                    previous: checked.previous,
                    region: checked.region,
                    ghost: checked.ghost,
                    hidden: uri(checked.hiddenCrop),
                    ratio: checked.ratio,
                    wide: checked.wide,
                    saved: hasSaved(slotName, identity),
                    objectSlot: slotStatus(slotName),
                    regionSlot: slotStatus("region"),
                  },
                  usage,
                })
                return
              }
              // 아래 확인이 모두 끝난 뒤에만 승인 1회를 씁니다.
              const wide = chooseBox(checked, get("fit"), get("agreed"))
              ensure(
                checked.ghost.verdict === "clear" ||
                  get("ghostConfirmed") === "yes",
                "글자를 숨긴 화면에서 잔상이 없는지 먼저 확인하세요.",
              )
              const slot = claim(slotName, identity, { savedOnly: replay() })
              save = slot.save
              stage("글자 객체 재생성")
              const { edit, report } = await regenerateText({
                io,
                base,
                id,
                scene,
                checked,
                wide,
                usage,
                save,
                cached: slot.cached,
              })
              // 적용한 수정은 다음 검사와 합성에서도 같은 이미지로 쓰입니다.
              const key = randomUUID()
              base.edits = { ...base.edits, [key]: edit }
              emit({ edit: { ...edit, key }, report, usage })
              return
            }
            if (kind === "split") {
              if (!base.parts) {
                save = reserve("split", base.data)
                stage("객체 분리 및 재합성 검사")
                const cached =
                  save.read && posterParts(base.copy, base.logo).map(save.read)
                ensure(!replay() || cached, "저장된 분리 결과가 없습니다.")
                if (cached) stage("저장된 분리 결과 재검증")
                base.parts = await separatePoster(io, base, usage, save, cached)
              }
              if (!base.reveal) {
                stage("객체를 뺀 자리 검사")
                base.reveal = await inspectReveal(base)
                save?.("reveal.json", base.reveal)
              }
              emit({ parts: base.parts, reveal: base.reveal, usage, reused: usage.layerCalls === 0 })
            } else {
              const part = base.parts?.find((p) => p.id === get("part"))
              const instruction = get("instruction")
              ensure(
                part && instruction && instruction.length <= 400,
                "객체와 수정 내용을 확인하세요.",
              )
              ensure(
                !Object.hasOwn(editable, part.id),
                "가격과 상품명은 새 글자 입력란에서 수정하세요.",
              )
              save = reserve(
                "edit",
                JSON.stringify([get("part"), instruction, uri(base.data)]),
              )
              stage("객체 재생성")
              const candidate = await regenerate(
                io,
                base,
                part,
                instruction,
                usage,
                save,
              )
              emit({ candidate, usage })
            }
            return
          }
          const regionPrice =
            get("route") === "price" ? parsePrice(get("price")) : ""
          let slot
          if (regionPrice)
            ensure(
              paid &&
                process.env.CLICK_PHASE9 === "live" &&
                (!base.parts?.some((part) => part.id === "price") ||
                  (base.ghost && base.ghost !== "clear") ||
                  slotStatus("price").used),
              "가격 객체를 다시 만들 수 없을 때만 영역 수정을 쓸 수 있습니다.",
            )
          const instruction = regionPrice
            ? regionInstruction(regionPrice)
            : get("instruction")
          ensure(
            instruction &&
              instruction.length <= 400 &&
              get("confirmed") === "yes",
            "요청과 영역을 확인하세요.",
          )
          rect = JSON.parse(get("rect"))
          stage("수정 영역 확인")
          const result = await editRegion({
            base: base.data,
            rect,
            instruction,
            stage,
            generate: async (prompt, original, mask) => {
              if (!paid) {
                ensure(
                  base.rect &&
                    Object.keys(base.rect).every(
                      (k) => base.rect[k] === rect[k],
                    ) &&
                    instruction
                      .replace(/[,\s]/g, "")
                      .includes(base.expected.replaceAll(",", "")),
                  "저장된 수정 예시의 문구와 영역만 재생할 수 있습니다.",
                )
                if (base.sample === "pasta") return proof("after")
                return readFileSync(
                  join(root, ...examples[base.sample], "edited.png"),
                )
              }
              const identity = JSON.stringify([
                original,
                [rect.x, rect.y, rect.width, rect.height],
                instruction,
              ])
              slot = regionPrice ? claim("region", identity) : undefined
              save = slot ? slot.save : reserve(kind, identity)
              save("edit.json", { rect, prompt })
              if (slot?.cached) return slot.cached
              stage("Nano Banana 3 부분 수정")
              const raw = png(
                await createTransport(config).image(prompt, original, usage, {
                  mask,
                  fullCanvas: true,
                }),
              )
              save("model.png", raw)
              return raw
            },
          })
          data = result.edited
          validation = result.validation
          if (regionPrice)
            report = await proveRegion({
              base,
              edited: data,
              rect,
              price: regionPrice,
              save,
              cached: slot.cached,
            })
          rect = undefined
          if (save) save("validation.json", validation)
        }
        if (save) save("result.png", data)
        // 완성된 그림에서 가격을 무료로 잽니다. 경고만 하고 다시 만들지 않습니다.
        let price
        if (kind === "generate" && paid) {
          stage("가격 크기·대비 확인")
          price = await checkPrice(data, copy)
          if (save) recordPrice(save, price)
        }
        const id = randomUUID()
        for (const [key, item] of store)
          if (item.expires < Date.now()) store.delete(key)
        while (store.size >= 12) store.delete(store.keys().next().value)
        store.set(id, {
          source,
          copy: copy || (usage.hasPrice ? "₩" : ""),
          logo: !!form.get("logo")?.size,
          data,
          paid,
          rect,
          expected,
          sample,
          expires: Date.now() + 1800000,
        })
        emit({
          id,
          width: data.readUInt32BE(16),
          height: data.readUInt32BE(20),
          rect,
          expected,
          validation,
          report,
          price,
          usage,
        })
      } catch (e) {
        emit({
          error:
            step +
            " · " +
            (e instanceof StudioError
              ? e.message
              : e instanceof TypeError
                ? "타입 오류"
                : e instanceof RangeError
                  ? "범위 오류"
                  : "입력 또는 로컬 저장본을 확인하세요."),
          usage,
        })
      } finally {
        try {
          save?.("usage.json", usage)
        } finally {
          controller.close()
        }
      }
    },
  })
  return new Response(stream, {
    headers: { ...headers, "Content-Type": "application/x-ndjson" },
  })
}
