import { font } from "./type.mjs"

export function toScene(placed, paper) {
  const base = { opacity: 1, visible: true }
  return {
    width: 600,
    height: 840,
    paper,
    pressVersion: 1,
    requiresProof: true,
    layers: [
      {
        ...base,
        id: "art",
        kind: "background",
        src: "background.png",
        cover: true,
        x: 0,
        y: 0,
        w: 1,
        h: 1,
      },
      ...placed.map((b) => {
        const [l, t, r, d] = b.box
        const f = font(b.font)
        return {
          ...base,
          id: b.id,
          kind: "text",
          x: l / 600,
          y: t / 840,
          w: (r - l) / 600,
          h: (d - t) / 840,
          size: b.size / 840,
          text: b.text,
          style: {
            family: f.names.fontFamily.en,
            weight: f.tables.os2.usWeightClass,
            align: b.align || "left",
            color: b.color,
          },
          press: {
            ...b,
            anchorX: b.x / 600,
            anchorY: b.y / 840,
            units: "600x840",
          },
        }
      }),
    ],
  }
}

export const axes = [
  "pairing",
  "titleScale",
  "spacing",
  "orientation",
  "productRelation",
  "contrast",
  "density",
  "coherence",
  "hierarchy",
]
export function principles(records) {
  return records
    .filter(
      (r) =>
        r.origin === "external" &&
        r.approved === true &&
        r.reviewer?.trim() &&
        r.id &&
        axes.every(
          (k) => typeof r.analysis?.[k] === "string" && r.analysis[k].trim(),
        ),
    )
    .map((r) => ({
      id: r.id,
      principles: Object.fromEntries(axes.map((k) => [k, r.analysis[k]])),
    }))
}
