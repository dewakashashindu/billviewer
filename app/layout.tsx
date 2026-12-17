import type { Metadata } from "next";
import type { ReactNode } from "react";
import {FeedbackPopupHost} from "@/components/FeedbackPopup";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Mila Mirissa — EChef RMS",
  description: "Mila Mirissa restaurant management system",
  icons: {
    icon: [
      { url: "/favicon-mila.png?v=2", type: "image/png", sizes: "64x64" },
      { url: "/favicon.ico?v=2" },
    ],
    shortcut: "/favicon-mila.png?v=2",
    apple: "/favicon-mila.png?v=2",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col"><FeedbackPopupHost />{children}</body>
    </html>
  );
}
