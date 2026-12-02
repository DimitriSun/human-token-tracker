import React, { useEffect, useRef, useState } from "react";
import type { DashboardSnapshot } from "../types/telemetry";
import { renderCarbonReceipt } from "../lib/receipt";
import { MaterialIcon } from "./MaterialIcon";

interface ShareReceiptModalProps {
  open: boolean;
  snapshot: DashboardSnapshot;
  onClose: () => void;
}

export const ShareReceiptModal: React.FC<ShareReceiptModalProps> = ({
  open,
  snapshot,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    renderCarbonReceipt(canvasRef.current, snapshot);
  }, [open, snapshot]);

  if (!open) return null;

  const handleCopyPng = async () => {
    if (!canvasRef.current) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvasRef.current?.toBlob(resolve, "image/png")
      );
      if (!blob) throw new Error("Canvas export failed");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopied(true);
      setStatusMsg("高清账单图已复制到剪贴板。");
      setTimeout(() => setCopied(false), 2400);
    } catch {
      setStatusMsg("剪贴板复制受限，请点击右侧“下载 PNG”保存图片。");
    }
  };

  const handleDownload = () => {
    if (!canvasRef.current) return;
    const url = canvasRef.current.toDataURL("image/png");
    const a = document.createElement("a");
    const day = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `human-token-invoice-${day}.png`;
    a.click();
    setStatusMsg("已保存碳基算力账单 PNG。");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[3px]">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative w-full max-w-xl rounded-[28px] bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)] shadow-2xl overflow-hidden animate-m3-enter flex flex-col max-h-[92vh]">
        <div className="px-6 py-4 border-b border-[var(--md-sys-color-outline-variant)]/70 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--md-sys-color-on-surface)]">
              今日碳基 API 算力账单
            </h2>
            <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
              本地离线渲染高清 PNG
            </p>
          </div>
          <button
            onClick={onClose}
            className="m3-btn w-9 h-9 rounded-full hover:bg-[var(--md-sys-color-surface-container-highest)]"
          >
            <MaterialIcon name="close" size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 flex flex-col items-center gap-3">
          <canvas
            ref={canvasRef}
            className="w-full max-w-[440px] rounded-[20px] shadow-xl border border-[var(--md-sys-color-outline-variant)]/60"
          />
          {statusMsg && (
            <p className="text-xs font-mono-num text-[var(--md-sys-color-primary)]">
              {statusMsg}
            </p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[var(--md-sys-color-outline-variant)]/70 flex items-center justify-end gap-2.5">
          <button onClick={handleDownload} className="m3-btn m3-btn-outlined px-4 py-2 text-xs">
            <MaterialIcon name="download" size={16} />
            下载 PNG
          </button>
          <button onClick={handleCopyPng} className="m3-btn m3-btn-filled px-5 py-2 text-xs font-semibold">
            <MaterialIcon name={copied ? "check" : "copy"} size={16} />
            {copied ? "已复制图片" : "一键复制图片"}
          </button>
        </div>
      </div>
    </div>
  );
};
