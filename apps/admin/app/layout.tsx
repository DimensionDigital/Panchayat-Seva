import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Panchayat Seva",
  description: "Administrative console for the Panchayat Seva pilot.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
