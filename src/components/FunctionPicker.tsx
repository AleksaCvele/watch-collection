import { FUNCTIONS, FUNCTION_GROUPS, FunctionId, impliedFunctions } from '../lib/functions';
import { trackersFrom } from '../lib/trackers';
import { Watch } from '../types';
import { Icon } from './common';

/** Tick what the watch does. Its trackers follow from this list. */
export function FunctionPicker({ watch, onToggle }: { watch: Watch; onToggle: (id: FunctionId) => void }) {
  const implied = impliedFunctions(watch);
  const isOn = (id: FunctionId) => watch.functions.includes(id) || implied.has(id);
  const undrawn = FUNCTIONS.filter((f) => f.drawn === false && f.id !== 'radio-controlled' && watch.functions.includes(f.id) && !implied.has(f.id));

  return (
    <div className="fn-groups">
      {FUNCTION_GROUPS.map((g) => {
        // the basics and movement-driven functions only show up once they apply
        const list = FUNCTIONS.filter((f) => f.group === g.id && f.implied !== 'always' && (!f.implied || implied.has(f.id)));
        return (
          <div key={g.id} className="fn-group" role="group" aria-label={g.label}>
            <span className="fn-group-label">{g.label}</span>
            <div className="fn-chips">
              {list.map((f) => {
                const locked = implied.get(f.id);
                const trackers = trackersFrom(f.id).map((t) => t.label.toLowerCase());
                return (
                  <button
                    type="button"
                    key={f.id}
                    className={`fn-chip ${isOn(f.id) ? 'on' : ''}`}
                    aria-pressed={isOn(f.id)}
                    disabled={!!locked}
                    title={`${f.hint}${trackers.length ? `. Tracks: ${trackers.join(', ')}` : ''}`}
                    onClick={() => onToggle(f.id)}
                  >
                    <Icon name={isOn(f.id) ? 'check' : f.icon} size={15} />
                    {f.label}
                    {locked && <span className="fn-locked">{locked}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      {undrawn.length > 0 && (
        <p className="field-hint">Not drawn on the 3D model yet: {undrawn.map((f) => f.label.toLowerCase()).join(', ')}.</p>
      )}
    </div>
  );
}
