export type ItemWithSeller = {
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
  seller_name: string;
};
