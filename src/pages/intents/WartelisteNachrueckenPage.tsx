/**
 * Von der Warteliste nachrücken — 3-Schritt-Wizard.
 * Steps: 1) Anmeldung von der Warteliste wählen → 2) Prüfen, ob in der Schicht ein Platz frei ist → 3) Status auf „fest dabei“ setzen (Prüfen & bestätigen).
 * Reads: anmeldungen (Wartelisten-Pick, Zählung der festen Plätze), schichten (benötigte Helfer, über die Tür des Hooks).
 * Writes: anmeldungen (status = fest_dabei, über den Hook; Rückweg „Zurück auf die Warteliste“).
 * Composes: IntentWizardShell, EntitySelectStep, BudgetTracker, StepNav, SummaryStep, SuccessStep.
 */
import { useEffect, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { BudgetTracker } from '@/components/blocks/BudgetTracker';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import {
  fieldText, fieldNumber, fieldDate, fieldRef, fieldLookup,
  useRecordCount, combineFilters, refFilter,
} from '@/lib/journey';
import { useWartelisteNachrueckenFlow } from '@/lib/journey/flows/WartelisteNachruecken';
import { tx } from '@/i18n';

export default function WartelisteNachrueckenPage() {
  const FEST_FILTER = tx('r.v_status == \'fest_dabei\'');

  const [step, setStep] = useState(1);
  const schichtRef = useRef<string | null>(null);

  const flow = useWartelisteNachrueckenFlow({
    steps: { anmeldungen: 1 },
    items: {
      anmeldungen: (r, ctx) => {
        const since = fieldDate(r, 'eintragungsdatum');
        return {
          id: r.id,
          title: `${fieldText(r, 'vorname')} ${fieldText(r, 'nachname')}`.trim(),
          subtitle: ctx.ref('schicht'),
          stats: since ? [{ label: tx('Eingetragen'), value: format(parseISO(since), 'dd.MM.yyyy') }] : undefined,
        };
      },
    },
    check: async ({ port }) => {
      const id = schichtRef.current;
      if (!id) return null;
      const schicht = await port.get('schichten', id);
      const needed = schicht ? fieldNumber(schicht, 'benoetigte_helfer') : null;
      if (needed == null) return null;
      const fest = await port.count('anmeldungen', { filter: combineFilters(refFilter('schicht', id), FEST_FILTER) });
      if (fest != null && fest >= needed) return tx('Die Schicht ist voll, die Anmeldung kommt auf die Warteliste.');
      return null;
    },
  });

  const pick = flow.pick('anmeldungen');
  const record = pick.selectedId ? flow.picks.anmeldungen.recordOf(pick.selectedId) : undefined;
  const schichtId = record ? fieldRef(record, 'schicht') : null;
  schichtRef.current = schichtId;

  const [needed, setNeeded] = useState<number | null>(null);
  const [shiftName, setShiftName] = useState<string>('');
  useEffect(() => {
    let alive = true;
    setNeeded(null);
    setShiftName('');
    if (!schichtId) return;
    flow.port.get('schichten', schichtId).then(s => {
      if (!alive || !s) return;
      setNeeded(fieldNumber(s, 'benoetigte_helfer'));
      setShiftName(fieldText(s, 'beschreibung'));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schichtId]);

  const festCount = useRecordCount(flow.port, 'anmeldungen', {
    filter: schichtId ? combineFilters(refFilter('schicht', schichtId), FEST_FILTER) : undefined,
    where: r => fieldRef(r, 'schicht') === schichtId && fieldLookup(r, 'status')?.key === 'fest_dabei',
    enabled: Boolean(schichtId),
  });

  const fest = festCount.count;
  const free = needed != null && fest != null ? needed - fest : null;
  const personName = record ? `${fieldText(record, 'vorname')} ${fieldText(record, 'nachname')}`.trim() : '';

  return (
    <IntentWizardShell
      title={tx('Von der Warteliste nachrücken')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Eine Person von der Warteliste fest in die Schicht übernehmen.'),
        needs: [tx('Name der Person auf der Warteliste')],
      }}
    >
      <WizardStep label={tx('Anmeldung')} description={tx('Wer soll von der Warteliste nachrücken?')}>
        <EntitySelectStep
          {...flow.picks.anmeldungen.select}
          {...pick}
          avatar="initials"
          searchPlaceholder={tx('Name suchen …')}
          emptyText={tx('Niemand steht auf der Warteliste.')}
        />
      </WizardStep>

      <WizardStep
        label={tx('Platz prüfen')}
        description={tx('Ist in der Schicht noch ein Platz frei?')}
        needs={['anmeldungen']}
      >
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-4 overflow-hidden">
            <p className="text-sm text-muted-foreground">{tx('Nachrücken soll')}</p>
            <p className="font-medium text-foreground truncate">{personName}</p>
            {shiftName && <p className="text-sm text-muted-foreground truncate">{shiftName}</p>}
          </div>
          {needed != null && fest != null ? (
            <>
              <BudgetTracker
                format="count"
                unit={tx('Plätze')}
                budget={needed}
                booked={fest}
                label={tx('Besetzung der Schicht')}
              />
              {free != null && free <= 0 ? (
                <p className="text-sm text-destructive">
                  {tx('Die Schicht ist voll, die Anmeldung kommt auf die Warteliste.')}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {tx`Es ${free === 1 ? 'ist' : 'sind'} noch ${free} Platz frei — die Person kann nachrücken.`}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{tx('Belegung wird geladen …')}</p>
          )}
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => {
              if (free == null) return tx('Die Belegung ist noch nicht bekannt.');
              if (free <= 0) return tx('Die Schicht ist voll, die Anmeldung kommt auf die Warteliste.');
              return flow.validateStep(2);
            }}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[{ key: 'neuer-status', label: tx('Neuer Status'), value: tx('Fest dabei') }]}
            whatHappensNext={tx('Die Person ist danach fest für die Schicht eingeplant.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          actions={{ copy: false, print: false }}
          next={[
            { label: tx('Helfer vor Ort anmelden'), href: '#/intents/anmeldung-erfassen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
          whatHappensNext={tx('Die Anmeldung steht jetzt auf „fest dabei“.')}
        />
      )}
    </IntentWizardShell>
  );
}
