/**
 * Helfer vor Ort anmelden — 5-Schritt-Wizard.
 * Steps: 1) Schicht wählen (freie Plätze & Parkplätze) → 2) Frühere Anmeldung übernehmen →
 * 3) Parkplatz-Lage → 4) Hinweis bei zweiter Schicht am selben Tag → 5) Übersicht (fest dabei / Warteliste) & absenden.
 * Reads: schichten, helfer, anmeldungen (Zähler, Prüfungen). Writes: anmeldungen (über den Flow-Hook).
 * Composes: IntentWizardShell, EntitySelectStep, BudgetTracker, StepNav, SummaryStep, SuccessStep.
 */
import { useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IconAlertTriangle, IconParking } from '@tabler/icons-react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { BudgetTracker } from '@/components/blocks/BudgetTracker';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import {
  combineFilters, fieldDate, fieldLookup, fieldNumber, fieldRef, fieldText, refFilter,
  useLiveList, useRecordCount,
} from '@/lib/journey';
import { useAnmeldungErfassenFlow } from '@/lib/journey/flows/AnmeldungErfassen';
import { tx } from '@/i18n';

function when(iso: string | null): string {
  if (!iso) return '';
  try {
    return format(parseISO(iso), 'dd.MM.yyyy HH:mm');
  } catch {
    return iso;
  }
}

