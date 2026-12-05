"use client";

import { useEffect, useState } from "react";
import type { SizeChartFile } from "./fit";

let cache: Promise<SizeChartFile> | null = null;

/** Loads the cited size charts once (a static file from this site, no third-party call). */
export function useSizeChart(): SizeChartFile | null {
  const [chart, setChart] = useState<SizeChartFile | null>(null);
  useEffect(() => {
    cache ??= fetch("/data/size_charts.json").then((r) => {
      if (!r.ok) throw new Error(`size charts: ${r.status}`);
      return r.json() as Promise<SizeChartFile>;
    });
    let live = true;
    cache.then((c) => live && setChart(c)).catch(() => { cache = null; });
    return () => { live = false; };
  }, []);
  return chart;
}
