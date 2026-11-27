# API & Hooks

In addition to PocketBase's built-in REST and SSE Realtime APIs (`/api/collections/items/records`, `/api/collections/options/records`, `/api/realtime`, `/api/health`), ExpenseTracker registers custom Goja JS hooks in `pb_hooks/`.

---

## Record Hooks (`pb_hooks/items.pb.js`)
- `onRecordCreate` / `onRecordUpdate` on `items`: Parses space-separated arithmetic price strings into numeric totals using `pb_shared.js`.

---

## Custom HTTP Routes

### Installments (`pb_hooks/installments.pb.js`)
| Method & Path | Description |
| :--- | :--- |
| `POST /api/installments` | Atomically creates `N` (`2–120`) monthly installment records in a transaction, clamping end-of-month dates via `addMonthsClamped`. Supports `replaceItemId` to convert an existing item into installments. |
| `POST /api/installments/delete` | Deletes installment records by scope: `'single'`, `'remaining'`, or `'all'`. |

### Gemini AI (`pb_hooks/ai.pb.js` & `pb_hooks/ai_shared.js`)
| Method & Path | Description |
| :--- | :--- |
| `GET /api/ai/settings` | Returns current Gemini `model`, `prompt`, and masked `apiKey` status. |
| `POST /api/ai/settings` | Updates `apiKey` (or `clearApiKey: true`), `model`, and `prompt`. |
| `POST /api/ai/test` | Tests Gemini API connectivity using the provided or stored API key. |
| `POST /api/ai/analyze` | Sends an uploaded receipt image or payment text to Gemini and returns extracted `{ date, currency, kind, price, installment_months }` without persisting the source input. |

### Migration, Export & Reset
| File | Method & Path | Description |
| :--- | :--- | :--- |
| `pb_hooks/export.pb.js` | `GET /api/export-db` | Creates and streams a clean, checkpointed SQLite `.db` snapshot (`expenses_export_*.db` in temp). |
| `pb_hooks/migrate.pb.js` | `POST /api/migrate-legacy` | Imports records and harvests categories from a legacy SQLite database. |
| `pb_hooks/reset.pb.js` | `POST /api/reset-data` | Resets data with `mode: 'clear_items'` (keeps custom options) or `mode: 'reset_all'` (deletes items and restores `DEFAULT_FACTORY_OPTIONS`). |

---

## Shared Backend Modules
- `pb_hooks/pb_shared.js` — `localToday`, `parsePrice`, `parseStrictPrice`, `addMonthsClamped`, `DEFAULT_FACTORY_OPTIONS`, `DEFAULT_SEED_OPTIONS`, and `extractLegacySqliteData` (Python `sqlite3` helper).
- `pb_hooks/ai_shared.js` — `DEFAULT_MODEL`, `DEFAULT_PROMPT`, `getOrCreateAiSettings`, `serializeSettings`, and Gemini request/response helpers.
