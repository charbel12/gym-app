import type { Metadata } from "next";
import { DM_Sans, Syne } from "next/font/google";
import "@/lib/fontawesome";
import { NavProgress } from "@/components/nav-progress";
import "./globals.css";

const dmSans = DM_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
});

const syne = Syne({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["600", "700"],
});

export const metadata: Metadata = {
  title: "Spring Club — Admin",
  description:
    "Spring Club gym admin — memberships, inventory, and revenue.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${syne.variable} h-full antialiased`}
    >
      <body className="min-h-full font-sans">
        <NavProgress />
        {children}
      </body>
    </html>
  );
}
