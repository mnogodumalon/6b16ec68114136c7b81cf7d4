// Auto-generated. Per-entity form-enhancements config for "Anmeldungen".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: ["schicht", {"row": ["vorname", "nachname"]}, "handy", "email", "status", {"row": ["parkplatz_benoetigt", "parkplatz_zugeteilt"], "cols": "1fr 1fr"}, "fruehere_anmeldung", "anmeldekennung", "eintragungsdatum", "hinweis"],
  defaults: {},
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
