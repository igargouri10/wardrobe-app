import type { Metadata } from "next";
import TodayView from "@/components/outfits/TodayView";

export const metadata: Metadata = { title: "Today's outfit" };

export default function TodayPage() {
  return <TodayView />;
}
