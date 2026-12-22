"use client";

import { useText, decimal } from "../mobile/language";
import { useEffect, useState } from "react";
import { closestSizes, findSize, normalizeTag, sizeChart } from "@/lib/sizeChart";
import { fitSuggestion, type FitMeasurement } from "./fitSize";

export default function FitCheck({ photoFit, tag, onAutoFit, onChooseFit }: {
  photoFit?: FitMeasurement;
  tag: string;
  /** Called when the measurements yield a unique chart size; the form decides whether to fill it in. */
  onAutoFit?: (size: string | null) => void;
  /** Called when the seller taps a measurement-derived size. */
  onChooseFit?: (size: string) => void;
}) {
  const t = useText();
  const [values, setValues] = useState(["", "", "", ""]);
  const [width, length, actualWidth, actualLength] = values.map(Number);
  const valid = (n: number) => Number.isFinite(n) && n > 0 && n <= 200;
  const ready = valid(width) && valid(length);
  const actual = valid(actualWidth) && valid(actualLength);
  const row = findSize(normalizeTag(tag));
  const matches = closestSizes(width, length);
  const diff = (cm: number) => (cm > 0 ? "+" : "") + Number(cm.toFixed(1)) + " cm";

  // Only measurements of the garment may set its stock size.
  const item: FitMeasurement | null = actual ? { width: actualWidth, length: actualLength } : null;
  const suggestion = fitSuggestion(values[2] || values[3] ? item : photoFit);
  useEffect(() => {
    onAutoFit?.(suggestion.auto);
  }, [suggestion.auto, onAutoFit]);

  return <details className="rounded-xl border border-stone-200 bg-white p-4 text-sm font-normal"
    onKeyDown={e => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }}>
    <summary className="cursor-pointer font-bold text-teal-900">{onAutoFit ? t("Estimate size from measurements") : t("Check fit")} {t("· Tops XXS–XXL")}</summary>
    <p className="my-3">{t("Lay the top flat. Measure armpit to armpit and shoulder to hem. Use centimetres, without stretching.")}</p>
    {(onAutoFit ? [1, 0] : [0, 1]).map(group =>
      <fieldset key={group} className="mb-3">
        <legend className="mb-1 font-semibold">{group ? t("This item") : t("Customer’s preferred top · optional")}</legend>
        <div className="grid grid-cols-2 gap-2">{["Chest width", "Length"].map((label, index) => {
          const i = 2*group + index;
          return <label key={label}>{t(label)} {t("(cm)")}
            <input type="text" inputMode="decimal" autoComplete="off" maxLength={6}
              className="mt-1 w-full rounded-lg border p-2 text-base" value={values[i]}
              onChange={e => {
                const value = decimal(e.target.value);
                if (/^\d*(\.\d*)?$/.test(value)) setValues(values.map((v,j) => j === i ? value : v));
              }} />
          </label>;
        })}</div>
      </fieldset>)}
    <div role="status" className="space-y-1 rounded-lg bg-teal-50 p-3 text-teal-950">
      {row && <p>{t("Size")} {row.size} {t("· Chart estimate")} {row.chestWidthCm} × {row.lengthCm} {t("cm")}</p>}
      {ready && <p className="font-bold">{matches.length ? t("Closest chart size · ") + matches.map(r => r.size).join(t(" or ")) : t("No close chart size. Compare the actual item.")}</p>}
      {ready && row && matches.length > 0 && !matches.includes(row) && <p>{t("The selected size differs from the suggested size. Check the actual measurements.")}</p>}
      {ready && actual && <p>{t("Item vs preferred top · Width")} {diff(actualWidth-width)} {t("· Length")} {diff(actualLength-length)}. {Math.abs(actualWidth-width) > 2 || Math.abs(actualLength-length) > 1 ? t("Try on before buying.") : t("Similar measurements. Check comfort and stretch.")}</p>}
      {!actual && onAutoFit && <p>{t("Enter this item’s width and length to estimate its size.")}</p>}
      {values.some(v => v && !valid(Number(v))) && <p>{t("Use measurements above 0 and up to 200 cm.")}</p>}
      {onChooseFit && suggestion.options.length > 0 && <p className="flex flex-wrap items-center gap-2 pt-1">
        <span className="font-bold text-xs uppercase tracking-wide">{t("From measurements")}</span>
        {suggestion.options.map(size => <button key={size} type="button" aria-pressed={row?.size === size}
          onClick={() => onChooseFit?.(size)}
          className={`rounded-full border px-3 py-1 text-xs font-bold ${row?.size === size ? "border-teal-900 bg-teal-900 text-white" : "border-teal-800 bg-white text-teal-900"}`}>
          {size}
        </button>)}
      </p>}
    </div>
    <table className="my-3 w-full text-right text-sm">
      <thead><tr><th className="text-start">{t("Size")}</th><th>{t("Width (cm)")}</th><th>{t("Length (cm)")}</th></tr></thead>
      <tbody>{sizeChart.map(r => <tr key={r.size} className={matches.includes(r) ? "bg-lime-100 font-bold" : "border-t"}>
        <td className="py-1 text-start">{r.size}{r === row && t(" · Selected")}</td><td>{r.chestWidthCm}</td><td>{r.lengthCm}</td>
      </tr>)}</tbody>
    </table>
    <p className="text-xs text-stone-600">{t("Approximate top sizes only. XXS and XS are extrapolated. Brands and cuts vary. Measurements stay on this screen.")}</p>
    <button className="mt-2 py-2 font-semibold text-teal-800 underline" type="button" onClick={() => setValues(["","","",""])}>{t("Clear measurements")}</button>
  </details>;
}
