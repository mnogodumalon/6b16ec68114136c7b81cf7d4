/**
 * widgets/JoinQr.tsx — the plan's public pages as BOUND QR codes and links.
 *
 * @since 2026-11-26 (a QR view asked for its page by an entity the page has no link to and
 *        read „noch nicht veröffentlicht“ over a published page)
 *
 * GENERATED FROM THE PLAN — one component and one hook per public page, already tied to
 * its page. Place it; never name an entity or a slug, never call PublicPageQr or
 * usePublicPageLink yourself for a page listed here:
 *   <HelferAnmeldungQr size="34vh" />   → #/public/helfer-anmeldung (one link for everybody)
 * Every component takes the QR's own props (size, showLink, linkClassName …).
 */
import { PublicPageQr, usePublicPageLink, type PublicPageQrProps } from '@/components/widgets/PublicPageQr';

type QrProps = Omit<PublicPageQrProps, 'entity' | 'recordId' | 'page'>;
type ForRecord = QrProps & { recordId: string | null | undefined };

/** „helfer-anmeldung“ — one link for everybody — Helfer tragen sich ohne Login für eine Schicht ein: Schicht wählen, Name, Handy, E-Mail und ob sie einen Parkplatz am Platz brauchen. Die Seite zeigt je Schicht */
export function HelferAnmeldungQr(qr: QrProps) {
  return <PublicPageQr entity="" recordId={null} page="helfer-anmeldung" {...qr} />;
}
export function useHelferAnmeldungLink() {
  return usePublicPageLink('', null, 'helfer-anmeldung');
}
