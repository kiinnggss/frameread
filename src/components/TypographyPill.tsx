import { motion } from 'framer-motion';
import { BookOpen, Minus, Plus, ScrollText } from 'lucide-react';
import type { ReaderTheme, ReadingFlow, TypographySettings } from '../types';

interface TypographyPillProps {
  theme: ReaderTheme;
  typography: TypographySettings;
  isPdf: boolean;
  pdfDarkInvert?: boolean;
  pdfZoom?: number;
  onThemeChange: (theme: ReaderTheme) => void;
  onTypographyChange: (next: TypographySettings) => void;
  onPdfDarkInvertChange?: (invert: boolean) => void;
  onPdfZoomChange?: (zoom: number) => void;
}

const THEMES: Array<{ id: ReaderTheme; label: string; swatch: string; ink: string }> = [
  { id: 'paper', label: 'Paper', swatch: '#F8F5EE', ink: '#1A1917' },
  { id: 'sepia', label: 'Sepia', swatch: '#EFE6D5', ink: '#2C241B' },
  { id: 'obsidian', label: 'Obsidian', swatch: '#0D0D0F', ink: '#EAE8E3' },
];

export function TypographyPill({
  theme,
  typography,
  isPdf,
  pdfDarkInvert = true,
  pdfZoom = 1,
  onThemeChange,
  onTypographyChange,
  onPdfDarkInvertChange,
  onPdfZoomChange,
}: TypographyPillProps) {
  const update = (patch: Partial<TypographySettings>) => {
    onTypographyChange({ ...typography, ...patch });
  };

  const readingFlow: ReadingFlow = typography.readingFlow ?? 'paginated';

  return (
    <motion.div
      initial={{ opacity: 0, y: -8, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.96 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      style={{ transformOrigin: 'top right' }}
      onClick={(e) => e.stopPropagation()}
      className="glass-surface absolute right-3 top-14 z-40 w-[316px] max-w-[calc(100vw-24px)] rounded-2xl border border-paper-hairline p-4 shadow-popover"
    >
      {/* Theme switcher */}
      <div className="grid grid-cols-3 gap-2">
        {THEMES.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onThemeChange(item.id)}
            style={{ backgroundColor: item.swatch, color: item.ink }}
            className={`flex min-h-[54px] flex-col items-center justify-center rounded-xl border py-2 text-xs font-medium transition ${
              theme === item.id
                ? 'border-paper-accent ring-2 ring-paper-accentSoft'
                : 'border-paper-hairline opacity-90 hover:opacity-100'
            }`}
          >
            <span className="font-serif text-base leading-none">Aa</span>
            <span className="mt-1 font-sans text-[11px] tracking-wide">{item.label}</span>
          </button>
        ))}
      </div>

      {isPdf ? (
        <div className="mt-4 space-y-3.5 border-t border-paper-hairline pt-3.5">
          {onPdfZoomChange && (
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                PDF Zoom
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onPdfZoomChange(Math.max(0.7, Number((pdfZoom - 0.15).toFixed(2))))}
                  disabled={pdfZoom <= 0.7}
                  aria-label="Zoom out PDF"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-paper-hairline text-paper-ink transition hover:border-paper-accent disabled:opacity-40"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onPdfZoomChange(1)}
                  className="w-12 text-center font-mono text-xs tabular-nums text-paper-ink"
                >
                  {Math.round(pdfZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => onPdfZoomChange(Math.min(2.4, Number((pdfZoom + 0.15).toFixed(2))))}
                  disabled={pdfZoom >= 2.4}
                  aria-label="Zoom in PDF"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-paper-hairline text-paper-ink transition hover:border-paper-accent disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {onPdfDarkInvertChange && (
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-paper-ink">Night Invert in Obsidian</p>
                <p className="font-mono text-[11px] text-paper-muted">Softens white PDF pages at night</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={pdfDarkInvert}
                onClick={() => onPdfDarkInvertChange(!pdfDarkInvert)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition ${
                  pdfDarkInvert
                    ? 'border-paper-accent bg-paper-accent'
                    : 'border-paper-hairline bg-paper-surface'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    pdfDarkInvert ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-3.5 border-t border-paper-hairline pt-3.5">
          {/* Reading flow toggle: Pages vs Scroll */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-paper-hairline bg-paper-surface/70 p-1">
            <button
              type="button"
              onClick={() => update({ readingFlow: 'paginated' })}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                readingFlow === 'paginated'
                  ? 'bg-paper-bg text-paper-ink shadow-sm'
                  : 'text-paper-muted hover:text-paper-ink'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Pages</span>
            </button>
            <button
              type="button"
              onClick={() => update({ readingFlow: 'scrolled' })}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                readingFlow === 'scrolled'
                  ? 'bg-paper-bg text-paper-ink shadow-sm'
                  : 'text-paper-muted hover:text-paper-ink'
              }`}
            >
              <ScrollText className="h-3.5 w-3.5" />
              <span>Scroll</span>
            </button>
          </div>

          {/* Font family toggle */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-paper-hairline bg-paper-surface/70 p-1">
            <button
              type="button"
              onClick={() => update({ fontFamily: 'serif' })}
              className={`min-h-[36px] rounded-lg py-1.5 font-serif text-sm transition ${
                typography.fontFamily === 'serif'
                  ? 'bg-paper-bg text-paper-ink shadow-sm'
                  : 'text-paper-muted hover:text-paper-ink'
              }`}
            >
              Newsreader
            </button>
            <button
              type="button"
              onClick={() => update({ fontFamily: 'sans' })}
              className={`min-h-[36px] rounded-lg py-1.5 font-sans text-xs font-medium transition ${
                typography.fontFamily === 'sans'
                  ? 'bg-paper-bg text-paper-ink shadow-sm'
                  : 'text-paper-muted hover:text-paper-ink'
              }`}
            >
              Jakarta Sans
            </button>
          </div>

          {/* Font size 16px - 24px */}
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">Size</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => update({ fontSize: Math.max(16, typography.fontSize - 1) })}
                disabled={typography.fontSize <= 16}
                aria-label="Decrease font size"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-paper-hairline text-paper-ink transition hover:border-paper-accent disabled:opacity-40"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-11 text-center font-mono text-xs tabular-nums">{typography.fontSize}px</span>
              <button
                type="button"
                onClick={() => update({ fontSize: Math.min(24, typography.fontSize + 1) })}
                disabled={typography.fontSize >= 24}
                aria-label="Increase font size"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-paper-hairline text-paper-ink transition hover:border-paper-accent disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Line height 1.5 - 2.0 */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">Line spacing</span>
              <span className="font-mono text-xs tabular-nums text-paper-ink">{typography.lineHeight.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={1.5}
              max={2.0}
              step={0.05}
              value={typography.lineHeight}
              onChange={(e) => update({ lineHeight: Number(e.target.value) })}
              aria-label="Line spacing"
              className="fr-slider w-full"
            />
          </div>

          {/* Column width 62ch - 75ch */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">Line width</span>
              <span className="font-mono text-xs tabular-nums text-paper-ink">{typography.columnWidth}ch</span>
            </div>
            <input
              type="range"
              min={62}
              max={75}
              step={1}
              value={typography.columnWidth}
              onChange={(e) => update({ columnWidth: Number(e.target.value) })}
              aria-label="Line width"
              className="fr-slider w-full"
            />
          </div>

          {/* Focus reading aids */}
          <div className="space-y-2 border-t border-paper-hairline pt-3">
            <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
              Focus reading
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                aria-pressed={Boolean(typography.bionicReading)}
                onClick={() => update({ bionicReading: !typography.bionicReading })}
                className={`min-h-[36px] rounded-xl border px-2 py-1.5 text-[11px] font-medium transition ${
                  typography.bionicReading
                    ? 'border-paper-accent bg-paper-accentSoft text-paper-ink'
                    : 'border-paper-hairline text-paper-muted hover:text-paper-ink'
                }`}
              >
                Bionic
              </button>
              <button
                type="button"
                aria-pressed={Boolean(typography.paragraphSpotlight)}
                onClick={() =>
                  update({
                    paragraphSpotlight: !typography.paragraphSpotlight,
                    beatMode: false,
                  })
                }
                className={`min-h-[36px] rounded-xl border px-2 py-1.5 text-[11px] font-medium transition ${
                  typography.paragraphSpotlight && !typography.beatMode
                    ? 'border-paper-accent bg-paper-accentSoft text-paper-ink'
                    : 'border-paper-hairline text-paper-muted hover:text-paper-ink'
                }`}
              >
                Ruler
              </button>
              <button
                type="button"
                aria-pressed={Boolean(typography.beatMode)}
                onClick={() => update({ beatMode: !typography.beatMode })}
                className={`min-h-[36px] rounded-xl border px-2 py-1.5 text-[11px] font-medium transition ${
                  typography.beatMode
                    ? 'border-paper-accent bg-paper-accentSoft text-paper-ink'
                    : 'border-paper-hairline text-paper-muted hover:text-paper-ink'
                }`}
              >
                Beats
              </button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
