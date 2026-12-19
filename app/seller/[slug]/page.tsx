import { supabase } from '@/lib/supabase';
import ProductCard from '@/components/ProductCard';
import { notFound } from 'next/navigation';

export const revalidate = 10;

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function SellerPage({ params }: PageProps) {
  const { slug } = await params;

  // Fetch seller
  const { data: seller, error: sellerError } = await supabase
    .from('sellers')
    .select('id, name, slug')
    .eq('slug', slug)
    .single();

  if (sellerError || !seller) {
    notFound();
  }

  // Fetch seller's available items
  const { data: items, error: itemsError } = await supabase
    .from('items')
    .select('sku, name, color, size, price, image_url')
    .eq('seller_id', seller.id)
    .eq('status', 'available')
    .order('created_at', { ascending: false });

  if (itemsError) {
    console.error('Error fetching items:', itemsError);
  }

  return (
    <div>
      <header className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">{seller.name}</h1>
        <p className="text-gray-500 mt-1">Available items from this seller</p>
      </header>

      {(!items || items.length === 0) ? (
        <div className="text-center py-12">
          <svg
            className="mx-auto h-12 w-12 text-gray-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
            />
          </svg>
          <h2 className="mt-4 text-xl font-medium text-gray-900">No items available</h2>
          <p className="mt-2 text-gray-500">This seller has no items listed at the moment.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item) => (
            <ProductCard
              key={item.sku}
              sku={item.sku}
              name={item.name}
              color={item.color}
              size={item.size}
              price={item.price}
              image_url={item.image_url}
              seller_name={seller.name}
            />
          ))}
        </div>
      )}
    </div>
  );
}