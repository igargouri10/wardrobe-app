import type { Metadata } from "next";
import { Suspense } from "react";
import TryOnView from "@/components/tryon/TryOnView";

export const metadata: Metadata = { title: "Try on" };

// useSearchParams needs a Suspense boundary for the static build.
export default function TryOnPage() {
  return (
    <Suspense>
      <TryOnView />
    </Suspense>
  );
}
