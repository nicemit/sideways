import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sideways — say it sideways",
  description:
    "For when a plain sentence isn't enough. Say it sharper, funnier, or from a different angle — get unexpected comparisons worth repeating.",
  applicationName: "Sideways",
  icons: {
    icon: [{ url: "/branding/sideways/icon.svg", type: "image/svg+xml" }],
    shortcut: "/branding/sideways/icon.svg",
  },
  openGraph: {
    title: "Sideways — say it sideways",
    description:
      "A fun little experiment in making ordinary things sound extraordinary. Or ridiculous.",
    type: "website",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#f4efe3",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
