"use client";

import { useText } from "../mobile/language";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/app/mobile/Navigation";

export default function Camera({ onScan }: { onScan: (sku: string) => void }) {
  const t = useText();
  const video = useRef<HTMLVideoElement>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const handler = useRef(onScan);
  useEffect(() => { handler.current = onScan; }, [onScan]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    let stream: MediaStream | undefined;
    let controls: { stop(): void } | undefined;
    function stop() {
      active = false;
      controls?.stop();
      stream?.getTracks().forEach(track => track.stop());
    }
    function hide() {
      if (document.hidden) { stop(); setOpen(false); }
    }
    async function start() {
      const { BrowserMultiFormatOneDReader, BarcodeFormat } = await import("@zxing/browser");
      if (!active) return;
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false,
      });
      if (!active || !video.current) return stop();
      const reader = new BrowserMultiFormatOneDReader();
      controls = await reader.decodeFromStream(stream, video.current, result => {
        if (!active || !result || result.getBarcodeFormat() !== BarcodeFormat.CODE_128) return;
        const sku = result.getText();
        if (!/^[A-Z]{3}-[A-HJ-NP-Z2-9]{6}$/.test(sku)) return;
        stop();
        setOpen(false);
        handler.current(sku);
      });
      if (!active) controls.stop();
    }
    start().catch(() => {
      if (!active) return;
      stop();
      setOpen(false);
      setError("Camera unavailable. Allow camera access or enter the SKU below.");
    });
    document.addEventListener("visibilitychange", hide);
    return () => { document.removeEventListener("visibilitychange", hide); stop(); };
  }, [open]);

  return <div className="space-y-2">
    {open && <>
      <video ref={video} muted playsInline autoPlay className="aspect-video w-full rounded-xl bg-black object-contain" />
      <p role="status">{t("Center the barcode horizontally in the camera.")}</p>
    </>}
    <button type="button" className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-950 p-3 font-bold text-white"
      onClick={() => {
        if (!navigator.mediaDevices?.getUserMedia) return setError("Camera scanning needs HTTPS and a supported browser. Enter the SKU below.");
        setError("");
        setOpen(!open);
      }}>
      <Icon name="Checkout" />{open ? t("Close camera") : t("Scan barcode")}
    </button>
    {error && <p role="alert" className="text-sm text-red-800">{t(error)}</p>}
  </div>;
}
