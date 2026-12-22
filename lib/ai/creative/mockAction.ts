"use server"

import { create } from "./engine"

export async function mockPlan(
  input: Parameters<typeof create>[0],
  date: string,
) {
  try {
    const photoOnly =
      !input.memo.trim() &&
      !input.docs.length &&
      input.photos.some((p) => p.role === "food")
    const { design, question } = create(
      !input.memo.trim() && input.docs.length
        ? { ...input, memo: "메뉴판" }
        : input,
      date,
    )
    if (photoOnly) {
      const logo = input.photos.find((p) => p.role === "logo")
      const pages = input.photos
        .filter((p) => p.role === "food")
        .map((photo) => {
          const box = {
            id: photo.id,
            role: "photo",
            text: "",
            size: 0,
            x: 0,
            y: 0,
            w: 600,
            h: 840,
          }
          return logo
            ? [box, { ...box, id: logo.id, x: 436, y: 36, w: 128, h: 54 }]
            : [box]
        })
      return {
        design: { pages, bg: design.bg, ink: design.ink, font: design.font },
      }
    }
    if (question) return { error: String(question) }
    const { pages, bg, ink, font } = design
    return { design: { pages, bg, ink, font } }
  } catch {
    return { error: "입력 내용과 수정 대상을 확인해 주세요." }
  }
}
