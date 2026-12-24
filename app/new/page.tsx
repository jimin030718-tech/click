import { NewDesignPage } from "@/components/screens/NewDesignPage"
import AiPosterCard from "@/lib/ai/creative/AiPosterCard"
import { enabledEnvironment } from "@/lib/ai/creative/service/settings"

export default async function NewDesignRoute() {
  // 스위치가 꺼져 있으면 로그인도 확인하지 않고 기존 화면을 그대로 보여 줍니다.
  if (!enabledEnvironment(process.env)) return <NewDesignPage />
  const { creativeService } = await import("@/lib/ai/creative/service")
  return <NewDesignPage>{(await creativeService.canUse()) && <AiPosterCard />}</NewDesignPage>
}
