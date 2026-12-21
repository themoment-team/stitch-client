import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "같이 하기 | Stitch",
};

export default function BattleLayout({ children }: LayoutProps<"/battle">) {
  return children;
}
