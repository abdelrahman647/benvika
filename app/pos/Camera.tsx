"use client";

import { useEffect, useRef, useState } from "react";
import { useText } from "../mobile/language";
import { Icon } from "@/app/mobile/Navigation";

export default function Camera({ onScan }: { onScan: (sku: string) => void }) {
  const t = useText();
  const video = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastScan = useRef<{ sku: string; time: number } | null>(null);
  const handler = useRef(onScan);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  useEffect(() => {
    handler.current = onScan;
  }, [onScan]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setTorchSupported(false);
    setTorchOn(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }

    let active = true;
    let controls: { stop(): void } | undefined;

    function hide() {
      if (document.hidden) {
        stopCamera();
        setOpen(false);
      }
    }

    async function start() {
      const { BrowserMultiFormatOneDReader, BarcodeFormat } = await import("@zxing/browser");
      const { DecodeHintType } = await import("@zxing/library");

      if (!active) return;

      try {
        const videoConstraints = {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          focusMode: { ideal: "continuous" },
        } as MediaTrackConstraints;

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;

        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === "function") {
          const caps = track.getCapabilities() as Record<string, unknown>;
          if (caps.torch) {
            setTorchSupported(true);
          }
        }
      } catch {
        if (!active) return;
        stopCamera();
        setOpen(false);
        setError("Camera access denied or unavailable. Grant permission or enter SKU manually.");
        return;
      }

      if (!active || !video.current || !streamRef.current) return stopCamera();

      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128]);
      const reader = new BrowserMultiFormatOneDReader(hints);

      controls = await reader.decodeFromStream(streamRef.current, video.current, (result) => {
        if (!active || !result) return;

        if (result.getBarcodeFormat() !== BarcodeFormat.CODE_128) {
          setError("Scanned barcode is not Code 128.");
          return;
        }

        const sku = result.getText();
        if (!/^[A-Z]{3}-[A-HJ-NP-Z2-9]{6}$/.test(sku)) {
          setError(`Invalid SKU format: ${sku}`);
          return;
        }

        const now = Date.now();
        if (lastScan.current && lastScan.current.sku === sku && now - lastScan.current.time < 600) {
          return;
        }
        lastScan.current = { sku, time: now };

        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          try {
            navigator.vibrate(40);
          } catch {
            // Vibration feedback is optional.
          }
        }

        // Close camera after valid scan; never automatically submit a sale.
        stopCamera();
        setOpen(false);
        handler.current(sku);
      });

      if (!active) controls.stop();
    }

    start().catch(() => {
      if (!active) return;
      stopCamera();
      setOpen(false);
      setError("Failed to start camera. Enter SKU manually or retry.");
    });

    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      if (controls) controls.stop();
      stopCamera();
    };
  }, [open]);

  const toggleTorch = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;
    const nextState = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextState } as MediaTrackConstraintSet],
      });
      setTorchOn(nextState);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleToggle = () => {
    if (open) {
      stopCamera();
      setOpen(false);
    } else {
      setError("");
      setOpen(true);
    }
  };

  return (
    <div className="space-y-2">
      {open && (
        <div className="relative overflow-hidden rounded-xl bg-black">
          <video
            ref={video}
            muted
            playsInline
            autoPlay
            className="aspect-video w-full object-contain"
          />

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4">
            <div className="relative h-24 w-64 rounded-lg border-2 border-teal-400/80 bg-teal-500/10">
              <div className="absolute left-0 right-0 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-red-500/80" />
            </div>
            <p role="status" className="mt-2 text-xs font-semibold text-white drop-shadow">
              {t("Center the barcode horizontally in the camera.")}
            </p>
          </div>

          {torchSupported && (
            <button
              type="button"
              onClick={toggleTorch}
              className="absolute right-3 top-3 rounded-full bg-black/60 p-2 text-white backdrop-blur hover:bg-black/80"
              aria-label={torchOn ? t("Turn off flash") : t("Turn on flash")}
            >
              {torchOn ? t("Flash On") : t("Flash Off")}
            </button>
          )}
        </div>
      )}

      <button
        type="button"
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-950 p-3 font-bold text-white shadow"
        onClick={handleToggle}
      >
        <Icon name="Checkout" />
        {open ? t("Close camera") : t("Scan barcode")}
      </button>

      {error && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {t(error)}
        </p>
      )}
    </div>
  );
}
