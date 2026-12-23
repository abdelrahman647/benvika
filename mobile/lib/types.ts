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

export const SIZES = ["S", "M", "L", "XL", "XXL"] as const;

export const PAYMENT_METHODS: { key: PaymentMethod; label: string }[] = [
  { key: "cash", label: "Cash" },
  { key: "card", label: "Card" },
  { key: "instapay", label: "InstaPay" },
  { key: "other", label: "Other" },
];
