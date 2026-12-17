import { notFound } from "next/navigation"
import { allTemplateIds, getTemplateEntry } from "@/components/create/templateCatalog"
import CreateScreen from "@/components/create/CreateScreen"

// 예전 템플릿 20개 + 최종 템플릿 16개를 미리 주소로 만들어 둡니다.
export function generateStaticParams() {
  return allTemplateIds.map((templateId) => ({ templateId }))
}

export default async function CreateRoute({
  params,
}: {
  params: Promise<{ templateId: string }>
}) {
  const { templateId } = await params
  if (!getTemplateEntry(templateId)) notFound()
  return <CreateScreen templateId={templateId} />
}
