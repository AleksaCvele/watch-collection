import { useEffect, useRef, useState } from 'react';
import { addPhotos, deletePhoto, usePhotoUrl } from '../store';
import { Watch } from '../types';
import { Icon } from './common';

function Tile({ id, cover, onOpen, onCover, onDelete }: { id: string; cover: boolean; onOpen: () => void; onCover: () => void; onDelete: () => void }) {
  const url = usePhotoUrl(id);
  return (
    <div className={`tile ${cover ? 'tile-cover' : ''}`}>
      <button className="tile-img" onClick={onOpen} aria-label="Open photo">
        {url ? <img src={url} alt="" draggable={false} /> : <span className="tile-loading" />}
      </button>
      <div className="tile-tools">
        <button className={`icon-btn ${cover ? 'on' : ''}`} onClick={onCover} title={cover ? 'Cover photo' : 'Use as cover'} aria-label="Use as cover">
          <Icon name="star" size={15} />
        </button>
        <button className="icon-btn" onClick={onDelete} title="Delete photo" aria-label="Delete photo">
          <Icon name="trash" size={15} />
        </button>
      </div>
      {cover && <span className="tile-badge">Cover</span>}
    </div>
  );
}

function Lightbox({ ids, index, onClose, onNav }: { ids: string[]; index: number; onClose: () => void; onNav: (i: number) => void }) {
  const url = usePhotoUrl(ids[index]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onNav((index + 1) % ids.length);
      if (e.key === 'ArrowLeft') onNav((index - 1 + ids.length) % ids.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, ids.length, onClose, onNav]);
  return (
    <div className="lightbox" role="dialog" aria-modal="true" onClick={onClose}>
      {url && <img src={url} alt="" onClick={(e) => e.stopPropagation()} />}
      <button className="lb-btn lb-close" onClick={onClose} aria-label="Close">
        <Icon name="close" size={22} />
      </button>
      {ids.length > 1 && (
        <>
          <button className="lb-btn lb-prev" onClick={(e) => (e.stopPropagation(), onNav((index - 1 + ids.length) % ids.length))} aria-label="Previous">
            <Icon name="back" size={26} />
          </button>
          <button className="lb-btn lb-next" onClick={(e) => (e.stopPropagation(), onNav((index + 1) % ids.length))} aria-label="Next">
            <Icon name="next" size={26} />
          </button>
        </>
      )}
      <div className="lb-count">
        {index + 1} / {ids.length}
      </div>
    </div>
  );
}

export function PhotoGallery({ watch, onChange }: { watch: Watch; onChange: (w: Watch) => void | Promise<void> }) {
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const add = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    try {
      const ids = await addPhotos(watch.id, files);
      await onChange({ ...watch, photoIds: [...watch.photoIds, ...ids], coverPhotoId: watch.coverPhotoId ?? ids[0] });
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    if (!confirm('Delete this photo?')) return;
    const photoIds = watch.photoIds.filter((p) => p !== id);
    await onChange({ ...watch, photoIds, coverPhotoId: watch.coverPhotoId === id ? photoIds[0] : watch.coverPhotoId });
    await deletePhoto(id);
  };

  return (
    <div
      className={`gallery ${drag ? 'gallery-drag' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        add(Array.from(e.dataTransfer.files));
      }}
    >
      {watch.photoIds.length === 0 ? (
        <button className="gallery-empty" onClick={() => input.current?.click()}>
          <Icon name="camera" size={30} />
          <strong>Add photos</strong>
          <span>Drop pictures here or click to choose. Wrist shots, the box, papers…</span>
        </button>
      ) : (
        <div className="gallery-grid">
          {watch.photoIds.map((id, i) => (
            <Tile
              key={id}
              id={id}
              cover={id === watch.coverPhotoId}
              onOpen={() => setOpen(i)}
              onCover={() => onChange({ ...watch, coverPhotoId: id })}
              onDelete={() => remove(id)}
            />
          ))}
          <button className="tile tile-add" onClick={() => input.current?.click()} disabled={busy}>
            <Icon name="plus" size={22} />
            <span>{busy ? 'Adding…' : 'Add photos'}</span>
          </button>
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          add(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      {open !== null && watch.photoIds.length > 0 && (
        <Lightbox ids={watch.photoIds} index={Math.min(open, watch.photoIds.length - 1)} onClose={() => setOpen(null)} onNav={setOpen} />
      )}
    </div>
  );
}
