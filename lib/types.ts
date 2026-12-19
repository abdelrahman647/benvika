export type Item = {
  id: string;
  sku: string;
  seller_id: string;
  name: string;
  color: string;
  size: string;
  price: number;
  image_url: string | null;
  status: "available" | "sold";
  created_at: string;
};

export type Seller = { id: string; name: string; slug: string };
