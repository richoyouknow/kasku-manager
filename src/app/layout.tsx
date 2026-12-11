import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "KasKu | Pengelola Keuangan Pribadi",
    template: "%s | KasKu",
  },
  description:
    "Catatan keuangan pribadi multi-dompet dengan zona waktu Asia/Jakarta (WIB).",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#5e48e8",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={plusJakartaSans.variable}>
      <body className="min-h-dvh bg-[#F8F9FB] text-[#111827] antialiased selection:bg-[#F3F1FF] selection:text-[#4C37D6]">
        {children}
      </body>
    </html>
  );
}
