import type { Helfer, Anmeldungen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { SatelliteSection } from '@/components/SatelliteSection';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf, displayPart } from '@/lib/journey/rules';

export interface HelferDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Helfer;
  /** 1:N „Anmeldungen" (fruehere_anmeldung): VOLLE Liste — der Block filtert auf diesen Record. */
  anmeldungenList: Anmeldungen[];
  /** Zeilen-Klick → overlay.push auf das Anmeldungen-Detail (nie der Edit-Dialog). */
  onOpenAnmeldungen: (record: Anmeldungen) => void;
  /** Kontextuelles „+": öffnet den Anmeldungen-Dialog mit diesem Record vorgesetzt. */
  onAddAnmeldungen?: () => void;
}

export function HelferDetails({
  record,
  anmeldungenList,
  onOpenAnmeldungen,
  onAddAnmeldungen,
}: HelferDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('helfer', 'vorname')} value={record.fields.vorname} format="text" />
        <RecordField label={fieldLabel('helfer', 'nachname')} value={record.fields.nachname} format="text" />
        <RecordField label={fieldLabel('helfer', 'handy')} value={record.fields.handy} format="text" />
        <RecordField label={fieldLabel('helfer', 'email')} value={record.fields.email} format="email" />
      </RecordSection>

      <SatelliteSection
        title={appLabel('anmeldungen')}
        items={anmeldungenList.filter(r => extractRecordId(r.fields.fruehere_anmeldung) === record.record_id)}
        map={r => ({ name: displayNameOf('anmeldungen', r.fields as Record<string, unknown>) || appLabel('anmeldungen'), meta: displayPart(r.fields.eintragungsdatum) })}
        onOpen={onOpenAnmeldungen}
        onAdd={onAddAnmeldungen}
        getKey={r => r.record_id}
      />

      <RecordAttachments appId={APP_IDS.HELFER} recordId={record.record_id} readOnly={!perms.canWrite('helfer')} />
    </>
  );
}
