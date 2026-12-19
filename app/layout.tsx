import './globals.css';
import type { Metadata } from 'next';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

export const metadata: Metadata = {
  title: 'WekalaOS',
  description: 'Marketplace for unique items',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Fetch sellers for navigation
  const { data: sellers } = await supabase
    .from('sellers')
    .select('name, slug')
    .order('name');

  return (
    <html lang="en">
      <body className="min-h-screen bg-white">
        <header className="border-b border-gray-200 bg-white">
          <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8" aria-label="Main navigation">
            <div className="flex items-center justify-between h-16">
              <div className="flex items-center">
                <span className="text-xl font-bold text-gray-900">WekalaOS</span>
              </div>
              <div className="flex items-center space-x-8">
                {sellers?.map((seller) => (
                  <Link
                    key={seller.slug}
                    href={`/seller/${seller.slug}`}
                    className="text-sm font-medium text-gray-700 hover:text-gray-900 transition-colors"
                  >
                    {seller.name}
                  </Link>
                ))}
              </div>
            </div>
          </nav>
        </header>
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {children}
        </main>
      </body>
    </html>
  );
}