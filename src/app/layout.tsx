import type { Metadata } from "next";
import { Geist_Mono, Literata } from "next/font/google";
import { AuthGate } from "@/components/AuthGate";
import { Header } from "@/components/Header";
import "./globals.css";

const literata = Literata({
  variable: "--font-literata",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Budget Tracker",
  description: "Log daily expenses in KD, filter by category, and see today's total and your biggest spend.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${literata.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <Header />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
          <AuthGate>{children}</AuthGate>
        </main>
        <footer className="border-t border-line py-6 text-center text-[13px] text-mute">
          Budget Tracker · amounts in Kuwaiti dinar (KD)
        </footer>
      </body>
    </html>
  );
}
