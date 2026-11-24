import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MediShield AI — Care-first security",
  description:
    "Care-aware healthcare cybersecurity prototype with explainable risk scoring, digital twin simulation, and grounded AI assistance.",
  other: {
    "codex-preview": "development",
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
