import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from '../components/language-provider';

export const metadata: Metadata = {
  title: "Research Radar · UKRI + 欧盟 + ARIA",
  description: "检索英国 UKRI、欧盟 CORDIS 和 ARIA 的公开资助项目，查看项目资料与可用的年度趋势。",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased"><LanguageProvider>{children}</LanguageProvider></body>
    </html>
  );
}
