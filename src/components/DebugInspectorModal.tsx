import React, { useEffect, useRef, useState } from "react";
import type { DebugInspectionResult } from "../types/telemetry";
import { inspectDebugDelayed } from "../lib/tauri";
import { MaterialIcon } from "./MaterialIcon";

interface DebugInspectorModalProps {
  open: boolean;
  onClose: () => void;
}

export const DebugInspectorModal: React.FC<DebugInspectorModalProps> = ({
  open,
  onClose,
}) => {
  const [countdown, setCountdown] = useState<number | null>(null);
  const [result, setResult] = useState<DebugInspectionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!result || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = 680;
    const h = Math.round((w * result.height) / Math.max(1, result.width));
    canvas.width = w;
    canvas.height = h;

    // Dark telemetry grid background
    ctx.fillStyle = "#0c0c10";
    ctx.fillRect(0, 0, w, h);

    // Draw non-readable ink-entropy edge heatmap
    try {
      const raw = atob(result.edge_map_base64);
      const emW = result.edge_map_w;
      const emH = result.edge_map_h;
      const off = document.createElement("canvas");
      off.width = emW;
      off.height = emH;
      const octx = off.getContext("2d");
      if (octx) {
        const img = octx.createImageData(emW, emH);
        for (let i = 0; i < raw.length && i < emW * emH; i++) {
          const v = raw.charCodeAt(i);
          const p = i * 4;
          img.data[p] = Math.min(255, Math.round(v * 0.45));
          img.data[p + 1] = Math.min(255, Math.round(v * 0.85));
          img.data[p + 2] = Math.min(255, v);
          img.data[p + 3] = v > 10 ? 220 : 0;
        }
        octx.putImageData(img, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(off, 0, 0, w, h);
      }
    } catch {
      // ignore decode error
    }

    // Draw color-coded bounding boxes
    const sx = w / Math.max(1, result.width);
    const sy = h / Math.max(1, result.height);
    const palette: Record<string, { stroke: string; fill: string }> = {
      input: { stroke: "#7ee2a8", fill: "rgba(126, 226, 168, 0.14)" },
      cache: { stroke: "#6ae2f5", fill: "rgba(106, 226, 245, 0.14)" },
      system: { stroke: "#ffcf70", fill: "rgba(255, 207, 112, 0.12)" },
      vision: { stroke: "#d4baff", fill: "rgba(212, 186, 255, 0.16)" },
    };

    for (const b of result.bands) {
      const c = palette[b.kind] ?? palette.input;
      ctx.fillStyle = c.fill;
      ctx.strokeStyle = c.stroke;
      ctx.lineWidth = 1.5;
      ctx.fillRect(b.x * sx, b.y * sy, b.w * sx, b.h * sy);
      ctx.strokeRect(b.x * sx, b.y * sy, b.w * sx, b.h * sy);
    }
  }, [result]);

  if (!open) return null;

  const runDelayedScan = async () => {
    setError(null);
    setCountdown(3);
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev !== null && prev > 1 ? prev - 1 : null));
    }, 1000);

    try {
      const res = await inspectDebugDelayed(3000);
      setResult(res);
    } catch (e) {
      setError(String(e));
    } finally {
      window.clearInterval(timer);
      setCountdown(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[3px]">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative w-full max-w-3xl rounded-[28px] bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)] shadow-2xl overflow-hidden animate-m3-enter">
        <div className="px-6 py-4 border-b border-[var(--md-sys-color-outline-variant)]/70 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--md-sys-color-on-surface)]">
              Zero-OCR Ink Entropy Inspector
            </h2>
            <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
              实时透视算法如何“只看笔画轮廓、不识一个字”估算 Token
            </p>
          </div>
          <button
            onClick={onClose}
            className="m3-btn w-9 h-9 rounded-full hover:bg-[var(--md-sys-color-surface-container-highest)]"
          >
            <MaterialIcon name="close" size={20} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 text-xs font-mono-num">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#7ee2a8]" /> Input
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#6ae2f5]" /> Cache Hit
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#ffcf70]" /> System UI
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#d4baff]" /> Vision
              </span>
            </div>

            <button
              onClick={runDelayedScan}
              disabled={countdown !== null}
              className="m3-btn m3-btn-filled px-4 py-2 text-xs font-semibold"
            >
              <MaterialIcon name="bug" size={16} />
              {countdown !== null
                ? `${countdown} 秒后抓取（快切到目标窗口）...`
                : "3 秒延迟抓取目标窗口"}
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-2xl bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] text-xs font-mono-num">
              {error}
            </div>
          )}

          {result ? (
            <div className="space-y-3">
              <div className="grid grid-cols-5 gap-2 text-center font-mono-num">
                <div className="p-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)]">
                  <div className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">APP</div>
                  <div className="text-xs font-semibold truncate">{result.app}</div>
                </div>
                <div className="p-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)]">
                  <div className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">LATENCY</div>
                  <div className="text-xs font-semibold text-[var(--md-sys-color-success)]">
                    {result.elapsed_ms.toFixed(2)} ms
                  </div>
                </div>
                <div className="p-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)]">
                  <div className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">INPUT</div>
                  <div className="text-xs font-semibold text-[#7ee2a8]">+{result.input_tokens}</div>
                </div>
                <div className="p-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)]">
                  <div className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">CACHE</div>
                  <div className="text-xs font-semibold text-[#6ae2f5]">+{result.cached_tokens}</div>
                </div>
                <div className="p-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)]">
                  <div className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">VISION</div>
                  <div className="text-xs font-semibold text-[#d4baff]">+{result.vision_tokens}</div>
                </div>
              </div>

              <div className="rounded-2xl overflow-hidden border border-[var(--md-sys-color-outline-variant)] bg-[#0c0c10] max-h-[380px] flex items-center justify-center">
                <canvas ref={canvasRef} className="max-w-full max-h-[380px] object-contain" />
              </div>
              <p className="text-[11px] font-mono-num text-[var(--md-sys-color-on-surface-variant)]">
                Viewport {result.width}×{result.height} @ {result.dpi} DPI · 检测到 {result.bands.length} 个几何区块（仅呈现边缘熵矩阵，无明文隐私泄露）
              </p>
            </div>
          ) : (
            <div className="h-56 rounded-2xl bg-[var(--md-sys-color-surface-container-lowest)] border border-dashed border-[var(--md-sys-color-outline-variant)] flex flex-col items-center justify-center gap-2 text-center px-6">
              <MaterialIcon name="shield" size={28} className="text-[var(--md-sys-color-primary)]" />
              <p className="text-xs text-[var(--md-sys-color-on-surface)] font-medium">
                点击右上角按钮后，3 秒内切换到任意网页、微信或代码编辑器
              </p>
              <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                算法将展示纯数学边缘能量矩阵与识别出的文字行/缓存/图片框选结果
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
