import { useEffect, useMemo, useRef } from 'react';
import { Icon, Toasts } from './components/common';
import { allChecks } from './lib/checks';
import { toast, useInstall, useNow, useRoute } from './lib/hooks';
import { downloadFile } from './lib/ics';
import { isoDay } from './lib/time';
import { ChecksPage } from './pages/ChecksPage';
import { CollectionPage } from './pages/CollectionPage';
import { EditorPage } from './pages/EditorPage';
import { WatchPage } from './pages/WatchPage';
import { sampleWatches } from './samples';
import { exportBackup, importBackup, loadWatches, saveWatch, useCollection } from './store';

type BadgeNavigator = Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

export default function App() {
  const route = useRoute();
  const { loaded, watches } = useCollection();
  const now = useNow(30_000);
  const urgent = useMemo(() => allChecks(watches, now).filter((c) => c.severity !== 'info').length, [watches, now]);

  useEffect(() => {
    loadWatches().catch((e) => toast(`Couldn’t open the collection: ${e?.message ?? e}`));
  }, []);
  useEffect(() => {
    // newer browsers return a Promise from scrollTo, so don't let it become the effect's cleanup
    window.scrollTo(0, 0);
  }, [route.name, 'id' in route ? route.id : '']);
  useEffect(() => {
    document.title = urgent ? `(${urgent}) Watch Collection` : 'Watch Collection';
    // number on the home-screen icon, where the platform supports it
    const nav = navigator as BadgeNavigator;
    if (urgent) nav.setAppBadge?.(urgent).catch(() => {});
    else nav.clearAppBadge?.().catch(() => {});
  }, [urgent]);

  let page = null;
  if (!loaded) page = <div className="page loading">Opening the watch box…</div>;
  else if (route.name === 'checks') page = <ChecksPage watches={watches} now={now} />;
  else if (route.name === 'new') page = <EditorPage key="new" watches={watches} />;
  else if (route.name === 'edit') page = <EditorPage key={route.id} id={route.id} watches={watches} />;
  else if (route.name === 'watch') page = <WatchPage key={route.id} id={route.id} watches={watches} now={now} />;
  else page = <CollectionPage watches={watches} now={now} />;

  const onCollection = route.name === 'collection' || route.name === 'watch';

  return (
    <div className="app">
      <header className="topbar">
        <a className="logo" href="#/">
          <svg width="26" height="26" viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r="25" fill="none" stroke="currentColor" strokeWidth="4" />
            <path d="M32 17v15l10 6" stroke="var(--text)" strokeWidth="4" strokeLinecap="round" fill="none" />
          </svg>
          <span>Watch Collection</span>
        </a>
        <nav className="nav">
          <a href="#/" className={onCollection ? 'on' : ''}>
            Collection
          </a>
          <a href="#/checks" className={route.name === 'checks' ? 'on' : ''}>
            Checks & sync
            {urgent > 0 && <span className="badge">{urgent}</span>}
          </a>
        </nav>
        <a className="btn btn-primary btn-add" href="#/new">
          <Icon name="plus" size={16} /> <span>Add watch</span>
        </a>
      </header>
      <main>{page}</main>
      <Footer count={watches.length} />
      <nav className="tabbar" aria-label="Main">
        <a href="#/" className={onCollection ? 'on' : ''}>
          <Icon name="clock" size={22} />
          <span>Collection</span>
        </a>
        <a href="#/new" className={`tab-add ${route.name === 'new' ? 'on' : ''}`}>
          <span className="tab-add-btn">
            <Icon name="plus" size={24} />
          </span>
          <span>Add</span>
        </a>
        <a href="#/checks" className={route.name === 'checks' ? 'on' : ''}>
          <span className="tab-icon">
            <Icon name="check" size={22} />
            {urgent > 0 && <span className="badge">{urgent}</span>}
          </span>
          <span>Checks</span>
        </a>
      </nav>
      <Toasts />
    </div>
  );
}

/** On phones, hand the backup to the share sheet (Files, Drive, email…); elsewhere download it. */
async function saveBackupFile(name: string, json: string) {
  const file = new File([json], name, { type: 'application/json' });
  const touch = window.matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Watch collection backup' });
      return;
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
    }
  }
  downloadFile(name, json, 'application/json');
}

function Footer({ count }: { count: number }) {
  const file = useRef<HTMLInputElement>(null);
  const { canPrompt, standalone, install } = useInstall();
  const doExport = async () => {
    const json = await exportBackup();
    await saveBackupFile(`watch-collection-${isoDay(new Date())}.json`, json);
  };
  const doImport = async (f?: File) => {
    if (!f) return;
    try {
      const n = await importBackup(f);
      toast(`Imported ${n} watch${n === 1 ? '' : 'es'}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That file could not be imported.');
    }
  };
  return (
    <footer className="footer">
      <span className="muted">
        Your collection and photos are stored on this device only. Export a backup now and then, or to move it to another device.
      </span>
      <div className="footer-actions">
        {canPrompt && !standalone && (
          <button className="link" onClick={install}>
            <Icon name="download" size={15} /> Install app
          </button>
        )}
        <button className="link" onClick={doExport} disabled={!count}>
          <Icon name="download" size={15} /> Export backup
        </button>
        <button className="link" onClick={() => file.current?.click()}>
          <Icon name="upload" size={15} /> Import backup
        </button>
        {count > 0 && (
          <button
            className="link"
            onClick={async () => {
              for (const w of sampleWatches()) await saveWatch(w);
              toast('Added the sample watches');
            }}
          >
            Add sample watches
          </button>
        )}
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => (doImport(e.target.files?.[0]), (e.target.value = ''))} />
      </div>
    </footer>
  );
}
