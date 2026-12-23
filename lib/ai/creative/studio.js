import { Failure, readLive, decodeImage } from "./response.mjs"
const $ = (id) => document.getElementById(id)
const el = (tag, text = "") =>
  Object.assign(document.createElement(tag), { textContent: text })
const toggle = document.querySelector(".mobile-menu-trigger")
toggle.onclick = () => {
  const menu = document.querySelector(".mobile-menu")
  if (menu) menu.remove()
  else {
    const box = el("div")
    box.className = "mobile-menu"
    for (const a of document.querySelectorAll(".navigation>a"))
      box.append(a.cloneNode(true))
    toggle.parentNode.append(box)
  }
  toggle.setAttribute("aria-expanded", String(!menu))
}
if ($("studio")) init()

function init() {
  let assets = [],
    serial = 0,
    base,
    versions = [],
    index = 0
  const report = (text) => {
    $($("start").hidden ? "status" : "question").textContent = text
  }
  let mode = "pending", layeredMode = false, layerBudget = 0
  $("compose").inert = true
  fetch("/mode")
    .then((r) => r.json())
    .then((config) => {
      mode = config.mode
      layeredMode = !!config.layered
      layerBudget = config.layers || 0
      $("checkPanel").hidden = config.checkMode !== "relaxed"
      if (mode !== "rules") {
        $("mode").textContent =
          mode === "mock"
            ? "모의 검증 · 실제 생성과 과금 없음"
            : config.model + " · fal Nano Banana 3"
        $("cost").textContent = config.ready
          ? "생성 시 기획 1회와 이미지 1회 · 남은 횟수 " +
            config.llm +
            " / " +
            config.images +
            " · 수정 시 기획 1회" + (layeredMode ? " · 전체 2K 소재, 편집용 분리는 선택 사항 (" + layerBudget + "회 남음)" : "")
          : "서버 API 키가 필요합니다."
        $("external").hidden = false
        $("types").textContent += " · PDF"
        $("files").accept += ",.pdf"
        $("disclaimer").textContent =
          "가격과 조건을 확인하세요. 시각 검수 시 캔버스를 Google에, 시안 비교 시 문구를 fal에 추가 전송합니다."
      }
      if (mode === "mock") {
        $("review").textContent = "시각 검수 모의 실행"
        $("compare").textContent = "시안 비교 모의 실행"
        $("disclaimer").textContent =
          "고정 응답으로 화면과 파일 저장만 확인합니다. 외부 전송 및 과금 없음."
        $("memo").value =
          "이번에 우리 카페에서 딸기라떼를 새로 출시했어. 가격은 6500원이고 생딸기를 사용해. 매장 입구에 붙일 홍보 포스터 만들어줘."
        $("consent").parentElement.lastChild.textContent =
          " 외부 전송 없이 TEST 01 고정 응답을 검증합니다."
        $("cost").textContent =
          layeredMode ? "TEST 01 전용 · 색상 도형 분리 검증 · 가격 수정 예시 8500원" :
            "TEST 01 전용 · 상품 사진 대신 CLICK 로고 사용 · 가격 수정 예시 8500원"
      }
      $("compose").inert = false
    })
    .catch(() => report("서버 모드를 확인할 수 없습니다."))
  $("attach").onclick = () => $("files").click()
  function list() {
    $("attachments").replaceChildren()
    for (const a of assets) {
      const row = el("div")
      row.className = "file"
      if (a.img) row.append(a.img)
      row.append(el("span", a.name))
      if (a.img) {
        const select = el("select")
        select.ariaLabel = "사진 역할"
        for (const [key, label] of Object.entries({
          ...(mode === "rules" ? {} : { auto: "자동 판독" }),
          food: "상품",
          logo: "로고",
          reference: "참고용",
          ...(mode === "rules"
            ? {}
            : { menu: "메뉴판", store: "매장", ...(layeredMode ? {} : { mask: "편집 마스크" }) }),
        }))
          select.add(new Option(label, key))
        select.value = a.role
        select.onchange = () => (a.role = select.value)
        row.append(select)
      }
      const remove = el("button", "삭제")
      remove.type = "button"
      remove.onclick = () => {
        if (a.img) URL.revokeObjectURL(a.img.src)
        assets = assets.filter((item) => item !== a)
        list()
      }
      row.append(remove)
      $("attachments").append(row)
    }
  }
  $("files").onchange = async (event) => {
    $("compose").inert = true
    report("")
    try {
      for (const file of event.target.files) {
        if (assets.length >= 8 || file.size > 8388608)
          throw Error("첨부는 8개까지, 사진 한 장은 8MB까지 가능해요.")
        const name = file.name
        if (mode !== "rules" && file.type === "application/pdf") {
          const data = await new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(reader.result)
            reader.onerror = reject
            reader.readAsDataURL(file)
          })
          assets.push({ name, id: "photo" + ++serial, role: "pdf", data })
        } else if (/\.(txt|csv)$/i.test(name)) {
          if (file.size > 50000)
            throw Error("문서마다 50KB 이하로 줄여 주세요.")
          const text = new TextDecoder("utf-8", { fatal: true }).decode(
            await file.arrayBuffer(),
          )
          assets.push({ name, text, id: "doc" + ++serial })
        } else {
          if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
            throw Error("지원하는 사진 또는 TXT, CSV를 선택해 주세요.")
          const img = new Image()
          img.src = URL.createObjectURL(file)
          try {
            await img.decode()
            if (img.naturalWidth * img.naturalHeight > 24000000)
              throw Error("사진은 2400만 화소까지 지원해요.")
          } catch (e) {
            URL.revokeObjectURL(img.src)
            throw e
          }
          assets.push({
            name,
            img,
            id: "photo" + ++serial,
            ratio: img.naturalWidth / img.naturalHeight,
            role: mode === "rules" ? "food" : "auto",
          })
        }
      }
    } catch (e) {
      report(
        e.constructor === Error
          ? e.message
          : "파일과 UTF-8 인코딩을 확인해 주세요.",
      )
    } finally {
      list()
      event.target.value = ""
      $("compose").inert = false
    }
  }
  function paint(canvas, result, scale) {
    const d = result.design
    const page = d.pages[index]
    canvas.width = 600 * scale
    canvas.height = 840 * scale
    canvas.ariaLabel = page.map((b) => b.text).join(" ")
    const c = canvas.getContext("2d")
    c.scale(scale, scale)
    c.imageSmoothingQuality = "high"
    c.fillStyle = d.bg
    c.fillRect(0, 0, 600, 840)
    c.fillStyle = c.strokeStyle = d.ink
    c.textBaseline = "middle"
    c.textAlign = "center"
    if (!result.layered && page.length === 2 && page[1].h === 446) {
      c.strokeRect(20, 20, 560, 800)
      c.fillRect(36, 273, 528, 2)
    }
    if (!result.layered && d.direction) {
      c.lineWidth = 2
      c.strokeRect(20, 20, 560, 800)
      const badge = page.find((b) => b.role === "badge")
      if (badge) {
        const y = badge.y + badge.h / 2
        c.fillRect(65, y, 125, 2)
        c.fillRect(410, y, 125, 2)
      }
      const price = page.find((b) => b.role === "price")
      if (price) {
        c.beginPath()
        c.roundRect(72, price.y + 4, 456, price.h - 8, price.h / 2)
        c.fill()
      }
    }
    let overflow = false, contrastSupport = false
    if (result.layered) {
      const draw = (img, state = {}) => {
        if (!img || state.visible === false) return
        const factor = Math.max(600 / img.naturalWidth, 840 / img.naturalHeight)
        const w = img.naturalWidth * factor, h = img.naturalHeight * factor
        c.save()
        c.globalAlpha = state.opacity ?? 1
        c.drawImage(img, (600-w)/2 + (state.x || 0), (840-h)/2 + (state.y || 0), w, h)
        c.restore()
      }
      if (result.visualLayers) {
        for (const layer of result.visualLayers)
          if (!(layer.id === "background" && result.useFlatBackground))
            draw(layer.bitmap, result.layerEdits?.[layer.id])
      } else draw(result.bitmap)
    }
    const outlines = new Set()
    function protect(b) {
      const luminance = (rgb) => rgb.reduce((l, v, i) => {
        v /= 255
        return l + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      }, 0)
      const rgb = (d.typography?.[b.id]?.color || d.ink).slice(1).match(/../g).map((v) => parseInt(v, 16))
      const ink = luminance(rgb)
      const pixels = c.getImageData(b.x*scale, b.y*scale, b.w*scale, b.h*scale)
      let bad = 0, total = 0
      const step = Math.max(1, Math.floor(Math.min(pixels.width, pixels.height) / 30))
      for (let y=0; y<pixels.height; y+=step)
        for (let x=0; x<pixels.width; x+=step) {
          const i=(y*pixels.width+x)*4
          const l=luminance([pixels.data[i],pixels.data[i+1],pixels.data[i+2]])
          if ((Math.max(l,ink)+0.05)/(Math.min(l,ink)+0.05) < 4.5) bad++
          total++
        }
      if (bad / total <= 0.025) return
      contrastSupport = true
      outlines.add(b.id)
    }
    if (result.layered)
      for (const b of page)
        if (b.role !== "photo") protect(b)
    for (const b of page) {
      if (b.role === "photo") {
        if (result.layered && b.id === "art") continue
        const img =
          b.id === "art"
            ? result.bitmap
            : assets.find((a) => a.id === b.id)?.img
        if (!img) {
          overflow = true
          continue
        }
        const scale = Math.min(b.w / img.naturalWidth, b.h / img.naturalHeight)
        const w = img.naturalWidth * scale,
          h = img.naturalHeight * scale
        c.drawImage(img, b.x + (b.w - w) / 2, b.y + (b.h - h) / 2, w, h)
        continue
      }
      const style = result.layered ? d.typography?.[b.id] : undefined
      c.fillStyle = !result.layered && d.direction && b.role === "price" ? d.bg : style?.color || d.ink
      c.textAlign = style?.align || "center"
      const anchor = c.textAlign === "left" ? b.x : c.textAlign === "right" ? b.x + b.w : b.x + b.w / 2
      let size = b.size,
        lines
      do {
        c.font =
          (style?.weight || (["detail", "copy"].includes(b.role) ? 600 : 900)) +
          " " +
          size +
          "px " +
          (result.layered ? ((style?.family || d.font) === "serif" ? '"Noto Serif KR", serif' : 'Pretendard, "Noto Sans KR", sans-serif') : d.font)
        lines = [""]
        const display =
          page.length === 2 && b.role === "price"
            ? b.text.replace(/\s+(?=[\d,]+원$)/, "\n")
            : b.text
        for (const ch of display) {
          if (ch === "\n" || c.measureText(lines.at(-1) + ch).width > b.w)
            lines.push("")
          if (ch !== "\n") lines[lines.length - 1] += ch
        }
        if (lines.length * size * 1.25 <= b.h) break
        size -= 1
      } while (size >= 18)
      if (size < 18) overflow = true
      if (outlines.has(b.id)) {
        c.strokeStyle = d.bg
        c.lineJoin = "round"
        c.lineWidth = Math.max(2, size * 0.08)
        lines.forEach((line,i)=>c.strokeText(line,anchor,b.y+b.h/2+(i-(lines.length-1)/2)*size*1.25))
      }
      lines.forEach((line, i) =>
        c.fillText(
          line,
          anchor,
          b.y + b.h / 2 + (i - (lines.length - 1) / 2) * size * 1.25,
        ),
      )
    }
    if (mode === "mock") {
      c.fillStyle = d.ink
      c.font = "bold 16px sans-serif"
      c.textAlign = "center"
      c.fillText("MOCK · 모의 검증", 300, 820)
    }
    return { overflow, contrastSupport }
  }
  function layerControls(result) {
    $("layerSection").hidden = !result.layered
    $("separate").hidden = !!result.visualLayers
    $("separate").disabled = layerBudget <= 0
    $("separate").textContent = "레이어 분리 · fal 1회 (" + layerBudget + "회 남음)"
    $("layerList").replaceChildren()
    $("layerInfo").textContent = result.visualLayers
      ? "배경·장식·주요 요소를 개별 조정할 수 있어요. 원본과 비교해 위치와 모양을 확인하세요."
      : "현재 시각 소재가 완성됐어요. 개별 요소 편집이 필요하면 분리하세요."
    if (!result.visualLayers) return
    result.layerEdits ||= {}
    for (const layer of result.visualLayers) {
      const state = result.layerEdits[layer.id] ||= { visible: true, x: 0, y: 0, opacity: 1 }
      const item = el("section")
      item.className = "layer-item"
      const visibility = el("label", " " + layer.name)
      const check = el("input")
      check.type = "checkbox"
      check.checked = state.visible
      check.onchange = () => { state.visible = check.checked; result.showOriginal = false; $("compareOriginal").textContent = "원본 소재 보기"; render(true) }
      visibility.prepend(check)
      item.append(visibility)
      const controls = el("div")
      if (layer.id !== "background") {
        for (const [field,label] of [["x","좌우"],["y","상하"],["opacity","투명도"]]) {
          const wrap = el("label",label)
          const range = el("input")
          range.type = "range"
          range.min = field === "opacity" ? "0" : "-120"
          range.max = field === "opacity" ? "1" : "120"
          range.step = field === "opacity" ? "0.05" : "1"
          range.value = state[field]
          range.ariaLabel = layer.name + " " + label
          range.oninput = () => { state[field] = Number(range.value); result.showOriginal = false; $("compareOriginal").textContent = "원본 소재 보기"; render(true) }
          wrap.append(range)
          controls.append(wrap)
        }
      }
      const link = el("a", "레이어 PNG")
      link.href = layer.image
      link.download = "CLICK-" + layer.id + ".png"
      item.append(controls,link)
      $("layerList").append(item)
    }
    $("resetLayers").hidden = false
    $("resetLayers").onclick = () => { result.layerEdits = {}; render() }
    $("compareOriginal").hidden = false
    $("compareOriginal").onclick = () => {
      result.showOriginal = !result.showOriginal
      $("compareOriginal").textContent = result.showOriginal ? "분리본 보기" : "원본 소재 보기"
      render(true)
    }
    $("compareOriginal").textContent = result.showOriginal ? "분리본 보기" : "원본 소재 보기"
  }
  // Relaxed experiment only: show which rules were relaxed and where results were saved.
  function showChecks(checks) {
    const box = $("checkWarnings")
    if (!checks) return box.replaceChildren()
    const warnings = checks.warnings || []
    const list = el("ul")
    for (const w of warnings) {
      const item = el("li", w.rule + (w.detail ? " (" + w.detail + ")" : "") + " · ")
      item.append(el("code", (w.words || []).join(", ")))
      list.append(item)
    }
    const folder = checks.aesthetic?.folder
    box.replaceChildren(
      el("small", "경고 " + warnings.length + "건" + (warnings.length ? "" : " · 걸린 규칙 없음")),
      ...(warnings.length ? [list] : []),
      ...(folder ? [el("small", "저장 위치 · " + folder + (checks.aesthetic.saved ? "" : " (저장 전)"))] : []),
    )
  }
  function render(keepControls = false) {
    const result = versions.at(-1).result
    const d = result.design
    const canvas = el("canvas")
    const { overflow, contrastSupport } = paint(canvas, result.showOriginal ? { ...result, visualLayers: undefined } : result, result.layered ? 4 : 2)
    $("draftLabel").textContent =
      "규칙 기반 초안 · AI 미연결" +
      (d.composition === "product-type" ? " · 상품 사진 없이 구성했어요" : "")
    if (mode !== "rules") {
      const result = versions.at(-1).result
      $("draftLabel").textContent =
        mode === "mock"
          ? "모의 검증 · AI 생성물이 아닙니다"
          : (result.origin === "edited"
              ? "AI 보정 사진"
              : "AI 생성 예시 사진") + " · 상품 확인 필요" +
            (result.visualLayers ? " · 분리된 레이어" : result.layered ? " · 전체 시각 소재" : "")
      if (mode === "mock")
        $("verification").lastChild.textContent =
          layeredMode ? " 색상 도형을 사용한 모의 결과임을 확인했습니다." :
            " 로고를 사용한 모의 결과임을 확인했습니다."
      $("checks").hidden = $("verification").hidden = $("permit").hidden = false
      $("permit").hidden = mode === "mock"
      $("verified").checked = false
      $("allowImage").checked = false
      $("assessment").textContent = ""
      $("alternative").replaceChildren()
    }
    $("art").replaceChildren(canvas)
    if (!keepControls) {
      $("resetLayers").hidden = $("compareOriginal").hidden = true
      layerControls(result)
    }
    $("paging").hidden = d.pages.length === 1
    $("page").textContent = index + 1 + " / " + d.pages.length
    $("prev").disabled = index === 0
    $("next").disabled = index === d.pages.length - 1
    $("undo").disabled = versions.length === 1
    $("download").textContent =
      result.layered ? "초안 PNG 다운로드 · 2400×3360 ↓" :
      d.pages.length > 1
        ? "현재 페이지 초안 PNG 다운로드 ↓"
        : "초안 PNG 다운로드 ↓"
    $("download").disabled = overflow || !!d.quality.errors.length
    if (mode !== "rules") {
      const blocked = $("download").disabled
      $("verified").onchange = () =>
        ($("download").disabled = blocked || !$("verified").checked)
      $("download").disabled = true
    }
    report(overflow ? "문구를 줄여 주세요." : d.quality.errors.join(" · ") ||
      (contrastSupport ? "실제 이미지 대비를 보완했습니다. 인쇄 전 배치와 가독성을 확인하세요." : ""))
  }
  function upload(a) {
    if (a.role === "pdf") return { id: a.id, role: a.role, data: a.data }
    if (
      a.role === "mask" &&
      (!/\.png$/i.test(a.name) ||
        Math.max(a.img.naturalWidth, a.img.naturalHeight) > 1600)
    )
      throw Error("mask")
    const canvas = el("canvas")
    const scale = Math.min(
      1,
      1600 / Math.max(a.img.naturalWidth, a.img.naturalHeight),
    )
    canvas.width = Math.max(1, Math.round(a.img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(a.img.naturalHeight * scale))
    canvas.getContext("2d").drawImage(a.img, 0, 0, canvas.width, canvas.height)
    return { id: a.id, role: a.role, data: canvas.toDataURL("image/png") }
  }
  $("copyError").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("detail").textContent)
      $("copyError").textContent = "복사 완료"
    } catch {
      const range = document.createRange()
      range.selectNodeContents($("detail"))
      getSelection().removeAllRanges()
      getSelection().addRange(range)
      $("copyError").textContent = "선택한 내용을 직접 복사하세요"
    }
  }
  // Loading card for every live request. Server progress text picks the step;
  // unknown text keeps the current step and steps never move backwards.
  const stepRules = [
    [3, /조립|마무리/],
    [2, /이미지를 제작|이미지 생성|분리하고/],
    [1, /검증/],
    [0, /기획|분석|검수/],
  ]
  const stepOf = (message) => stepRules.find(([, rule]) => rule.test(message))?.[0] ?? -1
  const loadingTitles = {
    generate: "포스터를 만들고 있어요",
    edit: "수정한 포스터를 만들고 있어요",
    separate: "레이어를 분리하고 있어요",
    review: "포스터를 검수하고 있어요",
    compare: "비교 시안을 만들고 있어요",
  }
  const loading = { step: 0, timer: 0, isolated: [], button: null, label: "", spinner: null, wasDisabled: false }
  function showStep(step) {
    loading.step = step
    ;[...$("loadingSteps").children].forEach((li, i) => {
      li.classList.toggle("done", i < step)
      li.classList.toggle("current", i === step)
      if (i === step) li.setAttribute("aria-current", "step")
      else li.removeAttribute("aria-current")
    })
  }
  function updateLoading(message) {
    $("loadingMessage").textContent = message
    const step = stepOf(message)
    if (step > loading.step) showStep(step)
  }
  function startLoading(action) {
    const card = $("loading")
    const anchor = {
      generate: $("compose"),
      edit: $("revise"),
      separate: $("separate"),
      review: $("review").parentElement,
      compare: $("review").parentElement,
    }[action]
    anchor.after(card)
    $("loadingTitle").textContent = (mode === "mock" ? "모의 실행 · " : "") + loadingTitles[action]
    $("loadingMessage").textContent = "서버에 요청을 보내고 있어요."
    showStep(0)
    const started = Date.now()
    const tick = () => {
      $("loadingElapsed").textContent = Math.floor((Date.now() - started) / 1000) + "초 경과"
    }
    tick()
    loading.timer = setInterval(tick, 1000)
    const button = {
      generate: $("compose").querySelector(".pill"),
      edit: $("revise").querySelector(".pill"),
      separate: $("separate"),
      review: $("review"),
      compare: $("compare"),
    }[action]
    const spinner = el("span")
    spinner.className = "spinner btn-spinner"
    spinner.setAttribute("aria-hidden", "true")
    Object.assign(loading, { button, spinner, label: button.textContent, wasDisabled: button.disabled })
    button.replaceChildren(spinner, "만드는 중…")
    button.disabled = true
    button.classList.add("is-busy")
    // Block every other control (same as the old whole-studio inert) but keep the
    // card itself readable, so aria-live announcements still reach screen readers.
    loading.isolated = []
    for (let node = card; node && node !== $("studio"); node = node.parentElement)
      for (const sibling of node.parentElement.children)
        if (sibling !== node && !sibling.inert) {
          sibling.inert = true
          loading.isolated.push(sibling)
        }
    card.hidden = false
  }
  function stopLoading() {
    clearInterval(loading.timer)
    loading.timer = 0
    $("loading").hidden = true
    for (const node of loading.isolated) node.inert = false
    loading.isolated = []
    const { button } = loading
    if (button) {
      button.classList.remove("is-busy")
      // Leave the button alone if the result already relabelled it (e.g. layer budget).
      if (button.firstChild === loading.spinner) {
        button.textContent = loading.label
        button.disabled = loading.wasDisabled
      }
    }
    loading.button = loading.spinner = null
  }
  let requestId = 0
  async function liveRequest(action, edits = []) {
    if (!$("consent").checked)
      return report("첨부 권한과 외부 전송 동의를 확인해 주세요.")
    if (loading.timer) return
    startLoading(action)
    try {
      return await processLive(action, edits)
    } finally {
      stopLoading()
    }
  }
  async function processLive(action, edits) {
    const id = ++requestId
    const start = performance.now()
    let stage = "입력 준비 실패", usage
    $("failure").hidden = true
    $("usage").textContent = ""
    try {
      const payload = { action, consent: true, rights: true }
      if (action === "generate")
        Object.assign(payload, {
          memo: base.memo,
          docs: base.docs,
          files: assets.filter((a) => a.img || a.data).map(upload),
        })
      else payload.draft = versions.at(-1).result.draft
      if (action === "edit")
        Object.assign(payload, {
          edit: edits.at(-1),
          allowImage: $("allowImage").checked,
        })
      if (action === "separate") payload.allowLayers = true
      if (action === "review")
        payload.rendered = $("art").firstChild.toDataURL()
      stage = "서버 연결 실패"
      const response = await fetch("/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      stage = "스트림 읽기 실패"
      const result = await readLive(response, updateLoading)
      const u = usage = result.usage
      layerBudget = u.remaining.layers || 0
      showChecks(result.checkMode === "relaxed" ? result : undefined)
      if (mode !== "mock")
        $("cost").textContent =
          "다음 생성은 기획 1회와 이미지 1회 · 남은 횟수 " +
          u.remaining.llm +
          " / " +
          u.remaining.images + " · 레이어 분리 " + layerBudget + "회"
      $("usage").textContent =
        (mode === "mock" ? "모의 Gemini " : "Gemini ") +
        u.llmCalls +
        "회 · fal " +
        u.imageCalls +
        "회 · 레이어 분리 " + (u.layerCalls || 0) + "회 · " +
        (u.elapsedMs / 1000).toFixed(1) +
        "초 · " +
        (u.estimatedUSD == null ? "과금은 공급자 내역 확인" : "추정 $" + u.estimatedUSD.toFixed(4))
      report("")
      if (result.question) return report(result.question)
      stage = "결과 표시 실패"
      if (result.report) {
        $("assessment").textContent = Object.values(result.report).join(" ")
        return
      }
      stage = "이미지 디코딩 및 표시 실패"
      const image = await decodeImage(result.comparison || result.image)
      if (result.comparison) {
        $("alternative").replaceChildren(
          el(
            "small",
            "비교용 단일 이미지 · 한글·가격 미검증 · 개별 레이어 없음",
          ),
          image,
        )
        return
      }
      result.bitmap = image
      if (result.visualLayers) {
        for (const layer of result.visualLayers) {
          layer.bitmap = await decodeImage(layer.image)
        }
        const last = versions.at(-1)?.result
        if (last?.image === result.image && last.layerEdits)
          result.layerEdits = structuredClone(last.layerEdits)
      }
      if (result.layered && document.fonts) {
        await Promise.all(result.design.pages.flat().filter(b => b.role !== "photo").map(b => {
          const style = result.design.typography?.[b.id]
          const family = (style?.family || result.design.font) === "serif" ? '"Noto Serif KR", serif' : 'Pretendard, "Noto Sans KR", sans-serif'
          return document.fonts.load((style?.weight || 900) + " 32px " + family, b.text).catch(() => [])
        }))
      }
      versions.push({ edits, result })
      $("start").hidden = true
      $("output").hidden = false
      $("change").value = ""
      index = 0
      render()
      scrollTo(0, 0)
    } catch (e) {
      report("")
      showChecks(e.checks)
      const u = e.usage || usage
      const reason = e instanceof Failure ? e.message :
        e.message === "mask" ? "마스크는 긴 변 1600px 이하의 흑백 PNG가 필요합니다." :
        e.name === "TimeoutError" ? "클라이언트 시간 초과" : stage
      const step = u?.layerCalls ? "레이어 분리" : u?.imageCalls ? "이미지 생성" :
        u?.llmCalls ? "Gemini 기획·검수" : "요청 확인"
      const info = [e.usage ? step + " · " + reason : reason,
        u?.http && !reason.includes("HTTP") && "공급자 HTTP " + u.http, [u?.llm,u?.imageModel,u?.layerModel].filter(Boolean).join(" / "),
        "요청 " + (u?.elapsedMs ?? Math.round(performance.now()-start)) + "ms",
        u && "호출 · Gemini " + u.llmCalls + " / fal 이미지 " + u.imageCalls + " / 레이어 분리 " + u.layerCalls,
        "재시도 전에 입력과 사용량을 확인하세요."].filter(Boolean)
      $("detail").textContent = info.join("\n")
      $("copyError").textContent = "오류 정보 복사"
      $("failure").hidden = false
      $("failure").scrollIntoView({block:"center"})
      function remaining(config) {
        if (id !== requestId || ![config?.layers,config?.llm,config?.images].every(Number.isInteger)) return
        layerBudget = config.layers
        $("separate").disabled = layerBudget <= 0
        $("separate").textContent = "레이어 분리 · fal 1회 (" + layerBudget + "회 남음)"
        $("cost").textContent = "남은 호출 · Gemini " + config.llm + " / 이미지 " + config.images + " / 레이어 분리 " + layerBudget
        $("detail").textContent = [...info,$("cost").textContent].join("\n")
      }
      if (u?.remaining) remaining(u.remaining)
      else {
        $("cost").textContent = "남은 호출 확인 필요"
        fetch("/mode").then(r => r.json()).then(remaining).catch(() => {})
      }
    }
  }
  $("separate").onclick = () => {
    if (mode === "mock" || confirm("현재 시각 소재를 fal에 보내 배경과 투명 레이어로 분리할까요? 2K 이미지 여러 장의 토큰 요금이 추가됩니다."))
      liveRequest("separate", versions.at(-1).edits)
  }
  $("review").onclick = () => {
    if (
      mode === "mock" ||
      confirm("현재 포스터와 입력 자료를 Google에 전송해 1회 검수할까요?")
    )
      liveRequest("review")
  }
  $("compare").onclick = () => {
    if (
      mode === "mock" ||
      confirm("시안용 문구와 상품 사진을 fal에 전송해 1회 생성할까요?")
    )
      liveRequest("compare")
  }
  async function request(edits) {
    if (mode !== "rules")
      return liveRequest(edits.length ? "edit" : "generate", edits)
    report("포스터를 구성하고 있어요.")
    $("studio").inert = true
    try {
      const response = await fetch("/studio-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...base, edits }),
      })
      const result = await response.json()
      if (!response.ok || result.question) {
        report(result.question || result.error)
        return
      }
      versions.push({ edits, result })
      $("start").hidden = true
      $("output").hidden = false
      $("change").value = ""
      index = 0
      render()
      scrollTo(0, 0)
    } catch {
      report("로컬 서버 연결을 확인해 주세요.")
    } finally {
      $("studio").inert = false
    }
  }
  $("compose").onsubmit = (e) => {
    e.preventDefault()
    versions = []
    base = {
      memo: $("memo").value,
      asOf: new Date().toISOString(),
      docs: assets
        .filter((a) => !a.img && !a.data)
        .map(({ id, text }) => ({ id, text })),
      photos: assets
        .filter((a) => a.img)
        .map(({ id, role, ratio }) => ({ id, role, ratio })),
    }
    request([])
  }
  $("revise").onsubmit = (e) => {
    e.preventDefault()
    request([...versions.at(-1).edits, $("change").value])
  }
  $("undo").onclick = () => {
    versions.pop()
    index = 0
    render()
  }
  $("back").onclick = () => {
    $("output").hidden = true
    $("start").hidden = false
    report("")
    $("memo").focus()
  }
  $("prev").onclick = () => {
    index--
    render()
  }
  $("next").onclick = () => {
    index++
    render()
  }
  $("download").onclick = () => {
    const a = el("a")
    a.href = $("art").firstChild.toDataURL("image/png")
    a.download =
      (mode === "mock" ? "CLICK-MOCK-" : "CLICK-") + (index + 1) + ".png"
    document.body.append(a)
    a.click()
    a.remove()
  }
}
