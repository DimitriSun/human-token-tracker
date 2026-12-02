import type {
  CustomPricingModel,
  DashboardSnapshot,
  PricingModelId,
  TokenTotals,
} from "../types/telemetry";

export interface PricingModel {
  id: PricingModelId;
  label: string;
  tier: string;
  inputPer1M: number;
  cachedPer1M: number;
  outputPer1M: number;
  visionPer1M: number;
  isCustom?: boolean;
}

export const PRICING_MODELS: PricingModel[] = [
  {
    id: "fable-5.2",
    label: "Fable 5.2",
    tier: "旗舰高价",
    inputPer1M: 15.0,
    cachedPer1M: 1.5,
    outputPer1M: 75.0,
    visionPer1M: 15.0,
  },
  {
    id: "astra-6.1",
    label: "Astra 6.1",
    tier: "高阶主力",
    inputPer1M: 5.0,
    cachedPer1M: 0.5,
    outputPer1M: 25.0,
    visionPer1M: 5.0,
  },
  {
    id: "neon",
    label: "Neon",
    tier: "主力均衡",
    inputPer1M: 2.5,
    cachedPer1M: 0.25,
    outputPer1M: 12.0,
    visionPer1M: 2.5,
  },
  {
    id: "sol-6.2",
    label: "Sol 6.2",
    tier: "轻量实惠",
    inputPer1M: 0.8,
    cachedPer1M: 0.08,
    outputPer1M: 3.2,
    visionPer1M: 0.8,
  },
  {
    id: "deepseek-4.1f",
    label: "DeepSeek 4.1f",
    tier: "极速便宜",
    inputPer1M: 0.14,
    cachedPer1M: 0.02,
    outputPer1M: 0.28,
    visionPer1M: 0.14,
  },
];

export function getAllPricingModels(customs?: CustomPricingModel[]): PricingModel[] {
  const mapped: PricingModel[] = (customs ?? []).map((c) => ({
    id: c.id,
    label: c.label,
    tier: "自定义",
    inputPer1M: c.input_per_1m,
    cachedPer1M: c.cached_per_1m,
    outputPer1M: c.output_per_1m,
    visionPer1M: c.vision_per_1m,
    isCustom: true,
  }));
  return [...PRICING_MODELS, ...mapped];
}

export function getPricingModel(
  id: string,
  customs?: CustomPricingModel[]
): PricingModel {
  const all = getAllPricingModels(customs);
  return all.find((m) => m.id === id) ?? PRICING_MODELS[2];
}

export function estimateCostUsd(
  totals: TokenTotals,
  modelId: PricingModelId,
  customs?: CustomPricingModel[]
): number {
  const p = getPricingModel(modelId, customs);
  return (
    (totals.input_tokens * p.inputPer1M +
      totals.cached_tokens * p.cachedPer1M +
      (totals.output_tokens + totals.thinking_tokens) * p.outputPer1M +
      totals.vision_tokens * p.visionPer1M) /
    1_000_000
  );
}

export function formatCompact(n: number): string {
  if (!Number.isFinite(n)) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 100_000) return `${(n / 1_000).toFixed(0)}k`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return Math.round(n).toLocaleString("en-US");
}

export function formatExact(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function formatCost(usd: number): string {
  if (usd < 0.01 && usd > 0) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(2)}`;
}

export function formatUptime(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatCountdown(secs: number): string {
  if (secs <= 0) return "Ready";
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${Math.max(1, m)}m`;
}

export function getCarbonDiagnosis(snap: DashboardSnapshot): string {
  if (snap.quota_5h.exceeded) {
    return "HTTP 429：5 小时碳基算力已触顶，建议立刻摸鱼 15 分钟冷却大脑。";
  }
  if (snap.quota_week.exceeded) {
    return "WEEK_LIMIT_REACHED：本周认知额度耗尽，请切换至低功耗发呆模式。";
  }
  if (snap.context_pct >= 85) {
    return "Context Window 接近溢出，注意力开始衰减，建议喝杯咖啡压缩上下文。";
  }
  if (snap.cache_hit_rate >= 55 && snap.today.cached_tokens > 2000) {
    return `缓存命中率高达 ${snap.cache_hit_rate.toFixed(0)}% —— 极高概率在反复刷同一个页面或群聊。`;
  }
  if (snap.today.output_tokens > snap.today.input_tokens * 0.25 && snap.today.output_tokens > 800) {
    return "高输出碳基模型！今日键盘吞吐量远超常规摸鱼基线。";
  }
  if (snap.today.vision_tokens > 3000) {
    return "检测到大量多模态视觉输入，今日正在高频消耗图片/视频算力。";
  }
  if (snap.today.input_tokens + snap.today.output_tokens < 500) {
    return "冷启动预热中 · 滚动任意网页或敲击键盘，实时观测碳基 Token 跳动。";
  }
  return "碳基推理链路稳定 · KV Cache 健康，保持当前心流吞吐量。";
}
