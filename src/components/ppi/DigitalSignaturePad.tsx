import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PenTool, RotateCcw } from 'lucide-react';
import type { DigitalSignatureRecord } from '../../types/ppi';

interface DigitalSignaturePadProps {
  title: string;
  signerType: 'auditor' | 'unit_pic';
  defaultSignerName: string;
  defaultSignerTitle: string;
  defaultUnitName: string;
  value?: DigitalSignatureRecord;
  disabled?: boolean;
  onChange: (sig: DigitalSignatureRecord | undefined) => void;
}

export const DigitalSignaturePad: React.FC<DigitalSignaturePadProps> = ({
  title,
  signerType,
  defaultSignerName,
  defaultSignerTitle,
  defaultUnitName,
  value,
  disabled = false,
  onChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  const [signerName, setSignerName] = useState(value?.signerName || defaultSignerName);
  const [signerTitle, setSignerTitle] = useState(value?.signerTitle || defaultSignerTitle);
  const [unitName, setUnitName] = useState(value?.unitName || defaultUnitName);
  const [isReSigning, setIsReSigning] = useState(!value?.signaturePng);

  useEffect(() => {
    if (!value) {
      setSignerName(defaultSignerName);
      setSignerTitle(defaultSignerTitle);
      setUnitName(defaultUnitName);
    }
  }, [defaultSignerName, defaultSignerTitle, defaultUnitName, value]);

  useEffect(() => {
    if (value?.signaturePng) {
      setIsReSigning(false);
    }
  }, [value?.signaturePng]);

  const initCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(rect.width || 360, 260);
    const height = 152;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#064B78';
  };

  useEffect(() => {
    if (isReSigning) {
      const id = window.requestAnimationFrame(initCanvas);
      return () => window.cancelAnimationFrame(id);
    }
  }, [isReSigning]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    setHasInk(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasInk(false);
    if (value) {
      onChange(undefined);
    }
  };

  const handleSaveSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasInk) return;
    const png = canvas.toDataURL('image/png');
    const now = new Date().toISOString();
    onChange({
      id: value?.id || `SIG-${signerType.toUpperCase()}-${Date.now()}`,
      auditId: value?.auditId || '',
      signerType,
      signerName: signerName.trim() || defaultSignerName || 'Penandatangan',
      signerTitle: signerTitle.trim() || defaultSignerTitle,
      unitName: unitName.trim() || defaultUnitName || '-',
      signedAt: now,
      signaturePng: png,
    });
    setIsReSigning(false);
  };

  return (
    <div className="rounded-[20px] bg-white/62 border border-white/85 p-4 shadow-sm flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-[12px] bg-[#1687B8]/12 text-[#064B78] flex items-center justify-center shrink-0">
            <PenTool className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#064B78] truncate">{title}</p>
            <p className="text-[11px] text-[#78909C] truncate">
              {value?.signaturePng ? 'Tanda tangan PNG tersimpan' : 'Gunakan mouse, sentuhan, atau stylus'}
            </p>
          </div>
        </div>
        {value?.signaturePng && !isReSigning && (
          <span className="text-[11px] font-bold text-[#16A36A] whitespace-nowrap">
            Tersimpan
          </span>
        )}
      </div>

      {/* Signer Metadata: Nama, Jabatan, Unit */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div>
          <label className="block text-[10.5px] font-semibold text-[#78909C] mb-1">Nama Lengkap</label>
          <input
            type="text"
            disabled={disabled}
            value={signerName}
            onChange={(e) => setSignerName(e.target.value)}
            placeholder="Nama penandatangan"
            className="glass-input w-full px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="block text-[10.5px] font-semibold text-[#78909C] mb-1">Jabatan</label>
          <input
            type="text"
            disabled={disabled}
            value={signerTitle}
            onChange={(e) => setSignerTitle(e.target.value)}
            placeholder="IPCN / Kepala Ruangan"
            className="glass-input w-full px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="block text-[10.5px] font-semibold text-[#78909C] mb-1">Unit</label>
          <input
            type="text"
            disabled={disabled}
            value={unitName}
            onChange={(e) => setUnitName(e.target.value)}
            placeholder="Unit / Komite"
            className="glass-input w-full px-2.5 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Signature Area */}
      {value?.signaturePng && !isReSigning ? (
        <div className="rounded-[16px] bg-white/90 border border-[#064B78]/12 p-3 flex flex-col items-center gap-2">
          <img
            src={value.signaturePng}
            alt={`Tanda tangan ${value.signerName}`}
            className="h-28 w-auto object-contain"
          />
          <div className="text-center border-t border-[#064B78]/10 pt-2 w-full">
            <p className="text-xs font-bold text-[#064B78]">{value.signerName}</p>
            <p className="text-[11px] text-[#78909C]">
              {value.signerTitle || defaultSignerTitle} · {value.unitName} ·{' '}
              <span className="font-mono tabular-nums">
                {new Date(value.signedAt).toLocaleString('id-ID')}
              </span>
            </p>
          </div>
          {!disabled && (
            <button
              type="button"
              onClick={() => {
                setHasInk(false);
                setIsReSigning(true);
              }}
              className="glass-btn px-3 py-1.5 text-[11px] font-semibold text-[#064B78]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Ulangi Tanda Tangan
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="relative rounded-[16px] bg-white/92 border border-dashed border-[#1687B8]/35 overflow-hidden">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="w-full h-[152px] touch-none cursor-crosshair block"
            />
            {!hasInk && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-[#78909C]/75">
                Tanda tangan di sini...
              </div>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={handleClear}
              className="glass-btn px-3 py-1.5 text-xs font-semibold text-[#163B55]"
            >
              <Eraser className="w-3.5 h-3.5" />
              Hapus
            </button>
            <button
              type="button"
              disabled={disabled || !hasInk}
              onClick={handleSaveSignature}
              className="glass-btn-primary px-4 py-1.5 text-xs font-bold disabled:opacity-45"
            >
              <Check className="w-3.5 h-3.5" />
              Simpan Tanda Tangan
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
