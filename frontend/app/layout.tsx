import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nutritional Insights · Diets Dashboard",
  description: "Cloud dashboard for the Diets dataset, powered by Azure Functions and Azure Blob Storage.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
