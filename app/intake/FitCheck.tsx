"use client";

import { useState } from "react";
import { closestSizes, findSize, normalizeTag, sizeChart } from "@/lib/sizeChart";

export default function FitCheck({ tag }: { tag: string }) {
  const [values, setValues] = useState(["", "", "", ""]);
  const [width, length, actualWidth, actualLength] = values.map(Number);
  const valid = (n: number) => Number.isFinite(n) && n > 0 && n <= 200;
  const ready = valid(width) && valid(length);
  const actual = valid(actualWidth) && valid(actualLength);
  const row = findSize(normalizeTag(tag));
  const matches = closestSizes(width, length);
  const diff = (cm: number) => (cm > 0 ? "+" : "") + Number(cm.toFixed(1)) + " cm";

  return <details className="rounded-xl border border-stone-200 bg-white p-4 text-sm font-normal"
    onKeyDown={e => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }}>
    <summary className="cursor-pointer font-bold text-teal-900">Check fit · Tops XXS–XXL</summary>
    <p className="my-3">Lay a similar top the customer likes flat. Measure armpit to armpit and shoulder to hem. Use centimetres, without stretching.</p>
    {["Customer’s preferred top", "This item · optional"].map((heading, group) =>
      <fieldset key={heading} className="mb-3">
        <legend className="mb-1 font-semibold">{heading}</legend>
        <div className="grid grid-cols-2 gap-2">{["Chest width", "Length"].map((label, index) => {
          const i = 2*group + index;
          return <label key={label}>{label} (cm)
            <input type="text" inputMode="decimal" autoComplete="off" maxLength={6}
              className="mt-1 w-full rounded-lg border p-2 text-base" value={values[i]}
              onChange={e => {
                const value = e.target.value.replace(",", ".");
                if (/^\d*(\.\d*)?$/.test(value)) setValues(values.map((v,j) => j === i ? value : v));
              }} />
          </label>;
        })}</div>
      </fieldset>)}
    <div role="status" className="space-y-1 rounded-lg bg-teal-50 p-3 text-teal-950">
      {row && <p>Tag {row.size} · Chart estimate {row.chestWidthCm} × {row.lengthCm} cm</p>}
      {ready && <p className="font-bold">{matches.length ? "Closest chart size · " + matches.map(r => r.size).join(" or ") : "No close chart size. Compare the actual item."}</p>}
      {ready && row && matches.length > 0 && !matches.includes(row) && <p>The tag differs from the suggested size. Check the actual measurements.</p>}
      {ready && actual && <p>Item vs preferred top · Width {diff(actualWidth-width)} · Length {diff(actualLength-length)}. {Math.abs(actualWidth-width) > 2 || Math.abs(actualLength-length) > 1 ? "Try on before buying." : "Similar measurements. Check comfort and stretch."}</p>}
      {!ready && <p>Enter both preferred measurements for a suggestion.</p>}
      {values.some(v => v && !valid(Number(v))) && <p>Use measurements above 0 and up to 200 cm.</p>}
    </div>
    <table className="my-3 w-full text-right text-sm">
      <thead><tr><th className="text-left">Size</th><th>Width (cm)</th><th>Length (cm)</th></tr></thead>
      <tbody>{sizeChart.map(r => <tr key={r.size} className={matches.includes(r) ? "bg-lime-100 font-bold" : "border-t"}>
        <td className="py-1 text-left">{r.size}{r === row && " · Tag"}</td><td>{r.chestWidthCm}</td><td>{r.lengthCm}</td>
      </tr>)}</tbody>
    </table>
    <p className="text-xs text-stone-600">Approximate top sizes only. XXS and XS are extrapolated. Brands and cuts vary. Measurements stay on this screen.</p>
    <button className="mt-2 py-2 font-semibold text-teal-800 underline" type="button" onClick={() => setValues(["","","",""])}>Clear measurements</button>
  </details>;
}
