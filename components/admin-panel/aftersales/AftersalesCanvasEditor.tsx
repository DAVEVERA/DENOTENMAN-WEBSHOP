"use client";

import { useState } from "react";
import { Image as ImageIcon, Plus, X } from "lucide-react";
import type {
  AftersalesBlock,
  AftersalesBlockType,
  AftersalesCanvas,
  AftersalesColumn,
  AftersalesFont,
  AftersalesFontSize,
  AftersalesRow,
} from "@/lib/aftersales/schema";
import {
  AFTERSALES_BLOCK_TYPES,
  AFTERSALES_FONTS,
  AFTERSALES_FONT_SIZES,
  blockTextKey,
} from "@/lib/aftersales/schema";

/**
 * The block canvas of a mail template: rows, columns, the block palette and
 * the settings panel of the selected block. Shared by the aftersales flow
 * editor and the cancellation-mail editor, so both offer the same blocks and
 * the same behaviour — only the surrounding page differs.
 *
 * The text of a block lives per language in `blockText` (the caller owns the
 * language tabs); the canvas itself is language-independent.
 */

export type CanvasMediaTarget = { blockId: string } | { blockId: string; itemId: string };

let blockIdCounter = 0;
export function newBlockId(prefix: string): string {
  blockIdCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${blockIdCounter}`;
}

export const BLOCK_TYPE_LABELS: Record<AftersalesBlockType, string> = {
  text: "Tekst",
  image: "Afbeelding",
  hero: "Hero",
  banner: "Banner",
  button: "Knop",
  table: "Tabel",
  grid: "Grid",
  footer: "Footer",
  spacer: "Spacer",
  customHtml: "Custom HTML",
};

export const fontLabels: Record<(typeof AFTERSALES_FONTS)[number], string> = {
  DOSIS: "Dosis",
  MONTSERRAT: "Montserrat",
};

export const fontSizeLabels: Record<AftersalesFontSize, string> = {
  COMPACT: "Compact",
  STANDAARD: "Standaard",
  GROOT: "Groot",
};

export function preferredFont(font: AftersalesFont): (typeof AFTERSALES_FONTS)[number] {
  return font === "SERIF" ? "DOSIS" : "MONTSERRAT";
}

export function createBlock(type: AftersalesBlockType): AftersalesBlock {
  const id = newBlockId(type);
  switch (type) {
    case "text":
      return { id, type, font: "MONTSERRAT", size: "STANDAARD", color: "#141414", align: "left", bold: false, italic: false };
    case "image":
      return { id, type, mediaUrl: null, alt: "", width: 544, align: "center", linkUrl: null };
    case "hero":
      return { id, type, backgroundUrl: null, backgroundColor: "#333333", buttonColor: "#e0b200", buttonTextColor: "#141414" };
    case "banner":
      return { id, type, backgroundUrl: null, backgroundColor: "#fbe9a0", textColor: "#141414" };
    case "button":
      return { id, type, backgroundColor: "#e0b200", textColor: "#141414", borderRadius: 8, linkUrl: null };
    case "table":
      return { id, type, headerCount: 0, rowIds: [] };
    case "grid":
      return { id, type, items: [] };
    case "footer":
      return { id, type };
    case "spacer":
      return { id, type, heightPx: 24, showDivider: false };
    case "customHtml":
      return { id, type };
  }
}

export function newColumn(widthFraction: number): AftersalesColumn {
  return { id: newBlockId("col"), widthFraction, backgroundColor: "#ffffff", padding: 16, blocks: [] };
}

export function newRow(): AftersalesRow {
  return { id: newBlockId("row"), backgroundColor: "#ffffff", padding: 24, columns: [newColumn(1)] };
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div>
      <label className="font-heading text-body-sm font-semibold">{label}</label>
      <div className="mt-1 flex items-center gap-2">
        <input type="color" value={value} onChange={(event) => onChange(event.target.value)} className="h-11 w-14 rounded-button border border-border bg-white" aria-label={label} />
        <input type="text" value={value} onChange={(event) => onChange(event.target.value)} maxLength={7} className="min-h-11 w-28 rounded-button border border-border bg-white px-2 text-body-sm" />
      </div>
    </div>
  );
}

/** Writes a chosen media URL into whichever block the picker was opened for. */
export function applyMediaUrlToCanvas(
  rows: AftersalesRow[],
  target: CanvasMediaTarget,
  url: string
): AftersalesRow[] {
  return rows.map((row) => ({
    ...row,
    columns: row.columns.map((column) => ({
      ...column,
      blocks: column.blocks.map((block) => {
        if (block.id !== target.blockId) return block;
        if ("itemId" in target) {
          return block.type === "grid"
            ? { ...block, items: block.items.map((item) => (item.id === target.itemId ? { ...item, imageUrl: url } : item)) }
            : block;
        }
        if (block.type === "image") return { ...block, mediaUrl: url };
        if (block.type === "hero" || block.type === "banner") return { ...block, backgroundUrl: url };
        return block;
      }),
    })),
  }));
}

export function AftersalesCanvasEditor({
  canvas,
  blockText,
  tokens,
  onCanvasChange,
  onBlockTextChange,
  onPickMedia,
}: {
  canvas: AftersalesCanvas;
  /** The selected language's text per block key. */
  blockText: Record<string, string>;
  /** Personalisation fields this mail supports, shown below the canvas. */
  tokens: readonly string[];
  onCanvasChange: (updater: (rows: AftersalesRow[]) => AftersalesRow[]) => void;
  onBlockTextChange: (key: string, value: string) => void;
  onPickMedia: (target: CanvasMediaTarget) => void;
}) {
  const [selectedColumn, setSelectedColumn] = useState<{ rowId: string; columnId: string } | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [draggingBlockId, setDraggingBlockId] = useState<string | null>(null);

  function addRow() {
    onCanvasChange((rows) => [...rows, newRow()]);
  }

  function removeRow(rowId: string) {
    onCanvasChange((rows) => (rows.length > 1 ? rows.filter((row) => row.id !== rowId) : rows));
  }

  function addColumn(rowId: string) {
    onCanvasChange((rows) => rows.map((row) => row.id === rowId && row.columns.length < 4
      ? { ...row, columns: [...row.columns, newColumn(1 / (row.columns.length + 1))] }
      : row));
  }

  function removeColumn(rowId: string, columnId: string) {
    onCanvasChange((rows) => rows.map((row) => row.id === rowId && row.columns.length > 1
      ? { ...row, columns: row.columns.filter((column) => column.id !== columnId) }
      : row));
  }

  function addBlock(rowId: string, columnId: string, type: AftersalesBlockType) {
    const block = createBlock(type);
    onCanvasChange((rows) => rows.map((row) => row.id !== rowId ? row : {
      ...row,
      columns: row.columns.map((column) => column.id !== columnId ? column : { ...column, blocks: [...column.blocks, block] }),
    }));
    setSelectedBlockId(block.id);
  }

  function removeBlock(rowId: string, columnId: string, blockId: string) {
    onCanvasChange((rows) => rows.map((row) => row.id !== rowId ? row : {
      ...row,
      columns: row.columns.map((column) => column.id !== columnId ? column : { ...column, blocks: column.blocks.filter((block) => block.id !== blockId) }),
    }));
    if (selectedBlockId === blockId) setSelectedBlockId(null);
  }

  function moveBlock(fromRowId: string, fromColumnId: string, blockId: string, toRowId: string, toColumnId: string) {
    onCanvasChange((rows) => {
      let moved: AftersalesBlock | null = null;
      const withoutBlock = rows.map((row) => row.id !== fromRowId ? row : {
        ...row,
        columns: row.columns.map((column) => {
          if (column.id !== fromColumnId) return column;
          const found = column.blocks.find((block) => block.id === blockId) ?? null;
          if (found) moved = found;
          return { ...column, blocks: column.blocks.filter((block) => block.id !== blockId) };
        }),
      });
      if (!moved) return rows;
      return withoutBlock.map((row) => row.id !== toRowId ? row : {
        ...row,
        columns: row.columns.map((column) => column.id !== toColumnId ? column : { ...column, blocks: [...column.blocks, moved as AftersalesBlock] }),
      });
    });
  }

  function updateBlock(rowId: string, columnId: string, blockId: string, updater: (block: AftersalesBlock) => AftersalesBlock) {
    onCanvasChange((rows) => rows.map((row) => row.id !== rowId ? row : {
      ...row,
      columns: row.columns.map((column) => column.id !== columnId ? column : {
        ...column,
        blocks: column.blocks.map((block) => block.id !== blockId ? block : updater(block)),
      }),
    }));
  }

  function findSelectedBlockLocation(): { rowId: string; columnId: string; block: AftersalesBlock } | null {
    if (!selectedBlockId) return null;
    for (const row of canvas.rows) {
      for (const column of row.columns) {
        const block = column.blocks.find((candidate) => candidate.id === selectedBlockId);
        if (block) return { rowId: row.id, columnId: column.id, block };
      }
    }
    return null;
  }

  const selectedBlockLocation = findSelectedBlockLocation();
  const selectedBlock = selectedBlockLocation?.block ?? null;

  return (
    <div>
      <div className="mt-5 rounded-panel border border-border bg-background p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-heading text-muted">Canvas</p>
          <button type="button" onClick={addRow} className="inline-flex min-h-9 items-center gap-1 rounded-button border border-border bg-white px-3 text-xs font-semibold"><Plus size={14} />Rij toevoegen</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {AFTERSALES_BLOCK_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              disabled={!selectedColumn}
              onClick={() => selectedColumn && addBlock(selectedColumn.rowId, selectedColumn.columnId, type)}
              className="inline-flex min-h-9 items-center rounded-button border border-border bg-white px-3 text-xs font-semibold disabled:opacity-40"
            >
              {BLOCK_TYPE_LABELS[type]}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">Selecteer eerst een kolom hieronder, klik dan een bloktype om het toe te voegen.</p>

        <div className="mt-4 space-y-3">
          {canvas.rows.map((row) => (
            <div key={row.id} className="rounded-button border border-border bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted">Rij</span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => addColumn(row.id)} disabled={row.columns.length >= 4} className="text-xs font-semibold text-accent-hover disabled:opacity-40">Kolom toevoegen</button>
                  <button type="button" onClick={() => removeRow(row.id)} disabled={canvas.rows.length <= 1} className="text-xs font-semibold text-red-700 disabled:opacity-40">Rij verwijderen</button>
                </div>
              </div>
              <div className="mt-2 grid gap-2" style={{ gridTemplateColumns: row.columns.map((column) => `${Math.round(column.widthFraction * 100)}fr`).join(" ") }}>
                {row.columns.map((column) => (
                  <div
                    key={column.id}
                    onClick={() => setSelectedColumn({ rowId: row.id, columnId: column.id })}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      const [fromRowId, fromColumnId, blockId] = (event.dataTransfer.getData("text/plain") || "").split("|");
                      if (blockId) moveBlock(fromRowId, fromColumnId, blockId, row.id, column.id);
                      setDraggingBlockId(null);
                    }}
                    className="min-h-[60px] cursor-pointer rounded-button border border-dashed border-border p-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase text-muted">Kolom</span>
                      <button type="button" onClick={(event) => { event.stopPropagation(); removeColumn(row.id, column.id); }} disabled={row.columns.length <= 1} aria-label="Verwijder kolom" className="text-red-700 disabled:opacity-40"><X size={12} /></button>
                    </div>
                    <div className="mt-1 space-y-1">
                      {column.blocks.map((block) => (
                        <button
                          key={block.id}
                          type="button"
                          draggable
                          onDragStart={(event) => {
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData("text/plain", `${row.id}|${column.id}|${block.id}`);
                            setDraggingBlockId(block.id);
                          }}
                          onDragEnd={() => setDraggingBlockId(null)}
                          onClick={(event) => { event.stopPropagation(); setSelectedBlockId(block.id); setSelectedColumn({ rowId: row.id, columnId: column.id }); }}
                          className={`flex w-full items-center justify-between gap-1 rounded border px-2 py-1 text-left text-xs ${selectedBlockId === block.id ? "border-accent bg-accent/10" : "border-border bg-background"} ${draggingBlockId === block.id ? "opacity-50" : "opacity-100"}`}
                        >
                          <span>{BLOCK_TYPE_LABELS[block.type]}</span>
                          <span onClick={(event) => { event.stopPropagation(); removeBlock(row.id, column.id, block.id); }} role="button" aria-label="Verwijder blok" className="text-red-700"><X size={12} /></span>
                        </button>
                      ))}
                      {column.blocks.length === 0 ? <p className="text-[11px] text-muted">Leeg</p> : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {selectedBlock && selectedBlockLocation ? (
        <div className="mt-5 rounded-panel border border-accent bg-background p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-heading text-accent-hover">Blokinstellingen — {BLOCK_TYPE_LABELS[selectedBlock.type]}</p>
            <button type="button" onClick={() => setSelectedBlockId(null)} aria-label="Sluiten" className="text-muted"><X size={16} /></button>
          </div>

          {selectedBlock.type === "text" ? (
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="font-heading text-body-sm font-semibold">Tekst</label>
                <textarea rows={3} value={blockText[blockTextKey(selectedBlock.id)] ?? ""} onChange={(event) => onBlockTextChange(blockTextKey(selectedBlock.id), event.target.value)} className="mt-1 w-full rounded-button border border-border bg-white px-3 py-2" />
              </div>
              <div>
                <label className="font-heading text-body-sm font-semibold">Lettertype</label>
                <select value={selectedBlock.font} onChange={(event) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, font: event.target.value as AftersalesFont }))} className="mt-1 min-h-11 w-full rounded-button border border-border bg-white px-3 py-2">
                  {AFTERSALES_FONTS.map((font) => <option key={font} value={font}>{fontLabels[font]}</option>)}
                </select>
              </div>
              <div>
                <label className="font-heading text-body-sm font-semibold">Tekstgrootte</label>
                <select value={selectedBlock.size} onChange={(event) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, size: event.target.value as AftersalesFontSize }))} className="mt-1 min-h-11 w-full rounded-button border border-border bg-white px-3 py-2">
                  {AFTERSALES_FONT_SIZES.map((size) => <option key={size} value={size}>{fontSizeLabels[size]}</option>)}
                </select>
              </div>
              <ColorField label="Tekstkleur" value={selectedBlock.color} onChange={(value) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, color: value }))} />
              <div>
                <label className="font-heading text-body-sm font-semibold">Uitlijning</label>
                <select value={selectedBlock.align} onChange={(event) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, align: event.target.value as "left" | "center" | "right" }))} className="mt-1 min-h-11 w-full rounded-button border border-border bg-white px-3 py-2">
                  <option value="left">Links</option>
                  <option value="center">Midden</option>
                  <option value="right">Rechts</option>
                </select>
              </div>
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={selectedBlock.bold} onChange={(event) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, bold: event.target.checked }))} className="h-5 w-5 accent-amber-500" />Vet</label>
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={selectedBlock.italic} onChange={(event) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, italic: event.target.checked }))} className="h-5 w-5 accent-amber-500" />Cursief</label>
            </div>
          ) : null}

          {selectedBlock.type === "image" ? (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                {selectedBlock.mediaUrl ? <img src={selectedBlock.mediaUrl} alt="" className="h-14 w-20 rounded border border-border object-cover" /> : <span className="text-body-sm text-muted">Geen afbeelding</span>}
                <button type="button" onClick={() => onPickMedia({ blockId: selectedBlock.id })} className="inline-flex min-h-9 items-center gap-1.5 rounded-button border border-border bg-white px-3 text-xs font-semibold"><ImageIcon size={14} />Kies uit mediabibliotheek</button>
              </div>
              <div>
                <label className="font-heading text-body-sm font-semibold">Alt-tekst</label>
                <input value={selectedBlock.alt} maxLength={200} onChange={(event) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, alt: event.target.value }))} className="mt-1 min-h-11 w-full rounded-button border border-border bg-white px-3 py-2" />
              </div>
              <div>
                <label className="font-heading text-body-sm font-semibold">Breedte (px)</label>
                <input type="number" min={20} max={600} value={selectedBlock.width} onChange={(event) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, width: Number(event.target.value) }))} className="mt-1 min-h-11 w-full rounded-button border border-border bg-white px-3 py-2" />
              </div>
            </div>
          ) : null}

          {selectedBlock.type === "button" ? (
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="font-heading text-body-sm font-semibold">Knoptekst</label>
                <input value={blockText[blockTextKey(selectedBlock.id)] ?? ""} maxLength={80} onChange={(event) => onBlockTextChange(blockTextKey(selectedBlock.id), event.target.value)} className="mt-1 min-h-11 w-full rounded-button border border-border bg-white px-3 py-2" />
              </div>
              <ColorField label="Achtergrondkleur" value={selectedBlock.backgroundColor} onChange={(value) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, backgroundColor: value }))} />
              <ColorField label="Tekstkleur" value={selectedBlock.textColor} onChange={(value) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, textColor: value }))} />
              <div>
                <label className="font-heading text-body-sm font-semibold">Randradius (px)</label>
                <input type="number" min={0} max={40} value={selectedBlock.borderRadius} onChange={(event) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, borderRadius: Number(event.target.value) }))} className="mt-1 min-h-11 w-full rounded-button border border-border bg-white px-3 py-2" />
              </div>
              <p className="sm:col-span-2 text-xs text-muted">Zonder eigen link gebruikt de knop automatisch de standaardbestemming van deze mail (bijvoorbeeld de bestelling of de tracking-pagina).</p>
            </div>
          ) : null}

          {selectedBlock.type === "spacer" ? (
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="font-heading text-body-sm font-semibold">Hoogte (px)</label>
                <input type="number" min={4} max={120} value={selectedBlock.heightPx} onChange={(event) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, heightPx: Number(event.target.value) }))} className="mt-1 min-h-11 w-full rounded-button border border-border bg-white px-3 py-2" />
              </div>
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={selectedBlock.showDivider} onChange={(event) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, showDivider: event.target.checked }))} className="h-5 w-5 accent-amber-500" />Scheidingslijn tonen</label>
            </div>
          ) : null}

          {selectedBlock.type === "hero" ? (
            <div className="mt-3 space-y-4">
              <div>
                <label className="font-heading text-body-sm font-semibold">Kop</label>
                <input value={blockText[blockTextKey(selectedBlock.id, "heading")] ?? ""} maxLength={120} onChange={(event) => onBlockTextChange(blockTextKey(selectedBlock.id, "heading"), event.target.value)} className="mt-1 min-h-11 w-full rounded-button border border-border bg-white px-3 py-2" />
              </div>
              <div>
                <label className="font-heading text-body-sm font-semibold">Tekst</label>
                <textarea rows={2} value={blockText[blockTextKey(selectedBlock.id, "body")] ?? ""} onChange={(event) => onBlockTextChange(blockTextKey(selectedBlock.id, "body"), event.target.value)} className="mt-1 w-full rounded-button border border-border bg-white px-3 py-2" />
              </div>
              <div>
                <label className="font-heading text-body-sm font-semibold">Knoptekst</label>
                <input value={blockText[blockTextKey(selectedBlock.id, "button")] ?? ""} maxLength={80} onChange={(event) => onBlockTextChange(blockTextKey(selectedBlock.id, "button"), event.target.value)} className="mt-1 min-h-11 w-full rounded-button border border-border bg-white px-3 py-2" />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {selectedBlock.backgroundUrl ? <img src={selectedBlock.backgroundUrl} alt="" className="h-14 w-20 rounded border border-border object-cover" /> : <span className="text-body-sm text-muted">Geen achtergrondafbeelding</span>}
                <button type="button" onClick={() => onPickMedia({ blockId: selectedBlock.id })} className="inline-flex min-h-9 items-center gap-1.5 rounded-button border border-border bg-white px-3 text-xs font-semibold"><ImageIcon size={14} />Kies afbeelding</button>
                {selectedBlock.backgroundUrl ? <button type="button" onClick={() => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => block.type === "hero" ? { ...block, backgroundUrl: null } : block)} className="text-xs font-semibold text-red-700">Verwijder</button> : null}
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <ColorField label="Achtergrondkleur" value={selectedBlock.backgroundColor} onChange={(value) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, backgroundColor: value }))} />
                <ColorField label="Knopkleur" value={selectedBlock.buttonColor} onChange={(value) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, buttonColor: value }))} />
                <ColorField label="Knoptekstkleur" value={selectedBlock.buttonTextColor} onChange={(value) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, buttonTextColor: value }))} />
              </div>
            </div>
          ) : null}

          {selectedBlock.type === "banner" ? (
            <div className="mt-3 space-y-4">
              <div>
                <label className="font-heading text-body-sm font-semibold">Tekst</label>
                <input value={blockText[blockTextKey(selectedBlock.id)] ?? ""} maxLength={200} onChange={(event) => onBlockTextChange(blockTextKey(selectedBlock.id), event.target.value)} className="mt-1 min-h-11 w-full rounded-button border border-border bg-white px-3 py-2" />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {selectedBlock.backgroundUrl ? <img src={selectedBlock.backgroundUrl} alt="" className="h-14 w-20 rounded border border-border object-cover" /> : <span className="text-body-sm text-muted">Geen achtergrondafbeelding</span>}
                <button type="button" onClick={() => onPickMedia({ blockId: selectedBlock.id })} className="inline-flex min-h-9 items-center gap-1.5 rounded-button border border-border bg-white px-3 text-xs font-semibold"><ImageIcon size={14} />Kies afbeelding</button>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <ColorField label="Achtergrondkleur" value={selectedBlock.backgroundColor} onChange={(value) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, backgroundColor: value }))} />
                <ColorField label="Tekstkleur" value={selectedBlock.textColor} onChange={(value) => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => ({ ...block, textColor: value }))} />
              </div>
            </div>
          ) : null}

          {selectedBlock.type === "footer" ? (
            <div className="mt-3">
              <label className="font-heading text-body-sm font-semibold">Afsluittekst</label>
              <textarea rows={2} value={blockText[blockTextKey(selectedBlock.id)] ?? ""} onChange={(event) => onBlockTextChange(blockTextKey(selectedBlock.id), event.target.value)} className="mt-1 w-full rounded-button border border-border bg-white px-3 py-2" />
            </div>
          ) : null}

          {selectedBlock.type === "customHtml" ? (
            <div className="mt-3">
              <label className="font-heading text-body-sm font-semibold">HTML</label>
              <textarea rows={6} value={blockText[blockTextKey(selectedBlock.id)] ?? ""} onChange={(event) => onBlockTextChange(blockTextKey(selectedBlock.id), event.target.value)} className="mt-1 w-full rounded-button border border-border bg-white px-3 py-2 font-mono text-xs" />
              <p className="mt-1 text-xs text-muted">Dit blok wordt ongefilterd in de mail geplaatst — controleer zelf dat de HTML geldig is.</p>
            </div>
          ) : null}

          {selectedBlock.type === "table" ? (
            <div className="mt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-heading text-body-sm font-semibold">Tabel (max 6 kolommen, 20 rijen)</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={selectedBlock.headerCount >= 6}
                    onClick={() => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => block.type === "table" ? { ...block, headerCount: block.headerCount + 1 } : block)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-button border border-border bg-white px-3 text-xs font-semibold disabled:opacity-40"
                  ><Plus size={14} />Kolom</button>
                  <button
                    type="button"
                    disabled={selectedBlock.rowIds.length >= 20}
                    onClick={() => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => block.type === "table" ? { ...block, rowIds: [...block.rowIds, newBlockId("table-row")] } : block)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-button border border-border bg-white px-3 text-xs font-semibold disabled:opacity-40"
                  ><Plus size={14} />Rij</button>
                </div>
              </div>
              {selectedBlock.headerCount === 0 ? (
                <p className="mt-2 text-body-sm text-muted">Voeg eerst een kolom toe.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[480px] text-body-sm">
                    <thead>
                      <tr>
                        {Array.from({ length: selectedBlock.headerCount }, (_, colIndex) => (
                          <th key={colIndex} className="px-1 pb-2 text-left">
                            <div className="flex items-center gap-1">
                              <input
                                value={blockText[blockTextKey(selectedBlock.id, `header:${colIndex}`)] ?? ""}
                                maxLength={80}
                                onChange={(event) => onBlockTextChange(blockTextKey(selectedBlock.id, `header:${colIndex}`), event.target.value)}
                                placeholder={`Kolom ${colIndex + 1}`}
                                className="min-h-9 w-full rounded-button border border-border bg-white px-2 text-xs font-bold"
                              />
                              <button
                                type="button"
                                aria-label="Verwijder kolom"
                                onClick={() => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => block.type === "table" ? { ...block, headerCount: block.headerCount - 1 } : block)}
                                className="shrink-0 text-red-700"
                              ><X size={14} /></button>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {selectedBlock.rowIds.map((rowId) => (
                        <tr key={rowId}>
                          {Array.from({ length: selectedBlock.headerCount }, (_, colIndex) => (
                            <td key={colIndex} className="px-1 py-1">
                              <input
                                value={blockText[blockTextKey(selectedBlock.id, `cell:${rowId}:${colIndex}`)] ?? ""}
                                maxLength={200}
                                onChange={(event) => onBlockTextChange(blockTextKey(selectedBlock.id, `cell:${rowId}:${colIndex}`), event.target.value)}
                                className="min-h-9 w-full rounded-button border border-border bg-white px-2 text-xs"
                              />
                            </td>
                          ))}
                          <td className="px-1 py-1">
                            <button
                              type="button"
                              aria-label="Verwijder rij"
                              onClick={() => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => block.type === "table" ? { ...block, rowIds: block.rowIds.filter((id) => id !== rowId) } : block)}
                              className="text-red-700"
                            ><X size={14} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}

          {selectedBlock.type === "grid" ? (
            <div className="mt-3">
              <div className="flex items-center justify-between">
                <p className="font-heading text-body-sm font-semibold">Grid-items (max 4)</p>
                <button
                  type="button"
                  disabled={selectedBlock.items.length >= 4}
                  onClick={() => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => block.type === "grid" ? { ...block, items: [...block.items, { id: newBlockId("grid-item"), imageUrl: null, imageAlt: "" }] } : block)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-button border border-border bg-white px-3 text-xs font-semibold disabled:opacity-40"
                ><Plus size={14} />Item toevoegen</button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {selectedBlock.items.map((item) => (
                  <div key={item.id} className="rounded-button border border-border bg-white p-3">
                    <div className="flex items-center justify-between gap-2">
                      {item.imageUrl ? <img src={item.imageUrl} alt="" className="h-12 w-16 rounded border border-border object-cover" /> : <span className="text-xs text-muted">Geen afbeelding</span>}
                      <div className="flex gap-2">
                        <button type="button" onClick={() => onPickMedia({ blockId: selectedBlock.id, itemId: item.id })} className="text-xs font-semibold text-accent-hover">Kies afbeelding</button>
                        <button
                          type="button"
                          onClick={() => updateBlock(selectedBlockLocation.rowId, selectedBlockLocation.columnId, selectedBlock.id, (block) => block.type === "grid" ? { ...block, items: block.items.filter((candidate) => candidate.id !== item.id) } : block)}
                          className="text-xs font-semibold text-red-700"
                        >Verwijder</button>
                      </div>
                    </div>
                    <input
                      value={blockText[blockTextKey(item.id, "heading")] ?? ""}
                      maxLength={120}
                      onChange={(event) => onBlockTextChange(blockTextKey(item.id, "heading"), event.target.value)}
                      placeholder="Kop"
                      className="mt-2 min-h-9 w-full rounded-button border border-border bg-background px-2 text-body-sm"
                    />
                    <textarea
                      value={blockText[blockTextKey(item.id, "body")] ?? ""}
                      maxLength={400}
                      rows={2}
                      onChange={(event) => onBlockTextChange(blockTextKey(item.id, "body"), event.target.value)}
                      placeholder="Tekst"
                      className="mt-2 w-full rounded-button border border-border bg-background px-2 py-1 text-body-sm"
                    />
                  </div>
                ))}
                {selectedBlock.items.length === 0 ? <p className="text-body-sm text-muted">Nog geen items. Voeg er een toe.</p> : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-5 rounded-panel border border-border bg-background p-4">
        <p className="text-xs font-bold uppercase tracking-heading text-muted">Personalisatievelden</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {tokens.map((token) => <code key={token} className="rounded bg-white px-2 py-1 text-xs text-text">{`{{${token}}}`}</code>)}
        </div>
      </div>
    </div>
  );
}
