import { schema, validShape } from "./livePlan.ts"

const string = { type: "string" }
const styleProperties = {
  id: string,
  align: { type:"string", enum:["left","center","right"] },
  family: { type:"string", enum:["sans-serif","serif"] },
  weight: { type:"integer" },
  color: string,
}
export const layeredSchema = {
  ...schema,
  properties: {
    ...schema.properties,
    typography: { type:"array", items:{
      type:"object", additionalProperties:false,
      properties:styleProperties, required:Object.keys(styleProperties),
    } },
  },
  required: [...schema.required,"typography"],
}

export const typeInstruction = `
Use a common left or right edge when visual balance allows. Avoid repeating the title or paraphrasing the same benefit across badge and copy. Typography must list exactly one style per non-photo layer, by matching id. No styles for images. Use family serif or sans-serif, align left/center/right, weight 400/600/800/900, color #RRGGBB with contrast >=4.5 against bg. Use one or two complementary families, confident title hierarchy, spacious supporting copy and a distinct price treatment. Choose meaningful editorial alignment rather than centering everything automatically. The native CLICK editor will draw this text. Avoid overly decorative styles for small Korean copy. Align to the layout and preserve styles for text-only or image-only edits. If a question is required return an empty typography list.`

function luminance(hex) {
  return [0.2126,0.7152,0.0722].reduce((sum,k,i) => {
    const v = parseInt(hex.slice(i*2+1,i*2+3),16)/255
    return sum + k*(v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4)
  },0)
}
export function unwrapLayered(response, previous) {
  if (!validShape(response,layeredSchema)) throw Error("typography")
  const { typography, ...plan } = response
  if (plan.question) {
    if (typography.length) throw Error("typography")
    return { plan, typography: {} }
  }
  const ids = plan.layers.filter(b => b.role !== "photo").map(b => b.id)
  if (typography.length !== ids.length || new Set(typography.map(s=>s.id)).size !== ids.length)
    throw Error("typography")
  const map = Object.create(null)
  for (const { id, align, family, weight, color } of typography) {
    if (!ids.includes(id) || ![400,600,800,900].includes(weight) ||
        !/^#[a-f0-9]{6}$/i.test(color) || !/^#[a-f0-9]{6}$/i.test(plan.bg))
      throw Error("typography")
    const a=luminance(color), b=luminance(plan.bg)
    if ((Math.max(a,b)+0.05)/(Math.min(a,b)+0.05) < 4.5)
      throw Error("typography")
    const next = {align,family,weight,color}
    if (previous && ["text","image"].includes(plan.change) &&
      JSON.stringify(previous[id]) !== JSON.stringify(next))
      throw Error("typography")
    map[id] = next
  }
  return { plan, typography:map }
}
