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

export type PaymentMethod = "cash" | "card" | "instapay" | "other";

export type Sale = {
  id: string;
  item_id: string;
  sku: string;
  seller_id: string;
  item_name: string;
  sale_price: number;
  sold_by: string;
  sold_by_email: string | null;
  payment_method: PaymentMethod;
  sold_at: string;
};
