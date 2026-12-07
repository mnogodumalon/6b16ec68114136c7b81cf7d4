/**
 * pages — the plan's DESIGNED public pages as data: ONE spec per page (`orchestrator/pagespec.py`), generated
 * from plan + structure. Its parts are in the plural (sources with their role, creates, selections,
 * counters, previews, extras); `src/config/entries.ts` and `src/config/lists.ts` are VIEWS of it.
 */
import type { PageSpec } from '@/lib/journey/pageSpec';

/** slug → the page's spec. Empty when the plan has no designed page shape. */
export const PAGES: Record<string, PageSpec> = {
  "helfer-anmeldung": {
    "slug": "helfer-anmeldung",
    "shape": "entry",
    "frame": {
      "link": null
    },
    "sources": [
      {
        "role": "subject",
        "entity": "schichten",
        "parentRef": null,
        "mode": "all",
        "conditions": [],
        "maxRecords": null,
        "title": "schichtart",
        "body": [
          "beginn",
          "ende",
          "benoetigte_helfer",
          "parkplaetze"
        ],
        "scopedByDoor": false
      }
    ],
    "creates": [
      {
        "role": "main",
        "entity": "anmeldungen",
        "fields": [
          {
            "key": "vorname",
            "required": true
          },
          {
            "key": "nachname",
            "required": true
          },
          {
            "key": "handy",
            "required": true
          },
          {
            "key": "email",
            "required": true
          },
          {
            "key": "parkplatz_benoetigt",
            "required": false
          },
          {
            "key": "hinweis",
            "required": false
          }
        ],
        "systemFields": [],
        "deviceFields": [],
        "keyField": "anmeldekennung",
        "linkRef": null,
        "shownRef": "schicht"
      }
    ],
    "selections": [
      {
        "kind": "one",
        "field": "schicht",
        "source": "schichten"
      }
    ],
    "counters": [],
    "previews": [],
    "extras": [],
    "reads": {
      "schichten": [
        "benoetigte_helfer"
      ]
    },
    "choices": [
      {
        "id": "stock_sufficient_helfer_seite",
        "on": {
          "part": "main",
          "field": "schicht"
        },
        "source": {
          "kind": "shown"
        },
        "taken": {
          "entity": "anmeldungen",
          "per": "schicht",
          "keys": [],
          "free": null,
          "skip": {
            "field": "status",
            "value": "warteliste"
          }
        },
        "max": {
          "each": null,
          "stock": {
            "field": "benoetigte_helfer",
            "mode": "count",
            "quantity": null,
            "waitlist": {
              "field": "status",
              "value": "warteliste"
            }
          },
          "perSend": null
        }
      }
    ]
  }
};
