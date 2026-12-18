import type { Metadata } from "next";
import "./globals.css";
import { AppSessionProvider } from "@/components/AppSessionProvider";

export const metadata: Metadata = {
  title: "Pharmacy Management System",
  description:
    "Single-branch Retail Pharmacy Management System (Pakistan) — Billing, Inventory, and DRAP Compliance.",
  openGraph: {
    title: "Pharmacy Management System",
    description:
      "Single-branch Retail Pharmacy Management System (Pakistan) — Billing, Inventory, and DRAP Compliance.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" dir="ltr">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <AppSessionProvider>{children}</AppSessionProvider>
      </body>
    </html>
  );
}
