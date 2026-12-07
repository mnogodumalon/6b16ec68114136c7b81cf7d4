/**
 * EntityCrud — pre-generated CRUD + overlay plumbing for the dashboard.
 * Compose it; NEVER re-roll dialog state, submit handlers, an overlay stack
 * or a RecordOverlayHost in the page — this file owns all of it.
 *
 * API at a glance:
 *   const data = useDashboardData();
 *   const crud = useEntityCrud(data, {
 *     // optional — the ONE semantic slot on the overlay: the record's next
 *     // workflow step. Return undefined for types without one.
 *     footer: (top) => top.type === 'schichten'
 *       ? { label: …, onClick: () => … }
 *       : undefined,
 *   });
 *
 *   `top.type` is the SAME camelCase key as `crud.<entity>` — one spelling
 *   per entity, everywhere in this API.
 *   …
 *   crud.schichten.openCreate({ …defaults })   // create dialog, prefilled — defaults are
 *                                       // shape-tolerant: bare lookup keys / record ids are fine
 *   crud.schichten.openEdit(record)            // edit dialog (recordId + defaults wired)
 *   crud.schichten.openDetail(record)          // record overlay — pass the RAW record,
 *                                       // enrichment is resolved inside
 *   crud.overlay                         // RecordOverlayStack<OverlayItem> for drills:
 *                                       // push / pop / replace / close
 *   crud.enriched.schichten              // the display-ready array for EVERY entity —
 *                                       // Enriched* where relations exist, the raw array
 *                                       // otherwise. Reuse these; never call enrich*()
 *                                       // in the page, and never guess which entity has
 *                                       // one: they all do.
 *   {crud.surfaces}                      // render ONCE at the end of the page JSX:
 *                                       // all entity dialogs + the overlay host
 *
 * Built in (do NOT re-implement): optimistic update + Rückgängig counter-write
 * on edit, fetchAll-on-error, edit-from-overlay, and per-entity overlay bodies
 * (RecordHeader + <{Entity}Details> with every relation reachable and the
 * contextual "+" prefilled; list-field back-references additionally get a
 * "choose existing" picker that links an EXISTING record — built in, do not
 * re-roll). Drag writes (onEventDrop/onCardMove) stay YOURS:
 * optimistic setter first, PATCH in background, undoToast with counter-write.
 *
 * Overlay content per entity (the host renders these — you never compose
 * Details blocks yourself):
 *   schichten: schichtart, beginn, ende, benoetigte_helfer, parkplaetze, beschreibung  ·  ← anmeldungen (list + contextual +)
 *   helfer: vorname, nachname, handy, email  ·  ← anmeldungen (list + contextual +)
 *   anmeldungen: schicht, fruehere_anmeldung, vorname, nachname, handy, email, parkplatz_benoetigt, status, …  ·  → schichten · → helfer
 */
