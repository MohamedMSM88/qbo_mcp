import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "QuickBooks Chat",
  description: "Chat frontend for the QuickBooks MCP backend.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
