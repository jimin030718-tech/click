type HexColor = `#${string}`
type DesignPalette = {
  readonly background: HexColor
  readonly main: HexColor
  readonly accent: HexColor
}

function palette(background: HexColor, main: HexColor, accent: HexColor): DesignPalette {
  return { background, main, accent }
}

// 김한솔 톤앤매너 PPT. 후보 색상이며 박경민의 무드 프롬프트 원문과 별도로 관리한다.
export const designMoods = {
  modern: {
    label: "깔끔하고 정갈한",
    palettes: [
      palette("#65615B", "#E7E0D4", "#A89878"),
      palette("#F7F5F0", "#202320", "#B7ADA0"),
      palette("#F2EFE6", "#77866B", "#262722"),
    ],
  },
  maximal: {
    label: "화려하고 강렬한",
    palettes: [
      palette("#F26722", "#FFF4D8", "#D9F24B"),
      palette("#8E1713", "#F2C6B3", "#FFFFFF"),
      palette("#F05A24", "#D9F24B", "#3D7BE0"),
    ],
  },
  natural: {
    label: "따뜻하고 정겨운",
    palettes: [
      palette("#E7D6C2", "#7A5338", "#F5EBDD"),
      palette("#65432F", "#F3E5CF", "#C58D55"),
      palette("#F5EBDD", "#543C35", "#A96F54"),
    ],
  },
  retro: {
    label: "레트로·빈티지스러운",
    palettes: [
      palette("#E8D3A5", "#A72E26", "#638F7C"),
      palette("#9F2922", "#F0D8AA", "#34251F"),
      palette("#658B98", "#EAD9AF", "#B43B32"),
    ],
  },
  dark: {
    label: "프리미엄 느낌의 고급스러움",
    palettes: [
      palette("#0A0A0A", "#F3EBDD", "#C9A46A"),
      palette("#08090B", "#F5F3ED", "#777B80"),
      palette("#17100E", "#F2E5D7", "#742E42"),
    ],
  },
  fresh: {
    label: "상큼하고 톡톡 튀는",
    palettes: [
      palette("#41C7D7", "#E8F56A", "#FF7461"),
      palette("#D8F3E5", "#A8D531", "#1968D2"),
      palette("#FFD6BD", "#FF6650", "#258DD9"),
    ],
  },
} as const

export type DesignMoodId = keyof typeof designMoods

export function isDesignMoodId(value: unknown): value is DesignMoodId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(designMoods, value)
}

export function isDesignPaletteIndex(moodId: DesignMoodId, value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) &&
    value >= 0 && value < designMoods[moodId].palettes.length
}
