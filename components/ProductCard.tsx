import Link from 'next/link';
import Image from 'next/image';

interface ProductCardProps {
  sku: string;
  name: string | null;
  color: string | null;
  size: string | null;
  price: number | null;
  image_url: string | null;
  seller_name: string;
}

export default function ProductCard({
  sku,
  name,
  color,
  size,
  price,
  image_url,
  seller_name,
}: ProductCardProps) {
  return (
    <Link
      href={`/item/${sku}`}
      className="group block bg-white rounded-lg border border-gray-200 overflow-hidden hover:border-gray-300 hover:shadow-md transition-all duration-200"
    >
      <div className="aspect-square relative bg-gray-100 overflow-hidden">
        {image_url ? (
          <Image
            src={image_url}
            alt={name || 'Product'}
            fill
            className="object-cover transition-transform duration-300 group-hover:scale-105"
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 25vw"
          />
        ) : (
          <div className="flex items-center justify-center h-full w-full text-gray-400">
            <svg
              className="w-12 h-12"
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
      </div>
      <div className="p-4 space-y-2">
        <h3 className="font-medium text-gray-900 line-clamp-1 group-hover:text-gray-700 transition-colors">
          {name || 'Untitled Item'}
        </h3>
        <div className="flex items-center gap-2 flex-wrap text-sm text-gray-600">
          {size && (
            <span className="px-2 py-0.5 bg-gray-100 text-gray-700 rounded text-xs font-medium">
              {size}
            </span>
          )}
          {color && (
            <span className="text-gray-500">{color}</span>
          )}
        </div>
        <div className="flex items-center justify-between pt-2 border-t border-gray-100">
          <span className="font-semibold text-gray-900">
            {price != null ? `${price.toFixed(2)} EGP` : '—'}
          </span>
          <span className="text-xs text-gray-500">{seller_name}</span>
        </div>
      </div>
    </Link>
  );
}