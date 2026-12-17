import type { Metadata } from "next";
import { Plus_Jakarta_Sans, IBM_Plex_Mono, Noto_Nastaliq_Urdu } from "next/font/google";
import "./globals.css";
import { AppSessionProvider } from "@/components/AppSessionProvider";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

const ibmMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-mono",
  display: "swap",
});

const notoUrdu = Noto_Nastaliq_Urdu({
  subsets: ["arabic"],
  weight: ["400", "600", "700"],
  variable: "--font-urdu-nastaliq",
  display: "swap",
});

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
    <html
      lang="en"
      dir="ltr"
      className={`${jakarta.variable} ${ibmMono.variable} ${notoUrdu.variable}`}
    >
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <AppSessionProvider>{children}</AppSessionProvider>
      </body>
    </html>
  );
}
