import { sizes } from "../../lib/sizeChart";
export { sizes };

export function details(form: FormData) {
  const value = (key: string) => String(form.get(key) ?? "").trim();
  const name = value("name");
  const color = value("color");
  const size = value("size");
  const price = value("price");
  if (!name || name.length > 120 || !color || color.length > 50 || !sizes.includes(size)
      || !/^\d{1,8}(\.\d{1,2})?$/.test(price) || Number(price) <= 0) return null;
  return { p_name: name, p_color: color, p_size: size, p_price: Number(price) };
}
