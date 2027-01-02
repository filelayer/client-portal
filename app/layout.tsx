import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TopBar } from "./top-bar";
import "./globals.css";

export const metadata: Metadata = {
  title: "Client portal",
  description: "Private documents for each client organization, share links you can revoke, and a record of access.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-black/10 px-6 py-3 dark:border-white/15">
          <Link href="/" className="font-semibold">Client portal</Link>
          <TopBar />
        </header>
        <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-8">
          {/* The pages read the session, so they render on request, inside Suspense. */}
          <Suspense fallback={<p className="text-sm opacity-70">Loading…</p>}>{children}</Suspense>
        </main>
      </body>
    </html>
  );
}
