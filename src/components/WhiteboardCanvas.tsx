import React, { useRef, useState } from 'react';
import {
  ArrowUpRight,
  Circle,
  Download,
  Eraser,
  Grid3X3,
  ImagePlus,
  Minus,
  MousePointer2,
  PenTool,
  Plus,
  Printer,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { WhiteboardElement, WhiteboardPage } from '../types';
import { toPersianDigits } from '../utils/jalali';

type Tool = 'select' | 'pen' | 'eraser' | 'line' | 'arrow' | 'rect' | 'circle' | 'text';

interface WhiteboardCanvasProps {
  pages: WhiteboardPage[];
  activePageIndex: number;
  canDraw: boolean;
  isHost?: boolean;
  authorUid: string;
  onOp: (payload: Record<string, unknown>) => void;
  onLocalUpdate: (pages: WhiteboardPage[], activePageIndex: number) => void;
  onUploadBookImage?: (file: File) => void;
  uploadingBook?: boolean;
}

const COLORS = ['#0f172a', '#1d4ed8', '#dc2626', '#059669', '#d97706', '#7c3aed'];
const WIDTHS = [2, 4, 8];

export function WhiteboardCanvas({
  pages,
  activePageIndex,
  canDraw,
  isHost = false,
  authorUid,
  onOp,
  onLocalUpdate,
  onUploadBookImage,
  uploadingBook = false,
}: WhiteboardCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState('#1d4ed8');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [zoom, setZoom] = useState(1);

  const [draftElement, setDraftElement] = useState<WhiteboardElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ dx: number; dy: number } | null>(null);
  const [textInputPos, setTextInputPos] = useState<{ x: number; y: number } | null>(null);
  const [textDraft, setTextDraft] = useState('');

  const [undoStack, setUndoStack] = useState<WhiteboardElement[][]>([]);
  const [redoStack, setRedoStack] = useState<WhiteboardElement[][]>([]);

  const currentPage: WhiteboardPage = pages[activePageIndex] || {
    id: 'page-1',
    background: 'grid',
    elements: [],
  };

  function getPoint(e: React.PointerEvent<SVGSVGElement>): { x: number; y: number } {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 1200;
    const y = ((e.clientY - rect.top) / rect.height) * 720;
    return { x: Math.round(x), y: Math.round(y) };
  }

  function pushUndo(snapshot: WhiteboardElement[]) {
    setUndoStack((prev) => [...prev.slice(-24), snapshot]);
    setRedoStack([]);
  }

  function commitElements(nextElements: WhiteboardElement[]) {
    const updatedPages = pages.map((p, idx) =>
      idx === activePageIndex ? { ...p, elements: nextElements } : p
    );
    onLocalUpdate(updatedPages, activePageIndex);
  }

  function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
    if (!canDraw) return;
    if (typeof e.currentTarget.setPointerCapture === 'function') {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore unsupported pointerId
      }
    }
    const pt = getPoint(e);

    if (tool === 'text') {
      setTextInputPos(pt);
      setTextDraft('');
      return;
    }

    if (tool === 'select') {
      // Find topmost element near click (students can only move their own strokes)
      const hit = [...currentPage.elements].reverse().find((el) => {
        if (!isHost && el.authorUid !== authorUid) return false;
        if (el.type === 'path' && el.points?.length) {
          return el.points.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 18);
        }
        const ex = el.x ?? 0;
        const ey = el.y ?? 0;
        const ew = el.w ?? 80;
        const eh = el.h ?? 30;
        const minX = Math.min(ex, ex + ew) - 12;
        const maxX = Math.max(ex, ex + ew) + 12;
        const minY = Math.min(ey, ey + eh) - 12;
        const maxY = Math.max(ey, ey + eh) + 12;
        return pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY;
      });
      if (hit) {
        setSelectedId(hit.id);
        setDragOffset({ dx: pt.x, dy: pt.y });
      } else {
        setSelectedId(null);
      }
      return;
    }

    if (tool === 'eraser') {
      const hit = [...currentPage.elements].reverse().find((el) => {
        if (!isHost && el.authorUid !== authorUid) return false;
        if (el.type === 'path' && el.points?.length) {
          return el.points.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 20);
        }
        const ex = el.x ?? 0;
        const ey = el.y ?? 0;
        const ew = el.w ?? 80;
        const eh = el.h ?? 30;
        return (
          pt.x >= Math.min(ex, ex + ew) - 16 &&
          pt.x <= Math.max(ex, ex + ew) + 16 &&
          pt.y >= Math.min(ey, ey + eh) - 16 &&
          pt.y <= Math.max(ey, ey + eh) + 16
        );
      });
      if (hit) {
        pushUndo(currentPage.elements);
        const next = currentPage.elements.filter((el) => el.id !== hit.id);
        commitElements(next);
        onOp({ op: 'remove', pageIndex: activePageIndex, elementId: hit.id });
      }
      return;
    }

    const id = `el_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (tool === 'pen') {
      setDraftElement({
        id,
        type: 'path',
        points: [pt],
        color,
        strokeWidth,
        authorUid,
      });
    } else {
      setDraftElement({
        id,
        type: tool,
        x: pt.x,
        y: pt.y,
        w: 0,
        h: 0,
        color,
        strokeWidth,
        authorUid,
      });
    }
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!canDraw) return;
    const pt = getPoint(e);

    if (tool === 'select' && selectedId && dragOffset) {
      const dx = pt.x - dragOffset.dx;
      const dy = pt.y - dragOffset.dy;
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
      const next = currentPage.elements.map((el) => {
        if (el.id !== selectedId) return el;
        if (el.type === 'path' && el.points) {
          return {
            ...el,
            points: el.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
          };
        }
        return {
          ...el,
          x: (el.x ?? 0) + dx,
          y: (el.y ?? 0) + dy,
        };
      });
      setDragOffset({ dx: pt.x, dy: pt.y });
      commitElements(next);
      return;
    }

    if (!draftElement) return;
    if (draftElement.type === 'path') {
      setDraftElement({
        ...draftElement,
        points: [...(draftElement.points || []), pt],
      });
    } else {
      setDraftElement({
        ...draftElement,
        w: pt.x - (draftElement.x ?? 0),
        h: pt.y - (draftElement.y ?? 0),
      });
    }
  }

  function handlePointerUp(e: React.PointerEvent<SVGSVGElement>) {
    if (typeof e.currentTarget.releasePointerCapture === 'function') {
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    }
    if (!canDraw) return;

    if (tool === 'select' && selectedId && dragOffset) {
      setDragOffset(null);
      const moved = currentPage.elements.find((el) => el.id === selectedId);
      if (moved) {
        onOp({ op: 'update', pageIndex: activePageIndex, element: moved });
      }
      return;
    }

    if (!draftElement) return;
    pushUndo(currentPage.elements);
    const next = [...currentPage.elements, draftElement];
    commitElements(next);
    onOp({ op: 'add', pageIndex: activePageIndex, element: draftElement });
    setDraftElement(null);
  }

  function handleAddText() {
    if (!textInputPos || !textDraft.trim()) {
      setTextInputPos(null);
      return;
    }
    const el: WhiteboardElement = {
      id: `txt_${Date.now()}`,
      type: 'text',
      x: textInputPos.x,
      y: textInputPos.y,
      w: 160,
      h: 32,
      text: textDraft.trim(),
      color,
      strokeWidth,
      fontSize: 22,
      authorUid,
    };
    pushUndo(currentPage.elements);
    const next = [...currentPage.elements, el];
    commitElements(next);
    onOp({ op: 'add', pageIndex: activePageIndex, element: el });
    setTextInputPos(null);
    setTextDraft('');
  }

  function handleUndo() {
    if (!isHost || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, currentPage.elements]);
    commitElements(prev);
    onOp({ op: 'sync_page', pageIndex: activePageIndex, elements: prev });
  }

  function handleRedo() {
    if (!isHost || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, currentPage.elements]);
    commitElements(next);
    onOp({ op: 'sync_page', pageIndex: activePageIndex, elements: next });
  }

  function handleClearPage() {
    if (!isHost) return;
    pushUndo(currentPage.elements);
    commitElements([]);
    onOp({ op: 'clear', pageIndex: activePageIndex });
  }

  function handleExportPng() {
    const svg = svgRef.current;
    if (!svg) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svg);
    const img = new Image();
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 720;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 1200, 720);
        ctx.drawImage(img, 0, 0);
        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = `whiteboard-page-${activePageIndex + 1}.png`;
        link.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  const allElements = draftElement
    ? [...currentPage.elements, draftElement]
    : currentPage.elements;

  function renderElement(el: WhiteboardElement) {
    const isSelected = el.id === selectedId;
    if (el.type === 'path' && el.points && el.points.length > 0) {
      const d = el.points
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
        .join(' ');
      return (
        <path
          key={el.id}
          d={d}
          fill="none"
          stroke={el.color}
          strokeWidth={el.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={isSelected ? 0.7 : 1}
        />
      );
    }
    if (el.type === 'line') {
      return (
        <line
          key={el.id}
          x1={el.x ?? 0}
          y1={el.y ?? 0}
          x2={(el.x ?? 0) + (el.w ?? 0)}
          y2={(el.y ?? 0) + (el.h ?? 0)}
          stroke={el.color}
          strokeWidth={el.strokeWidth}
          strokeLinecap="round"
        />
      );
    }
    if (el.type === 'arrow') {
      const x1 = el.x ?? 0;
      const y1 = el.y ?? 0;
      const x2 = x1 + (el.w ?? 0);
      const y2 = y1 + (el.h ?? 0);
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = 16;
      const ax = x2 - headLen * Math.cos(angle - Math.PI / 6);
      const ay = y2 - headLen * Math.sin(angle - Math.PI / 6);
      const bx = x2 - headLen * Math.cos(angle + Math.PI / 6);
      const by = y2 - headLen * Math.sin(angle + Math.PI / 6);
      return (
        <g key={el.id}>
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={el.color}
            strokeWidth={el.strokeWidth}
            strokeLinecap="round"
          />
          <polygon points={`${x2},${y2} ${ax},${ay} ${bx},${by}`} fill={el.color} />
        </g>
      );
    }
    if (el.type === 'rect') {
      const rx = (el.w ?? 0) < 0 ? (el.x ?? 0) + (el.w ?? 0) : el.x ?? 0;
      const ry = (el.h ?? 0) < 0 ? (el.y ?? 0) + (el.h ?? 0) : el.y ?? 0;
      return (
        <rect
          key={el.id}
          x={rx}
          y={ry}
          width={Math.abs(el.w ?? 0)}
          height={Math.abs(el.h ?? 0)}
          fill="none"
          stroke={el.color}
          strokeWidth={el.strokeWidth}
        />
      );
    }
    if (el.type === 'circle') {
      const cx = (el.x ?? 0) + (el.w ?? 0) / 2;
      const cy = (el.y ?? 0) + (el.h ?? 0) / 2;
      return (
        <ellipse
          key={el.id}
          cx={cx}
          cy={cy}
          rx={Math.abs((el.w ?? 0) / 2)}
          ry={Math.abs((el.h ?? 0) / 2)}
          fill="none"
          stroke={el.color}
          strokeWidth={el.strokeWidth}
        />
      );
    }
    if (el.type === 'text') {
      return (
        <text
          key={el.id}
          x={el.x ?? 0}
          y={el.y ?? 0}
          fill={el.color}
          fontSize={el.fontSize || 22}
          fontFamily="Vazirmatn, sans-serif"
          fontWeight="600"
          textAnchor="end"
        >
          {el.text}
        </text>
      );
    }
    return null;
  }

  return (
    <div className="flex flex-col h-full bg-white rounded-xl border border-slate-800 overflow-hidden text-slate-900">
      {/* Clean Slim Toolbar */}
      <div className="bg-slate-50 border-b border-slate-200 px-2.5 py-1.5 flex items-center justify-between gap-2 overflow-x-auto no-print shrink-0">
        <div className="flex items-center gap-1 shrink-0">
          {canDraw ? (
            <>
              {(
                [
                  ['select', MousePointer2, 'انتخاب'],
                  ['pen', PenTool, 'قلم'],
                  ['line', Minus, 'خط'],
                  ['arrow', ArrowUpRight, 'فلش'],
                  ['rect', Square, 'مستطیل'],
                  ['circle', Circle, 'دایره'],
                  ['text', Type, 'متن'],
                  ['eraser', Eraser, 'پاک‌کن'],
                ] as const
              ).map(([id, Icon, label]) => (
                <button
                  key={id}
                  type="button"
                  title={label}
                  onClick={() => setTool(id)}
                  className={`p-1.5 rounded-md transition-colors ${
                    tool === id
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}

              <div className="w-px h-5 bg-slate-300 mx-1" />

              {COLORS.slice(0, 5).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`رنگ ${c}`}
                  onClick={() => setColor(c)}
                  className={`w-5 h-5 rounded-full border-2 transition-transform ${
                    color === c ? 'border-slate-900 scale-110' : 'border-white shadow-xs'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}

              <div className="w-px h-5 bg-slate-300 mx-1" />

              {WIDTHS.map((w) => (
                <button
                  key={w}
                  type="button"
                  title={`ضخامت ${toPersianDigits(w)}`}
                  onClick={() => setStrokeWidth(w)}
                  className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                    strokeWidth === w
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  <span
                    className="rounded-full bg-current"
                    style={{ width: w + 3, height: w + 3 }}
                  />
                </button>
              ))}

              {isHost && (
                <>
                  <div className="w-px h-5 bg-slate-300 mx-1" />
                  <button
                    type="button"
                    title="بازگشت"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0}
                    className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/80 disabled:opacity-35"
                  >
                    <Undo2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title="انجام دوباره"
                    onClick={handleRedo}
                    disabled={redoStack.length === 0}
                    className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/80 disabled:opacity-35"
                  >
                    <Redo2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title="پاک کردن صفحه"
                    onClick={handleClearPage}
                    className="p-1.5 rounded-md text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </>
          ) : (
            <span className="text-xs font-medium text-slate-500 px-1 whitespace-nowrap">
              مشاهده زنده تخته و کتاب
            </span>
          )}
        </div>

        {/* Right Utility Icons (Slim & Uncluttered) */}
        <div className="flex items-center gap-1 shrink-0">
          {isHost && onUploadBookImage && (
            <label
              title="آپلود و نمایش عکس صفحه کتاب روی تخته"
              className={`px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                uploadingBook
                  ? 'bg-sky-100 text-sky-700 opacity-70'
                  : 'bg-sky-600 hover:bg-sky-700 text-white'
              }`}
            >
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={uploadingBook}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadBookImage(file);
                  e.target.value = '';
                }}
              />
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{uploadingBook ? 'در حال ارسال...' : 'عکس کتاب'}</span>
            </label>
          )}

          {isHost && currentPage.backgroundImageUrl && (
            <button
              type="button"
              title="حذف تصویر کتاب از این صفحه"
              onClick={() => {
                const nextPages = pages.map((p, idx) =>
                  idx === activePageIndex
                    ? { ...p, backgroundImageUrl: null, backgroundTitle: '', background: 'grid' as const }
                    : p
                );
                onLocalUpdate(nextPages, activePageIndex);
                onOp({ op: 'clear_bg_image', pageIndex: activePageIndex });
              }}
              className="px-2 py-1 rounded-md text-xs text-red-600 hover:bg-red-50 flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden md:inline">بستن عکس</span>
            </button>
          )}

          {isHost && (
            <button
              type="button"
              title="تغییر پس‌زمینه تخته"
              onClick={() => {
                const order: WhiteboardPage['background'][] = ['grid', 'lined', 'blank'];
                const nextBg = order[(order.indexOf(currentPage.background) + 1) % order.length];
                const nextPages = pages.map((p, idx) =>
                  idx === activePageIndex ? { ...p, background: nextBg } : p
                );
                onLocalUpdate(nextPages, activePageIndex);
                onOp({ op: 'bg', pageIndex: activePageIndex, background: nextBg });
              }}
              className="px-2 py-1 rounded-md text-xs text-slate-600 hover:bg-slate-200/80 flex items-center gap-1"
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span className="hidden md:inline">
                {currentPage.background === 'grid'
                  ? 'شطرنجی'
                  : currentPage.background === 'lined'
                  ? 'خط‌دار'
                  : 'سفید'}
              </span>
            </button>
          )}

          <button
            type="button"
            title="کوچک‌نمایی"
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(1))))}
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/80"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="بزرگ‌نمایی"
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(1))))}
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/80"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="ذخیره تصویر تخته"
            onClick={handleExportPng}
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/80"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="چاپ / خروجی PDF"
            onClick={() => window.print()}
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/80"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div className="flex-1 overflow-auto bg-slate-200/70 flex items-center justify-center p-2 relative">
        <div
          className="bg-white shadow-sm border border-slate-300 relative origin-center transition-transform"
          style={{
            width: `${100 * zoom}%`,
            maxWidth: `${1200 * zoom}px`,
            aspectRatio: '1200 / 720',
          }}
        >
          <svg
            ref={svgRef}
            viewBox="0 0 1200 720"
            className={`w-full h-full touch-none select-none ${
              canDraw ? 'cursor-crosshair' : 'cursor-default'
            }`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          >
            <defs>
              <pattern id="wb-grid" width="30" height="30" patternUnits="userSpaceOnUse">
                <path
                  d="M 30 0 L 0 0 0 30"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
              </pattern>
              <pattern id="wb-lined" width="1200" height="40" patternUnits="userSpaceOnUse">
                <line x1="0" y1="39" x2="1200" y2="39" stroke="#dbeafe" strokeWidth="1.2" />
              </pattern>
            </defs>

            <rect width="1200" height="720" fill="#ffffff" />
            {currentPage.background === 'grid' && !currentPage.backgroundImageUrl && (
              <rect width="1200" height="720" fill="url(#wb-grid)" />
            )}
            {currentPage.background === 'lined' && !currentPage.backgroundImageUrl && (
              <rect width="1200" height="720" fill="url(#wb-lined)" />
            )}
            {currentPage.backgroundImageUrl && (
              <image
                href={currentPage.backgroundImageUrl}
                x="0"
                y="0"
                width="1200"
                height="720"
                preserveAspectRatio="xMidYMid meet"
              />
            )}

            {allElements.map(renderElement)}
          </svg>

          {textInputPos && (
            <div
              className="absolute bg-white border border-blue-700 rounded-lg shadow-lg p-2 flex items-center gap-1.5 z-20 max-w-[90%]"
              style={{
                left: `${Math.min(75, Math.max(25, (textInputPos.x / 1200) * 100))}%`,
                top: `${Math.min(82, Math.max(18, (textInputPos.y / 720) * 100))}%`,
                transform: 'translate(-50%, -50%)',
              }}
            >
              <input
                autoFocus
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddText();
                  if (e.key === 'Escape') setTextInputPos(null);
                }}
                placeholder="متن را بنویسید..."
                className="px-2 py-1 text-base sm:text-sm border border-slate-300 rounded w-36 sm:w-44 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddText}
                className="px-2.5 py-1.5 text-xs bg-blue-800 text-white rounded hover:bg-blue-900 shrink-0"
              >
                ثبت
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Page Tabs */}
      <div className="bg-slate-100 border-t border-slate-200 px-3 py-1.5 flex items-center gap-2 overflow-x-auto no-print">
        {pages.map((p, idx) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              onLocalUpdate(pages, idx);
              if (isHost) onOp({ op: 'page_select', targetIndex: idx });
            }}
            className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
              idx === activePageIndex
                ? 'bg-blue-800 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-200'
            }`}
          >
            صفحه {toPersianDigits(idx + 1)}
          </button>
        ))}
        {isHost && (
          <button
            type="button"
            onClick={() => {
              const newPage: WhiteboardPage = {
                id: `page-${pages.length + 1}`,
                background: 'grid',
                elements: [],
              };
              const nextPages = [...pages, newPage];
              onLocalUpdate(nextPages, nextPages.length - 1);
              onOp({ op: 'page_add' });
            }}
            className="px-2.5 py-1 text-xs font-medium rounded-md bg-white border border-slate-300 text-slate-700 hover:bg-slate-200 flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>صفحه جدید</span>
          </button>
        )}
      </div>
    </div>
  );
}
