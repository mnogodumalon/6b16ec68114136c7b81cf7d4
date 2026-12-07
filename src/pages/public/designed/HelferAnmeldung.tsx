// Generated from the plan — the page „helfer-anmeldung“: its workings are the hook, its look the block list.
import { DesignedPage, type BlockDrawers } from '@/components/public/DesignedPage';
import { DesignedEntry } from '@/components/public/DesignedEntry';
import { PAGE_BLOCKS } from '@/config/designs';
import { useHelferAnmeldungPage } from '@/lib/journey/pages/HelferAnmeldung';

// the drawers of the block types this page has — nothing else is loaded with it
const DRAW = { entry: DesignedEntry } as unknown as BlockDrawers;

export default function HelferAnmeldung() {
  return <DesignedPage slug="helfer-anmeldung" blocks={PAGE_BLOCKS['helfer-anmeldung']} page={useHelferAnmeldungPage()} draw={DRAW} />;
}
