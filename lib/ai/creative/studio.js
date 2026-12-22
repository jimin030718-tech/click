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
  let mode = "pending"
  $("compose").inert = true
  fetch("/mode")
    .then((r) => r.json())
    .then((config) => {
      mode = config.mode
      if (mode !== "rules") {
        $("mode").textContent =
          mode === "mock"
            ? "모의 검증 · 실제 생성과 과금 없음"
            : "Gemini Helium · fal Nano Banana 3"
        $("cost").textContent = config.ready
          ? "생성 시 기획 1회와 이미지 1회 · 남은 횟수 " +
            config.llm +
            " / " +
            config.images +
            " · 수정 시 기획 1회"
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
            : { menu: "메뉴판", store: "매장", mask: "편집 마스크" }),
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
  function render() {
    const { design: d } = versions.at(-1).result
    const page = d.pages[index]
    const canvas = el("canvas")
    canvas.width = 1200
    canvas.height = 1680
    canvas.ariaLabel = page.map((b) => b.text).join(" ")
    const c = canvas.getContext("2d")
    c.scale(2, 2)
    c.fillStyle = d.bg
    c.fillRect(0, 0, 600, 840)
    c.fillStyle = c.strokeStyle = d.ink
    c.textBaseline = "middle"
    c.textAlign = "center"
    if (page.length === 2 && page[1].h === 446) {
      c.strokeRect(20, 20, 560, 800)
      c.fillRect(36, 273, 528, 2)
    }
    if (d.direction) {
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
    let overflow = false
    for (const b of page) {
      if (b.role === "photo") {
        const img =
          b.id === "art"
            ? versions.at(-1).result.bitmap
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
      c.fillStyle = d.direction && b.role === "price" ? d.bg : d.ink
      let size = b.size,
        lines
      do {
        c.font =
          (["detail", "copy"].includes(b.role) ? 600 : 900) +
          " " +
          size +
          "px " +
          d.font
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
      lines.forEach((line, i) =>
        c.fillText(
          line,
          b.x + b.w / 2,
          b.y + b.h / 2 + (i - (lines.length - 1) / 2) * size * 1.25,
        ),
      )
    }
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
              : "AI 생성 예시 사진") + " · 상품 확인 필요"
      if (mode === "mock")
        $("verification").lastChild.textContent =
          " 로고를 사용한 모의 결과임을 확인했습니다."
      $("checks").hidden = $("verification").hidden = $("permit").hidden = false
      $("permit").hidden = mode === "mock"
      $("verified").checked = false
      $("allowImage").checked = false
      $("assessment").textContent = ""
      $("alternative").replaceChildren()
      if (mode === "mock") {
        c.fillStyle = d.ink
        c.font = "bold 16px sans-serif"
        c.fillText("MOCK · 모의 검증", 300, 820)
      }
    }
    $("art").replaceChildren(canvas)
    $("paging").hidden = d.pages.length === 1
    $("page").textContent = index + 1 + " / " + d.pages.length
    $("prev").disabled = index === 0
    $("next").disabled = index === d.pages.length - 1
    $("undo").disabled = versions.length === 1
    $("download").textContent =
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
    report(overflow ? "문구를 줄여 주세요." : d.quality.errors.join(" · "))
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
  async function liveRequest(action, edits = []) {
    if (!$("consent").checked)
      return report("첨부 권한과 외부 전송 동의를 확인해 주세요.")
    $("studio").inert = true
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
      if (action === "review")
        payload.rendered = $("art").firstChild.toDataURL()
      const response = await fetch("/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      if (!response.ok) throw Error()
      let rest = "",
        result
      for await (const chunk of response.body.pipeThrough(
        new TextDecoderStream(),
      )) {
        rest += chunk
        const rows = rest.split("\n")
        rest = rows.pop()
        for (const line of rows) {
          const event = JSON.parse(line)
          if (event.error) return report(event.error)
          if (event.message)
            report(mode === "mock" ? "모의 응답 처리 중" : event.message)
          if (event.result) result = event.result
        }
      }
      if (result.question) return report(result.question)
      const u = result.usage
      if (mode !== "mock")
        $("cost").textContent =
          "다음 생성은 기획 1회와 이미지 1회 · 남은 횟수 " +
          u.remaining.llm +
          " / " +
          u.remaining.images
      $("usage").textContent =
        (mode === "mock" ? "모의 Gemini " : "Gemini ") +
        u.llmCalls +
        "회 · fal " +
        u.imageCalls +
        "회 · " +
        (u.elapsedMs / 1000).toFixed(1) +
        "초 · 추정 $" +
        u.estimatedUSD.toFixed(4)
      report("")
      if (result.report) {
        $("assessment").textContent = Object.values(result.report).join(" ")
        return
      }
      const image = new Image()
      image.src = result.comparison || result.image
      await image.decode()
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
      versions.push({ edits, result })
      $("start").hidden = true
      $("output").hidden = false
      $("change").value = ""
      index = 0
      render()
      scrollTo(0, 0)
    } catch (e) {
      report(
        e.message === "mask"
          ? "마스크는 긴 변 1600px 이하의 흑백 PNG가 필요합니다."
          : "서버 연결 또는 이미지 표시 실패 · 사용량 확인 후 다시 시도하세요.",
      )
    } finally {
      $("studio").inert = false
    }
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
