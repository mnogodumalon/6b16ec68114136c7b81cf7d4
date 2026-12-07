/**
 * useHelferAnmeldungPage — the workings of the public page „helfer-anmeldung“, generated from the plan.
 *
 * Helfer tragen sich ohne Login für eine Schicht ein: Schicht wählen, Name, Handy, E-Mail und ob sie einen Parkplatz am Platz brauchen. Die Seite zeigt je Schicht, wie viele Helfer und Parkplätze noch frei sind, ohne Daten anderer Helfer zu zeigen. Sind nur die Parkplätze weg, sehen Helfer das und tragen sich ohne Parkplatz ein. Vor dem Absenden zeigt eine Übersicht, ob man fest dabei ist oder auf der Warteliste steht, und ein Hinweis erscheint, wenn man am selben Tag schon eine andere Schicht hat. Eintragen bleibt trotzdem möglich. Eine Anmeldung trägt einen geheimen Schlüssel, damit sie bei schlechtem Netz nicht verloren geht und nicht doppelt ankommt. Status, Parkplatzzuteilung und Eintragungsdatum setzt das System.
 *
 * A surface draws what this returns and nothing else: it loads no config, makes no port,
 * reads no link and sends nothing itself.
 *
 *   const page = useHelferAnmeldungPage();
 *   switch (page.state) { case 'open': …; case 'sent': …; case 'empty': …; … }
 *
 * States: loading · unavailable (not published, or it could not be read — `retry`) ·
 * missing-link (opened without its record, or the record is gone) · empty (nothing to answer
 * right now) · open (the visitor makes the entry) · sent (just sent — `entry.another()`).
 */
import type { JourneyRecord } from '@/lib/journey';
import { usePublicEntry, type PublicEntryView } from '@/lib/journey/usePublicEntry';
import type { EntityKey } from '@/lib/journey/rules';
import type { PublicPageBase } from '@/lib/journey/usePublicPage';
import { frameHeading, frameState, usePageFacts, usePageFrame } from '@/lib/journey/pageFrame';
import { ENTRIES } from '@/config/entries';

export const HelferAnmeldungSlug = 'helfer-anmeldung';

export type HelferAnmeldungState = 'loading' | 'unavailable' | 'missing-link' | 'empty' | 'open' | 'sent';
export type HelferAnmeldungFactKey = never;

export interface HelferAnmeldungFact {
  key: HelferAnmeldungFactKey;
  /** the field's label in the structure */
  label: string;
  /** the value as text (dates and choices formatted); never empty — an empty field is no fact */
  text: string;
}

export interface HelferAnmeldungPage {
  state: HelferAnmeldungState;
  /** the link record's name, else the page's own title */
  heading: string;
  /** the page's sentence under the heading (the owner's words, Seitenverwaltung) */
  lead: string;
  /** what the page says about its link record, in the plan's order; only filled fields */
  facts: HelferAnmeldungFact[];
  fact(key: HelferAnmeldungFactKey): string;
  /** the link record, once read */
  record: JourneyRecord | null;
  /** the entry: the shown record, the visitor's input and send, what was sent, the entries so far */
  entry: PublicEntryView;
  retry(): void;
  base: PublicPageBase;
}

const FACTS: Array<{ key: HelferAnmeldungFactKey; label: string }> = [];
const HEAD: EntityKey | null = null;
/** the design's steps: the visitor fields each step asks — [] = one card (checked against the page before the code) */
const STEPS: string[][] = [["parkplatz_benoetigt"], ["vorname", "nachname"], ["handy", "email", "hinweis"]];
/** the design's last step „Alles richtig?“ before the send */
const REVIEW = true;

export function useHelferAnmeldungPage(): HelferAnmeldungPage {
  // the frame (base, door, link record, facts), then the page's one section with its send
  const frame = usePageFrame(HelferAnmeldungSlug, HEAD);
  const { base, record } = frame;
  const entry = usePublicEntry({ port: base.port, spec: ENTRIES[HelferAnmeldungSlug], linkedId: base.linkedId, draftKey: HelferAnmeldungSlug, steps: STEPS, review: REVIEW });
  const { facts, fact } = usePageFacts(record, FACTS);
  const state: HelferAnmeldungState = frameState(base, frame.head)
    ?? (entry.status === 'loading' ? 'loading'
      : entry.status === 'error' ? 'unavailable'
        : entry.status === 'done' ? 'sent'
          : entry.status === 'empty' ? 'empty' : 'open');
  return {
    state,
    heading: frameHeading(base, record, null),
    lead: base.description,
    facts,
    fact,
    record,
    entry,
    retry: () => { frame.reloadHead(); entry.reload(); },
    base,
  };
}