export default function AnmeldungErfassenPage() {
  const [step, setStep] = useState(1);
  const ctxRef = useRef<{ email: string; schichtId: string }>({ email: '', schichtId: '' });

  const flow = useAnmeldungErfassenFlow({
    steps: { schicht: 1, fruehere_anmeldung: 2 },
    items: {
      schicht: r => ({
        id: r.id,
        title: `${fieldLookup(r, 'schichtart')?.label ?? ''} · ${when(fieldDate(r, 'beginn'))}`,
        subtitle: tx`bis ${when(fieldDate(r, 'ende'))} · ${fieldNumber(r, 'benoetigte_helfer') ?? 0} Helfer gesucht`,
      }),
      fruehere_anmeldung: r => ({
        id: r.id,
        title: `${fieldText(r, 'vorname')} ${fieldText(r, 'nachname')}`.trim(),
        subtitle: `${fieldText(r, 'handy')} · ${fieldText(r, 'email')}`,
      }),
    },
    check: async ({ port }) => {
      const { email, schichtId } = ctxRef.current;
      if (!email || !schichtId) return null;
      const list = await port.list('anmeldungen', { filter: refFilter('schicht', schichtId) });
      const dup = list.some(a => fieldText(a, 'email').trim().toLowerCase() === email.trim().toLowerCase());
      return dup ? tx('Diese E-Mail-Adresse ist für diese Schicht schon angemeldet.') : null;
    },
  });

  const form = flow.forms.anmeldungen;
  const schichtId = (form.get('schicht') as string | null) ?? '';
  const helferId = (form.get('fruehere_anmeldung') as string | null) ?? '';
  const schicht = schichtId ? flow.picks.schicht.recordOf(schichtId) : undefined;
  const helfer = helferId ? flow.picks.fruehere_anmeldung.recordOf(helferId) : undefined;
  const email = helfer ? fieldText(helfer, 'email') : '';
  ctxRef.current = { email, schichtId };

  const benoetigt = schicht ? fieldNumber(schicht, 'benoetigte_helfer') ?? 0 : 0;
  const parkplaetze = schicht ? fieldNumber(schicht, 'parkplaetze') ?? 0 : 0;

  const fest = useRecordCount(flow.port, 'anmeldungen', {
    filter: schichtId ? combineFilters(refFilter('schicht', schichtId), tx('r.v_status == \'fest_dabei\'')) : undefined,
    where: a => fieldRef(a, 'schicht') === schichtId && fieldLookup(a, 'status')?.key === 'fest_dabei',
    enabled: Boolean(schichtId),
  });
  const parkBelegt = useRecordCount(flow.port, 'anmeldungen', {
    filter: schichtId ? combineFilters(refFilter('schicht', schichtId), tx('r.v_parkplatz_zugeteilt == True')) : undefined,
    where: a => fieldRef(a, 'schicht') === schichtId && a.fields.parkplatz_zugeteilt === true,
    enabled: Boolean(schichtId),
  });

  const meine = useLiveList(flow.port, 'anmeldungen', {
    intervalMs: 0,
    enabled: Boolean(email),
    list: { filter: `r.v_email == '${email.replace(/['\\]/g, '')}'` },
  });
  const alleSchichten = useLiveList(flow.port, 'schichten', { intervalMs: 0, enabled: Boolean(email) });

  const tag = (iso: string | null) => (iso ? iso.slice(0, 10) : '');
  const conflicts = !schicht || !email
    ? []
    : meine.records
        .filter(a => fieldText(a, 'email').trim().toLowerCase() === email.trim().toLowerCase())
        .map(a => fieldRef(a, 'schicht'))
        .filter((id): id is string => Boolean(id) && id !== schichtId)
        .map(id => alleSchichten.records.find(s => s.id === id))
        .filter(s => s && tag(fieldDate(s, 'beginn')) === tag(fieldDate(schicht, 'beginn')));

  const voll = fest.count !== null && benoetigt > 0 && fest.count >= benoetigt;
  const statusText = !schicht
    ? '—'
    : fest.count === null
      ? tx('Wird beim Speichern geprüft')
      : voll
        ? tx('Warteliste — die Schicht ist voll')
        : tx('Fest dabei');
  const parkFrei = Math.max(0, parkplaetze - (parkBelegt.count ?? 0));

  const capacity = schicht ? (
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <BudgetTracker format="count" unit={tx('Plätze')} budget={benoetigt} booked={fest.count ?? 0} label={tx('Helfer in dieser Schicht')} />
      <BudgetTracker format="count" unit={tx('Parkplätze')} budget={parkplaetze} booked={parkBelegt.count ?? 0} label={tx('Parkplätze am Platz')} />
    </div>
  ) : null;

  return (
    <IntentWizardShell
      title={tx('Helfer vor Ort anmelden')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Trage einen Helfer direkt auf dem Festplatz für eine Schicht ein.'),
        needs: [tx('Die Schicht'), tx('Name des Helfers, falls schon früher dabei')],
      }}
    >
      <WizardStep label={tx('Schicht')} description={tx('Für welche Schicht soll sich die Person eintragen?')}>
        <EntitySelectStep {...flow.picks.schicht.select} {...flow.pick('schicht')} avatar="none" searchPlaceholder={tx('Schicht suchen …')} />
        {capacity}
        <StepNav hideBack onNext={() => flow.validateStep(1)} nextStepLabel={tx('Frühere Anmeldung')} />
      </WizardStep>

      <WizardStep label={tx('Helfer')} description={tx('Wer schon geholfen hat, wird aus früheren Helfern übernommen.')}>
        <EntitySelectStep {...flow.picks.fruehere_anmeldung.select} {...flow.pick('fruehere_anmeldung')} avatar="initials" searchPlaceholder={tx('Name oder E-Mail …')} />
        <StepNav onBack={() => setStep(1)} onNext={() => flow.validateStep(2)} nextStepLabel={tx('Parkplatz')} />
      </WizardStep>

      <WizardStep label={tx('Parkplatz')} description={tx('So sieht es mit Parkplätzen in dieser Schicht aus.')} needs={['schicht']}>
        <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
          <IconParking size={24} className="shrink-0 text-muted-foreground" />
          <p className="min-w-0 text-sm">
            {parkplaetze <= 0
              ? tx('Für diese Schicht gibt es keine Parkplätze direkt am Platz.')
              : parkFrei > 0
                ? tx`Noch ${parkFrei} von ${parkplaetze} Parkplätzen frei. Die Zuteilung erfolgt automatisch beim Speichern.`
                : tx('Alle Parkplätze sind vergeben — ein Parkplatz kann nicht mehr zugeteilt werden.')}
          </p>
        </div>
        {capacity}
        <StepNav onBack={() => setStep(2)} nextStepLabel={tx('Hinweise')} />
      </WizardStep>

      <WizardStep label={tx('Hinweis')} description={tx('Wir prüfen, ob die Person am selben Tag schon eingeteilt ist.')} needs={['schicht']}>
        {conflicts.length > 0 ? (
          <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-100 p-4 text-amber-800">
            <IconAlertTriangle size={22} className="shrink-0" />
            <div className="min-w-0 text-sm">
              <p className="font-medium">{tx('Diese Person hat am selben Tag schon eine andere Schicht.')}</p>
              <ul className="mt-1 list-disc pl-5">
                {conflicts.map(s => s && (
                  <li key={s.id}>{`${fieldLookup(s, 'schichtart')?.label ?? ''} · ${when(fieldDate(s, 'beginn'))} – ${when(fieldDate(s, 'ende'))}`}</li>
                ))}
              </ul>
              <p className="mt-1">{tx('Eintragen ist trotzdem möglich.')}</p>
            </div>
          </div>
        ) : (
          <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            {email
              ? tx('Keine weitere Schicht am selben Tag gefunden.')
              : tx('Ohne übernommene frühere Anmeldung kann nicht geprüft werden, ob es eine zweite Schicht am selben Tag gibt.')}
          </p>
        )}
        <StepNav onBack={() => setStep(3)} nextStepLabel={tx('Prüfen')} />
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[
              { key: 'status-vorschau', label: tx('Status'), value: statusText },
              ...(conflicts.length > 0
                ? [{ key: 'hinweis-vorschau', label: tx('Hinweis'), value: tx('Schon eine andere Schicht am selben Tag') }]
                : []),
            ]}
            whatHappensNext={tx('Status und Parkplatz werden beim Speichern automatisch zugeteilt.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          submit={flow.submit}
          facts={[
            { label: tx('Status'), value: fieldLookup(flow.submit.result.primary, 'status')?.label ?? '—' },
            {
              label: tx('Parkplatz zugeteilt'),
              value: flow.submit.result.primary.fields.parkplatz_zugeteilt === true ? tx('Ja') : tx('Nein'),
            },
          ]}
          next={[
            { label: tx('Von der Warteliste nachrücken'), href: '#/intents/warteliste-nachruecken' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
