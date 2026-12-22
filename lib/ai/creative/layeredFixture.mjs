// Synthetic geometry for offline browser tests only. No AI-generated product.
import sharp from "sharp"
import { offline, googleAnswer } from "./fixture.mjs"
export async function createLayeredFixture() {
  const width = 300, height = 400
  const uri = b => "data:image/png;base64," + b.toString("base64")
  const base = await sharp({create:{width,height,channels:4,background:"#fff7ee"}}).png().toBuffer()
  const rectangle = async (left, top, w, h, background) => {
    const input = await sharp({create:{width:w,height:h,channels:4,background}}).png().toBuffer()
    return sharp({create:{width,height,channels:4,background:"#00000000"}})
      .composite([{input,left,top}]).png().toBuffer()
  }
  const props = await rectangle(35,152,55,53,"#eda2a9")
  const hero = await rectangle(109,110,84,167,"#c24760")
  const image = await sharp(base).composite([{input:props},{input:hero}]).png().toBuffer()
  const layers = [base,props,hero].map(b=>({url:uri(b)}))
  return async (url,opt) => {
    if (url.endsWith("/layer-decomposition"))
      return Response.json({layers,usage:{cost:0}})
    if (url.startsWith("https://fal.run/"))
      return Response.json({images:[{url:uri(image)}],usage:{cost:0}})
    const r=await offline(url,opt)
    if (!r.ok) return r
    const body=await r.json()
    const plan=JSON.parse(body.steps[0].content[0].text)
    if (plan.layers && !plan.typography)
      plan.typography=plan.layers.filter(b=>b.role!=="photo").map(b=>({
        id:b.id, align:"center", family:b.role==="title"?"serif":"sans-serif",
        weight:b.role==="copy"?600:800,color:plan.ink
      }))
    return googleAnswer(plan)
  }
}
