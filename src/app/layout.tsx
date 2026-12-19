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

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("sdh_theme");if(t==="dark"){document.documentElement.classList.add("dark");document.documentElement.dataset.theme="dark";}else{document.documentElement.classList.remove("dark");document.documentElement.dataset.theme="light";}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] antialiased">
        <AppSessionProvider>{children}</AppSessionProvider>
      </body>
    </html>
  );
}
