import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Toronto Drive — Downtown Simulator',
  description:
    'Drive downtown Toronto, merge onto the Gardiner Expressway, ride TTC streetcars and GO trains, and navigate Lake Ontario waterfront streets.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full overflow-hidden bg-[#0b0e13] font-serif text-zinc-100">
        {children}
      </body>
    </html>
  );
}
