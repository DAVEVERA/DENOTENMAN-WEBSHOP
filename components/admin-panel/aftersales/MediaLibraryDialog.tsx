"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";

type MediaOption = { id: string; url: string; originalFilename: string };

/**
 * Picks an image from the media library. Shared by every mail editor, so the
 * logo and the image blocks are chosen the same way everywhere. The assets are
 * fetched when the dialog opens, never before.
 */
export function MediaLibraryDialog({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (url: string) => void;
}) {
  // null means "not fetched yet", which is also what the dialog shows as
  // loading - so opening it needs no second state update before the request.
  const [options, setOptions] = useState<MediaOption[] | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/admin/media")
      .then((response) => response.json().catch(() => null) as Promise<{ assets?: MediaOption[] } | null>)
      .then((body) => {
        if (!cancelled) setOptions(body?.assets ?? []);
      })
      .catch(() => {
        if (!cancelled) setOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Kies media"
    >
      <div className="max-h-[80vh] w-full max-w-2xl overflow-y-auto rounded-panel bg-white p-5 shadow-card">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-heading-md">Mediabibliotheek</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Sluiten"
            className="flex h-9 w-9 items-center justify-center rounded-button border border-border"
          >
            <X size={16} />
          </button>
        </div>
        {options === null ? (
          <p className="mt-4 text-body-sm text-muted">Laden…</p>
        ) : options.length === 0 ? (
          <p className="mt-4 text-body-sm text-muted">
            Nog geen media geüpload. Ga naar Marketing → Mediabibliotheek om afbeeldingen toe te
            voegen.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
            {options.map((asset) => (
              <button
                key={asset.id}
                type="button"
                onClick={() => onPick(asset.url)}
                className="overflow-hidden rounded-panel border border-border"
              >
                <img src={asset.url} alt={asset.originalFilename} className="aspect-square w-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
