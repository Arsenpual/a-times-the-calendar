import { useEffect, useMemo, useState } from 'react';
import { Download, Maximize2, X } from 'lucide-react';
import type { CozyVisualOverview } from '../../../domains/ai/types';

interface MinaVisualOverviewCardProps {
  visual: CozyVisualOverview;
}

function downloadSvgAsPng(dataUrl: string, filename: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = 2;
        const w = img.naturalWidth || 960;
        const h = img.naturalHeight || 640;
        const canvas = document.createElement('canvas');
        canvas.width = w * scale;
        canvas.height = h * scale;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, w, h);
        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = filename;
        link.click();
        resolve();
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Failed to load SVG image'));
    img.src = dataUrl;
  });
}

export function MinaVisualOverviewCard({ visual }: MinaVisualOverviewCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [savingPng, setSavingPng] = useState(false);

  const svgDataUrl = useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(visual.svg)}`,
    [visual.svg]
  );

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [expanded]);

  const handleDownloadPng = async () => {
    if (savingPng) return;
    setSavingPng(true);
    try {
      const safeDate = (visual.date || 'today').replace(/[^0-9-]/g, '') || 'today';
      await downloadSvgAsPng(svgDataUrl, `cozy-daily-overview-${safeDate}.png`);
    } catch {
      // Fallback to SVG download if canvas export is unavailable
      const link = document.createElement('a');
      link.href = svgDataUrl;
      link.download = `cozy-daily-overview-${visual.date || 'today'}.svg`;
      link.click();
    } finally {
      setSavingPng(false);
    }
  };

  return (
    <>
      <div className="mt-2 overflow-hidden rounded-xl border border-[#D8C5AE] bg-[#FAF6F0] shadow-xs">
        <div className="flex items-center justify-between gap-2 border-b border-[#E7DAC8] bg-[#F3E9DC] px-3 py-1.5">
          <span className="truncate text-[11px] font-semibold text-[#3B2E26]">
            {visual.title || `ภาพรวมประจำวัน (${visual.date})`}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleDownloadPng()}
              disabled={savingPng}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#D4C4B0] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#3D342D] transition-colors hover:bg-[#EFE5D7] disabled:opacity-50"
              title="บันทึกภาพเป็น PNG"
            >
              <Download className="h-3 w-3" />
              <span>{savingPng ? '...' : 'PNG'}</span>
            </button>
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#4D7C6F] px-2 py-0.5 text-[10px] font-semibold text-white transition-colors hover:bg-[#3F685D]"
              title="คลิกเพื่อขยายดูภาพรวมเต็มจอ"
            >
              <Maximize2 className="h-3 w-3" />
              <span>ขยายดู</span>
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="block w-full cursor-zoom-in bg-[#FAF6F0] p-1.5 text-left transition-opacity hover:opacity-95"
          aria-label={`ขยายดู${visual.title || 'ภาพรวมประจำวัน'}`}
        >
          <img
            src={svgDataUrl}
            alt={visual.title || 'ภาพรวมประจำวัน'}
            className="h-auto w-full rounded-lg border border-[#E7DAC8]"
          />
        </button>
      </div>

      {expanded && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={visual.title || 'ภาพรวมประจำวัน'}
          onClick={() => setExpanded(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0C0A09]/80 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border-2 border-[#69462D] bg-[#FAF6F0] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#D8C5AE] bg-[#EFE5D7] px-4 py-2.5">
              <span className="truncate text-sm font-bold text-[#29221D]">
                {visual.title || `ภาพรวมประจำวัน (${visual.date})`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadPng()}
                  disabled={savingPng}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBBAA6] bg-white px-3 py-1.5 text-xs font-semibold text-[#29221D] hover:bg-[#F5EFE7] disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{savingPng ? 'กำลังบันทึก...' : 'บันทึกเป็น PNG'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#29221D] px-3 py-1.5 text-xs font-semibold text-[#FAF6F0] hover:bg-[#3F352E]"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>ปิด</span>
                </button>
              </div>
            </div>
            <div className="cozy-scroll flex-1 overflow-auto bg-[#F3E9DC] p-4">
              <img
                src={svgDataUrl}
                alt={visual.title || 'ภาพรวมประจำวัน'}
                className="mx-auto h-auto w-full max-w-4xl rounded-xl shadow-md"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
