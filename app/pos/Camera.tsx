"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/app/mobile/Navigation";

export default function Camera({ onScan }: { onScan: (sku: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const handler = useRef(onScan);

  useEffect(() => { handler.current = onScan; }, [onScan]);

  // Clean up stream and state when camera closes or component unmounts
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
    const lastScan = useRef<{ sku: string; time: number } | null>(null);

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
        // Request video stream with continuous focus hint if supported
        const constraints: MediaStreamConstraints = {
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            // @ts-ignore - focusMode is supported on Chrome Android
            focusMode: { ideal: "continuous" },
          },
          audio: false,
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (!active) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        streamRef.current = stream;

        // Check torch / flashlight support
        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === "function") {
          const caps = track.getCapabilities() as Record<string, unknown>;
          if (caps.torch) {
            setTorchSupported(true);
          }
        }
      } catch (e) {
        if (!active) return;
        stopCamera();
        setOpen(false);
        setError("Camera access denied or unavailable. Grant permission or enter SKU manually.");
        return;
      }

      if (!active || !video.current || !streamRef.current) return stopCamera();

      // Faster Code 128 recognition by hinting formats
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
          setError("Invalid SKU format: " + sku);
          return;
        }

        // Duplicate scan protection: ignore identical scans within 600ms
        const now = Date.now();
        if (lastScan.current && lastScan.current.sku === sku && now - lastScan.current.time < 600) {
          return;
        }
        lastScan.current = { sku, time: now };

        // Optional vibration feedback
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          try { navigator.vibrate(40); } catch {}
        }

        // Close camera after valid scan - NEVER automatically submit sale (only inputs/selects item)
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
      // @ts-ignore
      await track.applyConstraints({ advanced: [{ torch: nextState }] });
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

          {/* Barcode alignment guide overlay */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4">
            <div className="relative h-24 w-64 border-2 border-teal-400/80 bg-teal-500/10 rounded-lg">
              <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-red-500/80 -translate-y-1/2 animate-pulse"></div>
            </div>
            <p role="status" className="mt-2 text-xs font-semibold text-white drop-shadow">
              Align Code 128 barcode within frame
            </p>
          </div>

          {/* Torch / Flashlight Toggle */}
          {torchSupported && (
            <button
              type="button"
              onClick={toggleTorch}
              className="absolute top-3 right-3 rounded-full bg-black/60 p-2 text-white backdrop-blur hover:bg-black/80"
              aria-label={torchOn ? "Turn off flash" : "Turn on flash"}
            >
              {torchOn ? "⚡ Flash On" : "💡 Flash Off"}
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
        {open ? "Close camera" : error ? "Retry camera scan" : "Scan barcode"}
      </button>

      {error && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
