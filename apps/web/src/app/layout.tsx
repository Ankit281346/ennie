import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Twiggy Genie — Autonomous MCP Food Commerce",
  description:
    "AI-powered, MCP-native autonomous food ordering platform with backend-enforced dietary, allergen, and confirmation guardrails.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-background text-zinc-100 antialiased selection:bg-accent/30">
        {children}
      </body>
    </html>
  );
}
