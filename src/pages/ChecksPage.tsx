import { useMemo } from 'react';
import { CheckRow, DialThumb, Icon, MoonIcon } from '../components/common';
import { allChecks, upcomingEvents } from '../lib/checks';
import { Severity } from '../lib/trackers';
import { useNow } from '../lib/hooks';
import { buildIcs, downloadFile } from '../lib/ics';
import {
  MONTHS,
  WEEKDAYS,
  daysInMonth,
  findOffsetChange,
  fmtDate,
  formatOffset,
  MIN,
  moonAge,
  moonIllumination,
  moonPhaseName,
  ordinal,
  relDays,
  tzOffset,
} from '../lib/time';
import { Watch } from '../types';

const GROUPS: { key: Severity; title: string; blurb: string }[] = [
  { key: 'action', title: 'Do now', blurb: 'Your watch is showing the wrong thing, or has stopped.' },
  { key: 'soon', title: 'Soon', blurb: 'Not urgent, but worth doing in the next few days.' },
  { key: 'info', title: 'For your information', blurb: '' },
];

const pad = (n: number) => String(n).padStart(2, '0');

export function ChecksPage({ watches, now }: { watches: Watch[]; now: Date }) {
  const live = useNow(250);
  const items = useMemo(() => allChecks(watches, now), [watches, now]);
  const upcoming = useMemo(() => upcomingEvents(watches, now, 60), [watches, now]);
  const nextDst = useMemo(() => findOffsetChange(now, 1, 400), [now]);
  const byId = useMemo(() => new Map(watches.map((w) => [w.id, w])), [watches]);

  const age = moonAge(live);
  const monthLen = daysInMonth(live.getFullYear(), live.getMonth());
  const offset = tzOffset(live);
  const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const nextFirst = new Date(live.getFullYear(), live.getMonth() + 1, 1);

  return (
    <div className="page checks-page">
      <section className="reference">
        <div className="ref-clock">
          <div className="eyebrow">Reference time</div>
          <div className="ref-time">
            {pad(live.getHours())}:{pad(live.getMinutes())}
            <span className="ref-sec">:{pad(live.getSeconds())}</span>
          </div>
          <div className="ref-date">
            {WEEKDAYS[live.getDay()]}, {live.getDate()} {MONTHS[live.getMonth()]} {live.getFullYear()}
          </div>
          <SecondsRing seconds={live.getSeconds() + live.getMilliseconds() / 1000} />
          <p className="ref-tip">
            To set a watch to the second: pull the crown when its seconds hand reaches 12, set the minutes a touch ahead, then push the crown in as
            this clock reaches :00.
          </p>
        </div>
        <div className="ref-facts">
          <div className="fact">
            <MoonIcon age={age} size={46} />
            <div>
              <div className="fact-label">Moon</div>
              <div className="fact-value">{moonPhaseName(age)}</div>
              <div className="fact-sub">
                {age.toFixed(1)} days old · {Math.round(moonIllumination(age) * 100)}% lit
              </div>
            </div>
          </div>
          <div className="fact">
            <div className="fact-icon">
              <Icon name="calendar" size={24} />
            </div>
            <div>
              <div className="fact-label">Date</div>
              <div className="fact-value">
                The {ordinal(live.getDate())} · {MONTHS[live.getMonth()]} has {monthLen} days
              </div>
              <div className="fact-sub">
                {monthLen < 31
                  ? `Simple date watches will need a nudge on ${fmtDate(nextFirst, false)}.`
                  : 'A 31-day month: no date corrections at the end of it.'}
              </div>
            </div>
          </div>
          <div className="fact">
            <div className="fact-icon">
              <Icon name="clock" size={24} />
            </div>
            <div>
              <div className="fact-label">Daylight saving</div>
              <div className="fact-value">
                {nextDst
                  ? `Clocks go ${nextDst.deltaMinutes > 0 ? 'forward' : 'back'} ${formatOffset(Math.abs(nextDst.deltaMinutes) * MIN)}`
                  : 'No clock changes here'}
              </div>
              <div className="fact-sub">
                {nextDst ? `${fmtDate(nextDst.at)} (${relDays(nextDst.at, now)})` : 'Your time zone stays the same all year.'}
              </div>
            </div>
          </div>
          <div className="fact">
            <div className="fact-icon">
              <Icon name="wrist" size={24} />
            </div>
            <div>
              <div className="fact-label">Time zone</div>
              <div className="fact-value">{tzName.replace(/_/g, ' ')}</div>
              <div className="fact-sub">
                UTC{offset >= 0 ? '+' : '−'}
                {Math.floor(Math.abs(offset) / 60)}
                {Math.abs(offset) % 60 ? `:${pad(Math.abs(offset) % 60)}` : ''}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="checks-columns">
        <section>
          <h2 className="section-title">
            Needs attention <span className="count">{items.filter((i) => i.severity !== 'info').length}</span>
          </h2>
          {!watches.length && <p className="muted">Add watches to see what they need.</p>}
          {watches.length > 0 && items.length === 0 && (
            <div className="all-good big">
              <Icon name="check" size={22} /> Every watch is running, set and on schedule.
            </div>
          )}
          {GROUPS.map((g) => {
            const list = items.filter((i) => i.severity === g.key);
            if (!list.length) return null;
            return (
              <div key={g.key} className="check-group">
                <h3>
                  {g.title} {g.blurb && <span className="muted">· {g.blurb}</span>}
                </h3>
                <div className="check-list">
                  {list.map((it) => {
                    const w = byId.get(it.watchId);
                    return w ? <CheckRow key={it.id} item={it} watch={w} showWatch /> : null;
                  })}
                </div>
              </div>
            );
          })}
        </section>

        <section>
          <h2 className="section-title">Coming up · next 60 days</h2>
          {upcoming.length === 0 ? (
            <p className="muted">Nothing scheduled.</p>
          ) : (
            <ol className="timeline">
              {upcoming.map((e) => (
                <li key={e.id} className={`tl tl-${e.kind}`}>
                  <div className="tl-date">
                    <span className="tl-day">{e.date.getDate()}</span>
                    <span className="tl-month">{MONTHS[e.date.getMonth()].slice(0, 3)}</span>
                  </div>
                  <div className="tl-body">
                    <div className="tl-title">{e.title}</div>
                    <div className="tl-detail">
                      {e.detail} <span className="muted">· {relDays(e.date, now)}</span>
                    </div>
                    {e.watchIds.length > 1 && (
                      <div className="tl-watches">
                        {e.watchIds.map((id) => {
                          const w = byId.get(id);
                          return w ? (
                            <a key={id} href={`#/watch/${id}`} title={`${w.brand} ${w.model}`}>
                              <DialThumb watch={w} size={120} />
                            </a>
                          ) : null;
                        })}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
          <div className="ics-box">
            <div>
              <strong>Get reminders on your phone</strong>
              <p className="muted small">
                Download a calendar file with the next year of date corrections, clock changes, batteries, services and your own reminders, then open it
                in your calendar app.
              </p>
            </div>
            <button className="btn" onClick={() => downloadFile('watch-reminders.ics', buildIcs(watches), 'text/calendar')} disabled={!watches.length}>
              <Icon name="download" size={16} /> Download .ics
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function SecondsRing({ seconds }: { seconds: number }) {
  const ticks = Array.from({ length: 60 }, (_, i) => i);
  const current = Math.floor(seconds);
  return (
    <svg className="sec-ring" viewBox="0 0 200 12" aria-hidden="true">
      {ticks.map((i) => (
        <rect key={i} x={i * (200 / 60) + 0.6} y={i % 5 === 0 ? 0 : 3} width={200 / 60 - 1.2} height={i % 5 === 0 ? 12 : 6} rx={1} className={i <= current ? 'on' : ''} />
      ))}
    </svg>
  );
}
