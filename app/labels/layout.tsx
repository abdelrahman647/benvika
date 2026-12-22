import type { ReactNode } from "react";

// RootLayout nests every route in body > main. Keep this ancestor in the
// print tree and reserve the printable sheet for the verified label alone.
export default function LabelLayout({ children }: { children: ReactNode }) {
  return <>
    {children}
    {/* Keep CSS child combinators literal in the static HTML. */}
    <style dangerouslySetInnerHTML={{ __html: `

      #print-area {
        display: block;
        width: fit-content;
        margin: 1.5rem auto;
      }
      #print-area .label-card {
        padding: 2mm 4mm;
        color: black;
      }
      #print-area .label-card p {
        color: black;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #print-area svg {
        width: 100%;
        height: auto;
        display: block;
        margin: auto;
      }
      /* JsBarcode already prints the readable SKU. */
      #print-area svg + p { display: none; }
      @media print {
        @page { size: 60mm 40mm; margin: 0 !important; }
        html, body { min-height: 0 !important; }
        body > * { display: none !important; }
        body > main {
          display: block !important;
          margin: 0 !important;
          padding: 0 !important;
        }
        body > main > :not(#print-area) { display: none !important; }
        #print-area { margin: 0; }
        body #print-area .label-card { border: 0; width: 59.5mm !important; height: 39.5mm !important; }
      }
    ` }} />
  </>;
}
