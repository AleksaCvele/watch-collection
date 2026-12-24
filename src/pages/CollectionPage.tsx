import { useMemo, useState } from 'react';
import { Cover, Icon, InstallBanner, PowerBar, StatusPill } from '../components/common';
import { checksFor, statusOf } from '../lib/checks';
import { simulate } from '../lib/simulate';
import { isoDay } from '../lib/time';
import { saveWatch } from '../store';
import { sampleWatches } from '../samples';
import { MOVEMENTS, Watch, displayName, isMechanical } from '../types';

type Sort = 'added' | 'name' | 'attention' | 'worn';

export function CollectionPage({ watches, now }: { watches: Watch[]; now: Date }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('added');

  const rows = useMemo(
    () =>
      watches.map((w) => {
        const s = simulate(w, now);
        const items = checksFor(w, now, s);
        return { w, s, items, status: statusOf(items) };
      }),
    [watches, now],
  );

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = rows.filter(({ w }) =>
      !needle || [w.brand, w.model, w.reference, w.nickname, w.caliber].some((v) => v.toLowerCase().includes(needle)),
    );
    const rank = { action: 0, soon: 1, info: 2, ok: 3 } as const;
    const lastWorn = (w: Watch) => w.wearLog[w.wearLog.length - 1] ?? '';
    return [...list].sort((a, b) => {
      if (sort === 'name') return displayName(a.w).localeCompare(displayName(b.w));
      if (sort === 'attention') return rank[a.status.tone] - rank[b.status.tone];
      if (sort === 'worn') return lastWorn(b.w).localeCompare(lastWorn(a.w));
      return a.w.createdAt.localeCompare(b.w.createdAt);
    });
  }, [rows, q, sort]);

  if (!watches.length) return <EmptyState />;

  const attention = rows.filter((r) => r.status.tone !== 'ok').length;
  const today = isoDay(now);
  const onWrist = rows.filter((r) => r.w.wearLog.includes(today));

  return (
    <div className="page">
      <InstallBanner />
      <section className="hero">
        <div>
          <div className="eyebrow">Watch box</div>
          <h1>My collection</h1>
          <p className="hero-sub">
            {watches.length} watch{watches.length === 1 ? '' : 'es'}
            {' · '}
            {attention ? (
              <a href="#/checks" className="hero-alert">
                {attention} need{attention === 1 ? 's' : ''} attention
              </a>
            ) : (
              <span className="hero-ok">all running and set</span>
            )}
            {onWrist.length > 0 && (
              <>
                {' · '}on the wrist today: <strong>{onWrist.map((r) => r.w.model || r.w.brand).join(', ')}</strong>
              </>
            )}
          </p>
        </div>
        <div className="hero-tools">
          <input type="search" placeholder="Search brand, model, reference…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the collection" />
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
            <option value="added">Date added</option>
            <option value="name">Name</option>
            <option value="attention">Needs attention</option>
            <option value="worn">Recently worn</option>
          </select>
        </div>
      </section>

      <div className="grid">
        {shown.map(({ w, s, status }) => (
          <a key={w.id} className="card watch-card" href={`#/watch/${w.id}`}>
            <div className="card-media">
              <Cover watch={w} state={s} />
            </div>
            <div className="card-body">
              <div className="card-brand">{w.brand || '—'}</div>
              <div className="card-model">{w.model || 'Untitled'}</div>
              <div className="card-meta">
                {MOVEMENTS.find((m) => m.value === w.movement)?.label} · {w.appearance.caseSize} mm
              </div>
              <div className="card-foot">
                <StatusPill tone={status.tone} label={status.label} />
                {isMechanical(w.movement) && s.powerFraction !== undefined && <PowerBar fraction={s.powerFraction} running={s.running} />}
              </div>
            </div>
          </a>
        ))}
        {!q && (
          <a className="card add-card" href="#/new">
            <Icon name="plus" size={28} />
            <span>Add a watch</span>
          </a>
        )}
      </div>
      {shown.length === 0 && <p className="muted center">Nothing matches “{q}”.</p>}
    </div>
  );
}

function EmptyState() {
  const loadSamples = async () => {
    for (const w of sampleWatches()) await saveWatch(w);
  };
  return (
    <div className="page empty">
      <div className="empty-inner">
        <InstallBanner />
        <div className="empty-mark">
          <Icon name="clock" size={56} />
        </div>
        <h1>Your watch box is empty</h1>
        <p>
          Add each watch with its photos and a 3D model you can spin around. The app keeps track of what each one needs:
          winding, date corrections after short months, daylight-saving changes, moonphase, batteries and services.
        </p>
        <div className="empty-actions">
          <a className="btn btn-primary" href="#/new">
            <Icon name="plus" /> Add your first watch
          </a>
          <button className="btn" onClick={loadSamples}>
            Try it with sample watches
          </button>
        </div>
      </div>
    </div>
  );
}
