/**
 * usePageFrame — the FRAME of a designed public page (A3 of the sections draft): what every page has once,
 * whatever its sections are — the base (config, door, link), the link record read by its id, the facts the
 * page says about it, the heading, and the states before any section speaks (loading · unavailable ·
 * missing-link). A generated page hook (`src/lib/journey/pages/<Page>.ts`) is this frame plus its sections
 * plus its send; it never reads the link record or orders these states itself.
 *
 * Not in the `@/lib/journey` barrel: it carries the public door, which the dashboard never loads.
 */
import { useEffect, useMemo, useState } from 'react';
import { fieldText } from './fields';
import type { JourneyRecord, ReadPort } from './port';
import { recordIdOf, recordLabelOf } from './recordLabels';
import { displayNameOf, type EntityKey } from './rules';
// the alias path, never './usePublicPage': the state walk swaps that module for its cases
import { usePublicPage, type PublicPageBase } from '@/lib/journey/usePublicPage';

/** the link record as read: loading · ok (read, or the page has none) · gone (no such record) · error */
export type FrameHead = 'loading' | 'ok' | 'gone' | 'error';

export interface PageFact<K extends string> {
  key: K;
  /** the field's label in the structure */
  label: string;
  /** the value as text (dates and choices formatted); never empty — an empty field is no fact */
  text: string;
}

export interface PageFrame {
  base: PublicPageBase;
  /** the link record, once read (null without one, or when a section reads it — see `head`) */
  record: JourneyRecord | null;
  head: FrameHead;
  /** read the link record again */
  reloadHead(): void;
}

/** The frame: the base, and the link record read by its id when the page names its entity (through a
 *  record's door the parent has no collection). `head` null = a section reads it (the vote reads its parent). */
export function usePageFrame(slug: string, head: EntityKey | null): PageFrame {
  const base = usePublicPage(slug);
  const [record, setRecord] = useState<JourneyRecord | null>(null);
  const [state, setState] = useState<FrameHead>(head ? 'loading' : 'ok');
  const [round, setRound] = useState(0);
  useEffect(() => {
    let alive = true;
    if (!head || !base.port || !base.linkedId) return;
    setState('loading');
    base.port.get(head, base.linkedId)
      .then(r => { if (alive) { setRecord(r); setState(r ? 'ok' : 'gone'); } })
      .catch(() => { if (alive) setState('error'); });
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base.port, base.linkedId, round]);
  return { base, record, head: state, reloadHead: () => setRound(n => n + 1) };
}

/** What the page says about its link record, in the plan's order; only filled fields. */
export function usePageFacts<K extends string>(record: JourneyRecord | null, defs: ReadonlyArray<{ key: K; label: string }>):
  { facts: PageFact<K>[]; fact(key: K): string } {
  const facts = useMemo(
    () => (record ? defs.map(f => ({ ...f, text: fieldText(record, f.key) })).filter(f => f.text) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [record],
  );
  return { facts, fact: key => facts.find(f => f.key === key)?.text ?? '' };
}

/** The frame's states before any section speaks — null = the frame is ready, the sections decide. */
export function frameState(base: PublicPageBase, head: FrameHead): 'loading' | 'unavailable' | 'missing-link' | null {
  return base.status === 'loading' ? 'loading'
    : base.status === 'unavailable' ? 'unavailable'
      : base.status === 'missing-link' ? 'missing-link'
        : head === 'loading' ? 'loading'
          : head === 'error' ? 'unavailable'
            : head === 'gone' ? 'missing-link' : null;
}

/** The heading: the link record's name (its title field), else the page's own title. */
export function frameHeading(base: PublicPageBase, record: JourneyRecord | null, titleField: string | null): string {
  return (titleField && record ? fieldText(record, titleField) : '') || base.title;
}

/** K2: the records behind the main record's plain choices — one read per target list, through the page's door. */
export function usePickRecords(port: ReadPort | null, entities: string[]): Record<string, JourneyRecord[]> {
  const [records, setRecords] = useState<Record<string, JourneyRecord[]>>({});
  const key = [...new Set(entities)].sort().join(',');
  useEffect(() => {
    const wanted = key ? key.split(',') : [];
    if (!port || wanted.length === 0) return;
    let live = true;
    void Promise.all(wanted.map(async e => {
      try { return [e, await port.list(e as EntityKey)] as const; } catch { return [e, [] as JourneyRecord[]] as const; }
    })).then(pairs => { if (live) setRecords(Object.fromEntries(pairs)); });
    return () => { live = false; };
  }, [port, key]);
  return records;
}

const RECORD_REF = /\/records\/[a-f0-9]{24}$/i;

/** A record's fields as the visitor reads them: a reference by the name of the record it points to (a record
 *  the page read, or one the page learned a label for) — a reference without a name is left out, never its URL. */
export function readableValues(r: JourneyRecord, names: Map<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of Object.keys(r.fields ?? {})) {
    const v = (r.fields as Record<string, unknown>)[k];
    const refs = (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === 'string' && RECORD_REF.test(x));
    if (refs.length) {
      const named = refs.map(x => names.get(recordIdOf(x) ?? '') ?? recordLabelOf(x)).filter((x): x is string => Boolean(x));
      if (named.length) out[k] = named.join(', ');
      continue;
    }
    out[k] = fieldText(r, k);
  }
  return out;
}

/** custom-block spec, step 3 — the CONTRACT of a DISPLAY block: the records of the lists it shows, as text. */
export interface DisplayBlockContract {
  id: string;
  /** entity → its records: id and the listed columns as the visitor reads them */
  lists: Record<string, Array<{ id: string; values: Record<string, string> }>>;
}

/** custom-block spec, step 3 on ANY designed page (A5): a display block's contract — the lists it shows read through
 *  the page's door, a reference said by the name of a record those lists hold. (An entry page builds its own with
 *  the names of its subject list too.) */
export function useDisplayBlock(port: ReadPort | null | undefined, id: string, uses: string[]): DisplayBlockContract {
  const records = usePickRecords(port ?? null, uses);
  const key = uses.join(',');
  return useMemo(() => {
    const names = new Map<string, string>();
    for (const [ent, rows] of Object.entries(records)) {
      for (const r of rows ?? []) {
        const name = displayNameOf(ent as EntityKey, r.fields ?? {});
        if (name && !names.has(r.id)) names.set(r.id, name);
      }
    }
    return { id, lists: Object.fromEntries((key ? key.split(',') : []).map(ent => [ent, (records[ent] ?? []).map(r => ({ id: r.id, values: readableValues(r, names) }))])) };
  }, [records, id, key]);
}
