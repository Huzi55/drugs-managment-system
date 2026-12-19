import type { Metadata } from "next";
import "./globals.css";
import { AppSessionProvider } from "@/components/AppSessionProvider";

export const metadata: Metadata = {
  title: "Sherwani Drugs House",
  description:
    "Sherwani Drugs House — Counter Billing, Medicine Stock, Expiry Tracking, and DRAP Register.",
  openGraph: {
    title: "Sherwani Drugs House",
    description:
      "Sherwani Drugs House — Counter Billing, Medicine Stock, Expiry Tracking, and DRAP Register.",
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
