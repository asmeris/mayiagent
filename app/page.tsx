import type { Metadata } from "next";
import { RunwayShow } from "@/components/runway-show";

export const metadata: Metadata = {
  title: "MayIAgent — the AI collection director",
  description: "Turn product performance data into a directed 3D launch show, campaign angles, and concrete marketing actions.",
};

export default function Home() {
  return <RunwayShow />;
}
