import { supabase } from '@/lib/supabase';
import ProductCard from '@/components/ProductCard';

export const revalidate = 10;

export default async function HomePage() {
  const { data: items, error } = await supabase
    .from('items')
    .select(`
      sku,
      name,
      color,
      size,
      price,
      image_url,
      seller_id,
      sellers!inner (
        name
      )
    `)
    .eq('status', 'available')
    .order('created_at', { ascending: false });

  // Transform the data to handle the sellers relation properly
  const transformedItems = items?.map(item => ({
    ...item,
    sellers: Array.isArray(item.sellers) ? item.sellers[0] : item.sellers
  })) || [];

  if (error) {
    console.error('Error fetching items:', error);
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Unable to load items. Please try again later.</p>
      </div>
    );
  }

  if (!transformedItems || transformedItems.length === 0) {
    return (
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
        <h2 className="mt-4 text-xl font-medium text-gray-900">No items yet</h2>
        <p className="mt-2 text-gray-500">Check back soon for new arrivals.</p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Available Items</h1>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {transformedItems.map((item) => (
          <ProductCard
            key={item.sku}
            sku={item.sku}
            name={item.name}
            color={item.color}
            size={item.size}
            price={item.price}
            image_url={item.image_url}
            seller_name={item.sellers?.name || 'Unknown Seller'}
          />
        ))}
      </div>
    </div>
  );
}