import { useState, useMemo, type ReactNode } from 'react';
import type { Schichten, Helfer, Anmeldungen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { enrichAnmeldungen } from '@/lib/enrich';
import type { EnrichedAnmeldungen } from '@/types/enriched';
import { useDashboardData } from '@/hooks/useDashboardData';
import {
  useRecordOverlayStack, RecordOverlayHost, RecordHeader,
  type RecordOverlayStack,
} from '@/components/widgets/RecordView';
import { SchichtenDialog, type SchichtenDialogDefaults } from '@/components/dialogs/SchichtenDialog';
import { SchichtenDetails } from '@/components/details/SchichtenDetails';
import { HelferDialog, type HelferDialogDefaults } from '@/components/dialogs/HelferDialog';
import { HelferDetails } from '@/components/details/HelferDetails';
import { AnmeldungenDialog, type AnmeldungenDialogDefaults } from '@/components/dialogs/AnmeldungenDialog';
import { AnmeldungenDetails } from '@/components/details/AnmeldungenDetails';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { t, appLabel } from '@/i18n';
import { undoToast } from '@/lib/polish';
import { usePermissions } from '@/lib/permissions';
import { toast } from 'sonner';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import { displayNameOf, displayPart } from '@/lib/journey/rules';
import { formatDate } from '@/lib/formatters';

// The overlay union — one branch per entity, `record` typed the way the data
// flows: Enriched* where enrichment exists, the raw record type otherwise.
// The host resolves enrichment itself; pages pass raw records everywhere.
export type OverlayItem =
  | { type: 'schichten'; record: Schichten }
  | { type: 'helfer'; record: Helfer }
  | { type: 'anmeldungen'; record: EnrichedAnmeldungen };

/** The useDashboardData() return — pass it in, never re-fetch inside. */
export type EntityCrudData = ReturnType<typeof useDashboardData>;

export interface EntityCrudOptions {
  /** Per-type overlay footer — the record's next workflow step. */
  /** The action may return a sentence — the reason the step was NOT taken; the overlay shows it under the button. */
  footer?: (top: OverlayItem) => ReactNode | { label: ReactNode; onClick: () => void | string | Promise<void | string> } | undefined;
  placement?: 'side' | 'center';
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export interface EntityCrudApi<TRecord, TDefaults> {
  /** Open the create dialog, optionally prefilled (shape-tolerant defaults). */
  openCreate: (defaults?: TDefaults) => void;
  /** Open the edit dialog for a record (recordId + defaults are wired). */
  openEdit: (record: TRecord) => void;
  /** Open the record overlay (raw record is fine — enrichment resolved inside). */
  openDetail: (record: TRecord) => void;
  /** May the signed-in user create/change records of this list? (the
   *  platform's rights — show a „+ Neu“ only when true; openCreate/openEdit
   *  refuse with a notice otherwise). */
  canWrite: boolean;
}

export interface EntityCrud {
  /** The overlay stack for drills: push / pop / replace / close. */
  overlay: RecordOverlayStack<OverlayItem>;
  /** Render ONCE at the end of the page JSX — all dialogs + the overlay host. */
  surfaces: ReactNode;
  schichten: EntityCrudApi<Schichten, SchichtenDialogDefaults>;
  helfer: EntityCrudApi<Helfer, HelferDialogDefaults>;
  anmeldungen: EntityCrudApi<Anmeldungen, AnmeldungenDialogDefaults>;
  /** The display-ready array per entity: Enriched* where an enrich function
   *  exists, the raw array otherwise. One key per entity so no page has to
   *  know which is which. Reuse these; never re-enrich in the page. */
  enriched: { schichten: Schichten[]; helfer: Helfer[]; anmeldungen: EnrichedAnmeldungen[] };
}

export function useEntityCrud(data: EntityCrudData, options?: EntityCrudOptions): EntityCrud {
  const overlay = useRecordOverlayStack<OverlayItem>();
  // the platform's rights of the signed-in user (lib/permissions.ts) — unknown = allowed
  const perms = usePermissions();
  const refuse = () => { toast.error(t('perm_denied_title'), { description: t('perm_denied_desc') }); };
  const [schichtenDialog, setSchichtenDialog] = useState<{ defaults?: SchichtenDialogDefaults; editing?: Schichten } | null>(null);
  const [helferDialog, setHelferDialog] = useState<{ defaults?: HelferDialogDefaults; editing?: Helfer } | null>(null);
  const [anmeldungenDialog, setAnmeldungenDialog] = useState<{ defaults?: AnmeldungenDialogDefaults; editing?: Anmeldungen } | null>(null);
  const enrichedAnmeldungen = useMemo(() => enrichAnmeldungen(data.anmeldungen, { schichtenMap: data.schichtenMap, helferMap: data.helferMap }), [data.anmeldungen, data.schichtenMap, data.helferMap]);

  function detailSchichten(record: Schichten, push = false) {
    const item: OverlayItem = { type: 'schichten', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitSchichten(fields: Schichten['fields']) {
    const editing = schichtenDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setSchichten(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateSchichtenEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('schichten')} — ${t('crud_updated')}`, async () => {
        data.setSchichten(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateSchichtenEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('schichten', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createSchichtenEntry(fields);
      undoToast(`${appLabel('schichten')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('schichten', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailHelfer(record: Helfer, push = false) {
    const item: OverlayItem = { type: 'helfer', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitHelfer(fields: Helfer['fields']) {
    const editing = helferDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setHelfer(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateHelferEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('helfer')} — ${t('crud_updated')}`, async () => {
        data.setHelfer(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateHelferEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('helfer', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createHelferEntry(fields);
      undoToast(`${appLabel('helfer')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('helfer', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailAnmeldungen(record: Anmeldungen, push = false) {
    const rec = enrichedAnmeldungen.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'anmeldungen', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitAnmeldungen(fields: Anmeldungen['fields']) {
    const editing = anmeldungenDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setAnmeldungen(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateAnmeldungenEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('anmeldungen')} — ${t('crud_updated')}`, async () => {
        data.setAnmeldungen(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateAnmeldungenEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('anmeldungen', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createAnmeldungenEntry(fields);
      undoToast(`${appLabel('anmeldungen')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('anmeldungen', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  const surfaces = (
    <>
      <SchichtenDialog
        open={schichtenDialog !== null}
        onClose={() => setSchichtenDialog(null)}
        onSubmit={submitSchichten}
        defaultValues={schichtenDialog?.defaults}
        recordId={schichtenDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Schichten']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Schichten']}
      />
      <HelferDialog
        open={helferDialog !== null}
        onClose={() => setHelferDialog(null)}
        onSubmit={submitHelfer}
        defaultValues={helferDialog?.defaults}
        recordId={helferDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Helfer']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Helfer']}
      />
      <AnmeldungenDialog
        open={anmeldungenDialog !== null}
        onClose={() => setAnmeldungenDialog(null)}
        onSubmit={submitAnmeldungen}
        defaultValues={anmeldungenDialog?.defaults}
        recordId={anmeldungenDialog?.editing?.record_id}
        schichtenList={data.schichten}
        helferList={data.helfer}
        enablePhotoScan={AI_PHOTO_SCAN['Anmeldungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Anmeldungen']}
      />
      <RecordOverlayHost
        overlay={overlay}
        placement={options?.placement}
        size={options?.size}
        footer={options?.footer}
        render={(top) => {
          if (top.type === 'schichten') {
            return (
              <>
                <RecordHeader title={displayNameOf('schichten', top.record.fields as Record<string, unknown>) || appLabel('schichten')} subtitle={top.record.fields.beginn ? formatDate(top.record.fields.beginn) : undefined} />
                <SchichtenDetails
                  record={top.record}
                  anmeldungenList={data.anmeldungen}
                  onOpenAnmeldungen={(r) => detailAnmeldungen(r, true)}
                  onAddAnmeldungen={perms.canWrite('anmeldungen') ? () => setAnmeldungenDialog({ defaults: { schicht: createRecordUrl(APP_IDS.SCHICHTEN, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'helfer') {
            return (
              <>
                <RecordHeader title={displayNameOf('helfer', top.record.fields as Record<string, unknown>) || appLabel('helfer')} subtitle={undefined} />
                <HelferDetails
                  record={top.record}
                  anmeldungenList={data.anmeldungen}
                  onOpenAnmeldungen={(r) => detailAnmeldungen(r, true)}
                  onAddAnmeldungen={perms.canWrite('anmeldungen') ? () => setAnmeldungenDialog({ defaults: { fruehere_anmeldung: createRecordUrl(APP_IDS.HELFER, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'anmeldungen') {
            return (
              <>
                <RecordHeader title={displayNameOf('anmeldungen', top.record.fields as Record<string, unknown>) || appLabel('anmeldungen')} subtitle={top.record.fields.eintragungsdatum ? formatDate(top.record.fields.eintragungsdatum) : undefined} />
                <AnmeldungenDetails
                  record={top.record}
                  schichtenList={data.schichten}
                  onOpenSchichten={(r) => detailSchichten(r, true)}
                  helferList={data.helfer}
                  onOpenHelfer={(r) => detailHelfer(r, true)}
                />
              </>
            );
          }
          return null;
        }}
        canEdit={(top) => {
          if (top.type === 'schichten') return perms.canWrite('schichten');
          if (top.type === 'helfer') return perms.canWrite('helfer');
          if (top.type === 'anmeldungen') return perms.canWrite('anmeldungen');
          return true;
        }}
        onEdit={(top) => {
          overlay.close();
          if (top.type === 'schichten') setSchichtenDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'helfer') setHelferDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'anmeldungen') setAnmeldungenDialog({ editing: top.record, defaults: top.record.fields });
        }}
      />
    </>
  );

  return {
    overlay,
    surfaces,
    schichten: {
      openCreate: (defaults?: SchichtenDialogDefaults) => (perms.canWrite('schichten') ? setSchichtenDialog({ defaults }) : refuse()),
      openEdit: (record: Schichten) => (perms.canWrite('schichten') ? setSchichtenDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Schichten) => detailSchichten(record, false),
      canWrite: perms.canWrite('schichten'),
    },
    helfer: {
      openCreate: (defaults?: HelferDialogDefaults) => (perms.canWrite('helfer') ? setHelferDialog({ defaults }) : refuse()),
      openEdit: (record: Helfer) => (perms.canWrite('helfer') ? setHelferDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Helfer) => detailHelfer(record, false),
      canWrite: perms.canWrite('helfer'),
    },
    anmeldungen: {
      openCreate: (defaults?: AnmeldungenDialogDefaults) => (perms.canWrite('anmeldungen') ? setAnmeldungenDialog({ defaults }) : refuse()),
      openEdit: (record: Anmeldungen) => (perms.canWrite('anmeldungen') ? setAnmeldungenDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Anmeldungen) => detailAnmeldungen(record, false),
      canWrite: perms.canWrite('anmeldungen'),
    },
    enriched: { schichten: data.schichten, helfer: data.helfer, anmeldungen: enrichedAnmeldungen },
  };
}
