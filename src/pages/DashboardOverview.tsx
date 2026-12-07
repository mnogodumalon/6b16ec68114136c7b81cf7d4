import { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IconPlus, IconUserCheck, IconUserPlus, IconUsers, IconParking } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { flowActionFor, countOf } from '@/config/plan';
import type { Schichten, Anmeldungen } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import { lookupKey } from '@/lib/formatters';
import { useClock, gruss, namen } from '@/lib/polish';
import { tx, appLabel, dateFnsLocale } from '@/i18n';
import { DashboardGrid } from '@/components/DashboardGrid';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { Button } from '@/components/ui/button';
import { CalendarWidget, type CalendarEvent } from '@/components/widgets/CalendarWidget';
import { HelferAnmeldungQr } from '@/components/widgets/JoinQr';

type ShiftStat = {
  record: Schichten;
  label: string;
  need: number;
  confirmed: number;
  waiting: number;
  free: number;
  parkFree: number;
  parkTotal: number;
};

type Filter = 'all' | 'bedarf' | 'parkplatz';

const STAMP = "yyyy-MM-dd'T'HH:mm";

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { schichten, schichtenMap } = data;
  const crud = useEntityCrud(data, {
    footer: (top) => {
      if (top.type !== 'anmeldungen') return undefined;
      const r = (top as unknown as { record?: Anmeldungen }).record;
      if (!r || lookupKey(r.fields.status) !== 'warteliste') return undefined;
      const go = flowActionFor('anmeldungen', 'status', r.record_id, 'fest_dabei');
      return go ? { label: tx('Von der Warteliste nachrücken'), onClick: go } : undefined;
    },
  });
  const enrichedAnmeldungen = crud.enriched.anmeldungen;
  const clock = useClock();
  const [filter, setFilter] = useState<Filter>('all');

  const nowStr = format(clock, STAMP);

  const shiftLabel = (s: Schichten) => {
    const art = s.fields.schichtart?.label ?? tx('Schicht');
    return s.fields.beginn
      ? `${art} · ${format(parseISO(s.fields.beginn), 'EEE d.M. HH:mm', { locale: dateFnsLocale() })}`
      : art;
  };

  const stats = useMemo<ShiftStat[]>(() => {
    return schichten.map((s) => {
      const mine = enrichedAnmeldungen.filter((a) => extractRecordId(a.fields.schicht) === s.record_id);
      const conf = mine.filter((a) => lookupKey(a.fields.status) !== 'warteliste');
      const parkUsed = conf.filter((a) =>
        a.fields.parkplatz_zugeteilt === true || (a.fields.parkplatz_zugeteilt == null && a.fields.parkplatz_benoetigt === true),
      ).length;
      const need = s.fields.benoetigte_helfer ?? 0;
      const parkTotal = s.fields.parkplaetze ?? 0;
      return {
        record: s,
        label: shiftLabel(s),
        need,
        confirmed: conf.length,
        waiting: mine.length - conf.length,
        free: Math.max(0, need - conf.length),
        parkFree: Math.max(0, parkTotal - parkUsed),
        parkTotal,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schichten, enrichedAnmeldungen]);

  const upcoming = useMemo(
    () => stats
      .filter((s) => (s.record.fields.ende ?? s.record.fields.beginn ?? '').slice(0, 16) >= nowStr)
      .sort((a, b) => (a.record.fields.beginn ?? '').localeCompare(b.record.fields.beginn ?? '')),
    [stats, nowStr],
  );
  const statById = useMemo(() => new Map(stats.map((s) => [s.record.record_id, s])), [stats]);

  const needy = upcoming.filter((s) => s.free > 0);
  const noParking = upcoming.filter((s) => s.parkTotal > 0 && s.parkFree === 0);
  const totalNeed = upcoming.reduce((n, s) => n + s.need, 0);
  const totalConfirmed = upcoming.reduce((n, s) => n + Math.min(s.confirmed, s.need), 0);

  const matches = (s: ShiftStat) => filter === 'bedarf' ? s.free > 0 : filter === 'parkplatz' ? s.parkTotal > 0 && s.parkFree === 0 : true;

  const events: CalendarEvent[] = stats
    .filter((s) => s.record.fields.beginn && matches(s))
    .map((s) => ({
      id: `schicht:${s.record.record_id}`,
      start: s.record.fields.beginn!.slice(0, 16),
      end: s.record.fields.ende?.slice(0, 16),
      title: tx`${s.record.fields.schichtart?.label ?? tx('Schicht')} · ${s.confirmed}/${s.need}`,
      subtitle: s.free > 0
        ? (s.parkTotal > 0 && s.parkFree === 0 ? tx`Es fehlen noch Helfer · Parkplätze voll` : tx`Es fehlen noch Helfer`)
        : (s.parkTotal > 0 && s.parkFree === 0 ? tx`Besetzt · Parkplätze voll` : tx`Besetzt`),
      tone: s.free > 0 ? 'warning' : 'success',
    }));

  const defaultDate = useMemo(() => {
    const next = upcoming[0]?.record.fields.beginn;
    return next ? parseISO(next) : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Wartelisten-Einträge, bei denen die Schicht inzwischen Platz hat → nachrückbar
  const waitlist = enrichedAnmeldungen
    .filter((a) => lookupKey(a.fields.status) === 'warteliste')
    .sort((a, b) => (a.fields.eintragungsdatum ?? a.createdat).localeCompare(b.fields.eintragungsdatum ?? b.createdat));
  const personName = (a: Anmeldungen) => `${a.fields.vorname ?? ''} ${a.fields.nachname ?? ''}`.trim() || tx('Ohne Namen');
  const movable = waitlist.filter((a) => {
    const st = statById.get(extractRecordId(a.fields.schicht) ?? '');
    return st && st.free > 0 && flowActionFor('anmeldungen', 'status', a.record_id, 'fest_dabei');
  });
  const hero = movable[0];
  const heroGo = hero ? flowActionFor('anmeldungen', 'status', hero.record_id, 'fest_dabei') : null;
  const waitRest = waitlist.filter((a) => a.record_id !== hero?.record_id);

  const newest = enrichedAnmeldungen
    .filter((a) => lookupKey(a.fields.status) !== 'warteliste')
    .sort((a, b) => (b.fields.eintragungsdatum ?? b.createdat).localeCompare(a.fields.eintragungsdatum ?? a.createdat));

  const shiftOf = (a: Anmeldungen) => statById.get(extractRecordId(a.fields.schicht) ?? '')?.label ?? tx('Ohne Schicht');

  const openAdd = (s: ShiftStat) =>
    crud.anmeldungen.openCreate({
      schicht: s.record.record_id,
      status: s.free > 0 ? 'fest_dabei' : 'warteliste',
      eintragungsdatum: format(clock, STAMP),
    });

  let context: string;
  if (schichten.length === 0) {
    context = tx('Lege die ersten Schichten fürs Sommerfest an — danach können sich Helfer eintragen.');
  } else if (needy.length > 0) {
    const arts = namen(Array.from(new Set(needy.map((s) => s.record.fields.schichtart?.label ?? ''))).filter(Boolean));
    context = waitlist.length > 0
      ? tx`Bei ${arts} fehlen noch Helfer — ${namen(waitlist.map((a) => a.fields.vorname ?? ''))} stehen auf der Warteliste.`
      : tx`Bei ${arts} fehlen noch Helfer.`;
  } else if (waitlist.length > 0) {
    context = tx`Alle Schichten sind besetzt — ${namen(waitlist.map((a) => a.fields.vorname ?? ''))} stehen auf der Warteliste.`;
  } else {
    context = tx('Alle Schichten sind besetzt — das Sommerfest steht.');
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{context}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a href="#/intents/anmeldung-erfassen">
              <IconUserPlus size={16} className="shrink-0" />
              {tx('Helfer vor Ort anmelden')}
            </a>
          </Button>
          {crud.schichten.canWrite && (
            <Button size="sm" onClick={() => crud.schichten.openCreate({})}>
              <IconPlus size={16} className="shrink-0" />
              {tx('Neue Schicht')}
            </Button>
          )}
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        hero={hero && heroGo ? (
          <HeroBanner
            icon={<IconUserCheck size={18} />}
            action={{ label: tx('Nachrücken lassen'), onClick: heroGo }}
          >
            <b>{personName(hero)}</b> {tx('kann von der Warteliste nachrücken — bei')} {shiftOf(hero)} {tx('ist wieder ein Platz frei.')}
          </HeroBanner>
        ) : undefined}
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Schichten mit Bedarf')}
              value={needy.length}
              icon={<IconUsers size={16} />}
              tone={needy.length > 0 ? 'warning' : 'default'}
              onClick={() => setFilter((f) => (f === 'bedarf' ? 'all' : 'bedarf'))}
              active={filter === 'bedarf'}
            />
            <StatStripItem
              title={tx('Parkplätze voll')}
              value={noParking.length}
              icon={<IconParking size={16} />}
              onClick={() => setFilter((f) => (f === 'parkplatz' ? 'all' : 'parkplatz'))}
              active={filter === 'parkplatz'}
            />
            <StatStripItem
              title={tx('Helferplätze besetzt')}
              value={`${totalConfirmed}/${totalNeed}`}
              icon={<IconUserCheck size={16} />}
              tone={totalNeed > 0 && totalConfirmed >= totalNeed ? 'success' : 'default'}
            />
          </StatStrip>
        }
        primary={
          <CalendarWidget
            events={events}
            defaultView="month"
            defaultDate={defaultDate}
            locale={dateFnsLocale()}
            onEventClick={(ev) => {
              const rec = schichtenMap.get(ev.id.split(':')[1] ?? '');
              if (rec) crud.schichten.openDetail(rec);
            }}
            onEmptyClick={crud.schichten.canWrite ? (date) => crud.schichten.openCreate({ beginn: format(date, STAMP) }) : undefined}
          />
        }
        aside={
          <>
            <WorkList
              title={tx('Schichten, die Helfer brauchen')}
              max={5}
              items={[...needy]
                .sort((a, b) => b.free - a.free || (a.record.fields.beginn ?? '').localeCompare(b.record.fields.beginn ?? ''))
                .map((s) => ({
                  id: s.record.record_id,
                  title: s.label,
                  secondLine: (
                    <>
                      <span className="font-medium text-amber-600">{tx`${s.free} von ${s.need} Plätzen frei`}</span>
                      <span className="text-muted-foreground">
                        {' · '}
                        {s.parkTotal > 0 ? (s.parkFree > 0 ? tx`${s.parkFree} Parkplätze frei` : tx`Parkplätze voll`) : tx`ohne Parkplätze`}
                      </span>
                    </>
                  ),
                  action: crud.anmeldungen.canWrite ? { label: tx('+ Helfer'), onClick: () => openAdd(s) } : undefined,
                }))}
              onItemClick={(id) => { const r = schichtenMap.get(id); if (r) crud.schichten.openDetail(r); }}
              empty={{
                text: upcoming.length > 0 ? tx('Alle kommenden Schichten sind besetzt.') : tx('Noch keine kommenden Schichten.'),
                action: crud.schichten.canWrite ? { label: tx('Neue Schicht'), onClick: () => crud.schichten.openCreate({}) } : undefined,
              }}
            />
            <WorkList
              title={appLabel('anmeldungen') + ' · ' + tx('Warteliste')}
              max={5}
              items={waitRest.map((a) => {
                const st = statById.get(extractRecordId(a.fields.schicht) ?? '');
                const go = st && st.free > 0 ? flowActionFor('anmeldungen', 'status', a.record_id, 'fest_dabei') : null;
                return {
                  id: a.record_id,
                  title: personName(a),
                  secondLine: (
                    <>
                      <span className="font-medium text-amber-600">{tx('Warteliste')}</span>
                      <span className="text-muted-foreground"> · {shiftOf(a)}</span>
                    </>
                  ),
                  action: go ? { label: tx('Nachrücken'), onClick: go } : undefined,
                };
              })}
              onItemClick={(id) => { const r = enrichedAnmeldungen.find((a) => a.record_id === id); if (r) crud.anmeldungen.openDetail(r); }}
              empty={{ text: tx('Niemand wartet — alle Anmeldungen sind fest dabei.') }}
            />
            <WorkList
              title={tx('Neueste Anmeldungen')}
              max={5}
              items={newest.map((a) => ({
                id: a.record_id,
                title: personName(a),
                secondLine: (
                  <>
                    <span className="font-medium text-emerald-600">{tx('Fest dabei')}</span>
                    <span className="text-muted-foreground"> · {shiftOf(a)}</span>
                  </>
                ),
              }))}
              onItemClick={(id) => { const r = enrichedAnmeldungen.find((a) => a.record_id === id); if (r) crud.anmeldungen.openDetail(r); }}
              empty={{ text: tx('Noch keine Anmeldungen — teile den Link zur Anmeldeseite.') }}
            />
          </>
        }
      />

      <HelferAnmeldungQr />
      {crud.surfaces}
    </div>
  );
}
