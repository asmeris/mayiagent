import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MayIAgent — the AI collection director",
  description: "Turn product performance data into a directed 3D launch show and shareable action plan.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
