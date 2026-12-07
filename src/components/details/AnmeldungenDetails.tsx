import type { Anmeldungen, Schichten, Helfer } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf } from '@/lib/journey/rules';

export interface AnmeldungenDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Anmeldungen;
  /** N:1-Ziel „Schichten": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  schichtenList: Schichten[];
  /** Klick auf die Schichten-Relation → overlay.push auf dessen Detail. */
  onOpenSchichten?: (record: Schichten) => void;
  /** N:1-Ziel „Helfer": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  helferList: Helfer[];
  /** Klick auf die Helfer-Relation → overlay.push auf dessen Detail. */
  onOpenHelfer?: (record: Helfer) => void;
}

export function AnmeldungenDetails({
  record,
  schichtenList,
  onOpenSchichten,
  helferList,
  onOpenHelfer,
}: AnmeldungenDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  const schichtTarget = schichtenList.find(r => r.record_id === extractRecordId(record.fields.schicht));
  const fruehere_anmeldungTarget = helferList.find(r => r.record_id === extractRecordId(record.fields.fruehere_anmeldung));
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('anmeldungen', 'vorname')} value={record.fields.vorname} format="text" />
        <RecordField label={fieldLabel('anmeldungen', 'nachname')} value={record.fields.nachname} format="text" />
        <RecordField label={fieldLabel('anmeldungen', 'handy')} value={record.fields.handy} format="text" />
        <RecordField label={fieldLabel('anmeldungen', 'email')} value={record.fields.email} format="email" />
        <RecordField label={fieldLabel('anmeldungen', 'parkplatz_benoetigt')} value={record.fields.parkplatz_benoetigt} format="bool" />
        <RecordField label={fieldLabel('anmeldungen', 'status')} value={record.fields.status} format="pill" />
        <RecordField label={fieldLabel('anmeldungen', 'parkplatz_zugeteilt')} value={record.fields.parkplatz_zugeteilt} format="bool" />
        <RecordField label={fieldLabel('anmeldungen', 'hinweis')} value={record.fields.hinweis} format="longtext" className="md:col-span-2" />
        <RecordField label={fieldLabel('anmeldungen', 'anmeldekennung')} value={record.fields.anmeldekennung} format="text" />
        <RecordField label={fieldLabel('anmeldungen', 'eintragungsdatum')} value={record.fields.eintragungsdatum} format="datetime" />
      </RecordSection>

      {/* N:1 — verknüpfte Records: IMMER klickbar, nie eine Text-Sackgasse. */}
      <RecordSection title={t('relations')} cols={2}>
        <RecordRelation
          label={fieldLabel('anmeldungen', 'schicht')}
          name={schichtTarget ? (displayNameOf('schichten', schichtTarget.fields as Record<string, unknown>) || '—') : '—'}
          meta={undefined}
          onClick={schichtTarget && onOpenSchichten ? () => onOpenSchichten!(schichtTarget!) : undefined}
        />
        <RecordRelation
          label={fieldLabel('anmeldungen', 'fruehere_anmeldung')}
          name={fruehere_anmeldungTarget ? (displayNameOf('helfer', fruehere_anmeldungTarget.fields as Record<string, unknown>) || '—') : '—'}
          meta={[fruehere_anmeldungTarget?.fields.handy, fruehere_anmeldungTarget?.fields.email].filter(Boolean).join(' · ') || undefined}
          onClick={fruehere_anmeldungTarget && onOpenHelfer ? () => onOpenHelfer!(fruehere_anmeldungTarget!) : undefined}
        />
      </RecordSection>

      <RecordAttachments appId={APP_IDS.ANMELDUNGEN} recordId={record.record_id} readOnly={!perms.canWrite('anmeldungen')} />
    </>
  );
}
