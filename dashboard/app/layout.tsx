import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Feedback Loop Dashboard',
  description: 'AI-powered feedback observability dashboard',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}