import { notFound } from "next/navigation"
import { FinalTemplatePreview } from "@/components/editor/final/FinalTemplatePreview"

// 최종 템플릿 확인용 페이지 (개발용).
// npm run dev 에서만 열리고, 배포(npm run build → start)에서는 404가 됩니다.
export default function FinalTemplatePreviewRoute() {
  if (process.env.NODE_ENV === "production") notFound()
  return <FinalTemplatePreview />
}
