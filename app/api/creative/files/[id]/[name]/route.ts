// AI 포스터 이미지  GET /api/creative/files/작업번호/poster.png 또는 preview.webp
// edited.png 와 edited.webp 는 저장한 편집본이고, 화면에서 본 편집본 번호(?v=)가 맞을 때만 줍니다.
// 편집용 조각(part-price.png 등)과 새로 만든 글자(edit-작업번호.png)도 여기서 줍니다.
// 화면 속 그림은 브라우저가 보관하지만, 다시 쓸 때마다 여기서 로그인과 주인을 확인합니다(바뀌지 않았으면 304).
// 주인인지 확인한 뒤 서버가 내용을 전달합니다. ?download=1 이면 파일로 저장합니다.
import { creativeService, toFileResponse } from "@/lib/ai/creative/service"

export const maxDuration = 60

export async function GET(request: Request, { params }: { params: Promise<{ id: string; name: string }> }) {
  const { id, name } = await params
  return toFileResponse(
    await creativeService.file(request, id, name),
    (name === "poster.png" || name === "edited.png") && new URL(request.url).searchParams.has("download"),
  )
}
