import type { campaign } from "./campaign.mjs"
export declare function liveCampaign(options: Parameters<typeof campaign>[0] & { savedPlan?: unknown }): Promise<void>
