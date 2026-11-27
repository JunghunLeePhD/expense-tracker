# Database & Migrations

PocketBase stores all application data in SQLite at `pb_data/data.db` and automatically runs migrations in `pb_migrations/` on startup.

---

## Collections

### 1. `items`
Stores individual expense records (and linked installment entries).

| Field | Type | Notes |
| :--- | :--- | :--- |
| `currency` | `text` | Currency/region option (e.g., `Korea`, `USA`, `Japan`, `Europe`) |
| `country` | `text` | Legacy alias kept in sync with `currency` |
| `date` | `text` | `YYYY-MM-DD` |
| `kind` | `text` | Expense category (e.g., `Food`, `Living`, `Transport`) |
| `method` | `text` | Payment method (e.g., `Card`, `Cash`, `Transfer`) |
| `owner` | `text` | Family member (e.g., `Dad`, `Mom`, `Family`, `User`) |
| `price` | `number` | Numeric amount (space-separated math is summed by hooks) |
| `memo` | `text` | Description / notes |
| `installment_group` | `text` | Shared group ID for installment records |
| `installment_index` | `number` | 1-based installment month index |
| `installment_total` | `number` | Total installment months |
| `installment_total_price` | `number` | Original total purchase price |

### 2. `options`
Stores selectable category values (`category`, `option`) with open access rules (`""`).
Default seeded categories:
- **Currency**: `Korea`, `USA`, `Japan`, `Europe`
- **Kind**: `Food`, `Living`, `Transport`, `Shopping`, `Utility`, `Medical`, `Etc`
- **Method**: `Card`, `Cash`, `Transfer`
- **Owner**: `Dad`, `Mom`, `Family`, `User`

### 3. `ai_settings`
Stores Gemini AI configuration (`listRule`/`viewRule`/`createRule`/`updateRule`/`deleteRule` all `null` — accessed via custom `/api/ai/settings` hook).

| Field | Type | Notes |
| :--- | :--- | :--- |
| `key` | `text` (required, unique) | Setting key (`"gemini"`) |
| `api_key` | `text` | Gemini API key (masked when returned by `GET /api/ai/settings`) |
| `model` | `text` | Model name (default: `gemini-3.5-flash-lite`) |
| `prompt` | `text` | Extraction prompt template |

---

## Migration History (`pb_migrations/`)

| Migration File | Purpose |
| :--- | :--- |
| `1793903443_init_schema.js` | Creates `items` and `options` collections and seeds default options |
| `1793963000_country_to_currency.js` | Migrates `country` field/category to `currency` |
| `1794000000_add_installment_fields.js` | Adds `installment_group`, `installment_index`, `installment_total`, `installment_total_price` to `items` |
| `1794010000_add_indexes.js` | Adds database indexes for query performance |
| `1794100000_add_ai_collections_and_fields.js` | Creates `ai_settings` (with `gemini` defaults) and `ai_inputs` |
| `1794200000_remove_ai_inputs_storage.js` | Removes `ai_inputs` collection and `items.ai_input` / `items.ai_source_type` so AI inputs are never persisted |
