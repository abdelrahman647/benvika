const egpFormatter = new Intl.NumberFormat("en-EG", {
  style: "currency",
  currency: "EGP",
  maximumFractionDigits: 2,
});

export function formatEgp(amount: number): string {
  return egpFormatter.format(amount);
}
