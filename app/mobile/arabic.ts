import messages from "./ar.json";

const dictionary: Record<string,string> = messages;
export function translate(value: string) {
  const id = value.trim();
  if (Object.prototype.hasOwnProperty.call(dictionary, id)) return value.replace(id, dictionary[id]);
  for (const prefix of ["Signed in ·", "Not staff ·", "Sale permission denied ·", "RPC failed ·", "Public request failed (HTTP", "Could not load sellers."]) {
    if (value.startsWith(prefix)) return dictionary[prefix] + value.slice(prefix.length);
  }
  const count = value.match(/^(\d+) (available items|sellers)$/);
  if (count) return (count[2] === "sellers" ? "عدد البائعين" : "عدد القطع المتاحة") + " " + count[1];
  if (value.startsWith("Saved ")) return value.replace("Saved ", "تم حفظ ");
  if (value.startsWith("Uploading ")) return value.replace("Uploading ", "جارٍ رفع ").replace(" of ", " من ");
  return value.replace(/^EGP\s*([\d,.]+)$/, "$1 ج.م");
}
export function decimal(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) % 16)).replace(/[٫,]/g, ".");
}
