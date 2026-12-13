import type { BidResult } from "./types";

export interface BidStats {
  n: number;
  from: string;
  to: string;
  meanRate: number;
  medianRate: number;
  minRate: number;
  maxRate: number;
  meanBidders: number | null;
  buckets: { label: string; count: number }[];
  sources: string[];
}

/** 예정가격 대비 낙찰금액 비율 통계. 계산 가능한 행이 없으면 null(수치를 만들지 않음). */
export function bidStats(rows: BidResult[]): BidStats | null {
  const ok = rows.filter((r) => r.estPrice && r.winAmount && r.estPrice > 0);
  if (!ok.length) return null;
  const rates = ok.map((r) => r.winAmount! / r.estPrice!).sort((a, b) => a - b);
  const mid = Math.floor(rates.length / 2);
  const median = rates.length % 2 ? rates[mid] : (rates[mid - 1] + rates[mid]) / 2;
  const bidders = ok.map((r) => r.bidders).filter((x): x is number => x !== null);
  const dates = ok.map((r) => r.openDate).filter(Boolean).sort();
  const bucketMap = new Map<string, number>();
  for (const r of rates) {
    const lo = Math.floor(r * 200) / 2; // 0.5%p 단위
    const label = `${lo.toFixed(1)}~${(lo + 0.5).toFixed(1)}%`;
    bucketMap.set(label, (bucketMap.get(label) ?? 0) + 1);
  }
  return {
    n: ok.length,
    from: dates[0] ?? "",
    to: dates[dates.length - 1] ?? "",
    meanRate: rates.reduce((a, b) => a + b, 0) / rates.length,
    medianRate: median,
    minRate: rates[0],
    maxRate: rates[rates.length - 1],
    meanBidders: bidders.length ? bidders.reduce((a, b) => a + b, 0) / bidders.length : null,
    buckets: [...bucketMap.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([label, count]) => ({ label, count })),
    sources: [...new Set(ok.map((r) => r.source))],
  };
}
