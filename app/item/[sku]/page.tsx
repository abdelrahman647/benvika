import { supabase } from '@/lib/supabase';
import Image from 'next/image';
import Link from 'next/link';
import { sizeChart, SizeChartEntry } from '@/lib/sizeChart';
import { notFound } from 'next/navigation';

export const revalidate = 10;

interface PageProps {
  params: Promise<{ sku: string }>;
}

export default async function ItemPage({ params }: PageProps) {
  const { sku } = await params;

  const { data: item, error } = await supabase
    .from('items')
    .select(`
      sku,
      name,
      color,
      size,
      price,
      image_url,
      status,
      seller_id,
      sellers!inner (
        id,
        name,
        slug
      )
    `)
    .eq('sku', sku)
    .single();

  if (error || !item) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">This item is no longer available</h1>
        <p className="text-gray-500 mb-6">The item you're looking for doesn't exist or has been sold.</p>
        <Link
          href="/"
          className="inline-block px-6 py-3 bg-gray-900 text-white rounded-lg hover:bg-gray-700 transition-colors"
        >
          Browse all items
        </Link>
      </div>
    );
  }

  // Handle sellers relation (can be array)
  const seller = Array.isArray(item.sellers) ? item.sellers[0] : item.sellers;
  const isSold = item.status === 'sold';

  // Find size chart entry for this item's size
  const itemSizeChart = item.size ? sizeChart.find(s => s.size.toLowerCase() === item.size.toLowerCase()) : null;

  return (
    <div className="max-w-4xl mx-auto">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">
        {/* Image Section */}
        <div className="relative aspect-square bg-gray-100 rounded-lg overflow-hidden">
          {item.image_url ? (
            <Image
              src={item.image_url}
              alt={item.name || 'Item'}
              fill
              className="object-cover"
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
            />
          ) : (
            <div className="flex items-center justify-center h-full w-full text-gray-400">
              <svg
                className="w-24 h-24"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
            </div>
          )}
          
          {isSold && (
            <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
              <span className="text-white text-2xl font-bold px-6 py-3 bg-red-600 rounded-lg">
                SOLD
              </span>
            </div>
          )}
        </div>

        {/* Details Section */}
        <div className="space-y-6">
          <h1 className="text-3xl font-bold text-gray-900">{item.name || 'Untitled Item'}</h1>

          <div className="flex items-center gap-4 text-gray-600">
            {item.color && (
              <span className="px-3 py-1 bg-gray-100 rounded-full text-sm font-medium">
                {item.color}
              </span>
            )}
            {item.size && (
              <span className="px-3 py-1 bg-gray-100 rounded-full text-sm font-medium">
                Size {item.size}
              </span>
            )}
          </div>

          <div className="text-3xl font-bold text-gray-900">
            {item.price != null ? `${item.price.toFixed(2)} EGP` : 'Price not set'}
          </div>

          {seller && (
            <div className="pt-4 border-t border-gray-200">
              <p className="text-gray-500 text-sm">Sold by</p>
              <Link
                href={`/seller/${seller.slug}`}
                className="text-lg font-semibold text-gray-900 hover:text-gray-700 transition-colors inline-block mt-1"
              >
                {seller.name}
              </Link>
            </div>
          )}

          {isSold && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
              <p className="font-medium">This item has been sold.</p>
            </div>
          )}

          {/* Size Chart */}
          {item.size && (
            <section className="pt-6 border-t border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Size Chart</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-gray-200">
                      <th className="pb-2 font-medium text-gray-500">Size</th>
                      <th className="pb-2 font-medium text-gray-500">Chest Width (cm)</th>
                      <th className="pb-2 font-medium text-gray-500">Length (cm)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sizeChart.map((entry) => (
                      <tr
                        key={entry.size}
                        className={`border-b border-gray-100 ${
                          entry.size === item.size ? 'bg-blue-50 font-medium' : ''
                        }`}
                      >
                        <td className="py-2">{entry.size}</td>
                        <td className="py-2">{entry.chestWidthCm}</td>
                        <td className="py-2">{entry.lengthCm}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {itemSizeChart && (
                <p className="mt-3 text-sm text-gray-600">
                  This item is size <span className="font-medium">{itemSizeChart.size}</span>:
                  Chest {itemSizeChart.chestWidthCm}cm, Length {itemSizeChart.lengthCm}cm.
                </p>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}