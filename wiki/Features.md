# Features

## Core Expense Tracking
- **Multi-Currency Support**: Track expenses across currencies (`Korea`, `USA`, `Japan`, `Europe`, or any custom currency option) with per-currency totals and chart breakdowns.
- **Smart Arithmetic Price Entry**: Enter space-separated numbers (e.g., `12000 4500 3000`) in price fields; both the frontend and backend (`pb_hooks/items.pb.js`) automatically sum them (`19500`).
- **Installments (`할부`)**: Split a purchase into `2–120` monthly records atomically via `POST /api/installments`, with automatic month clamping (`addMonthsClamped`) and scoped deletion (`single`, `remaining`, or `all`).
- **Realtime Multi-Device Sync**: Built-in PocketBase Server-Sent Events (SSE) keep MacBook, iPad, and iPhone views synchronized without manual refreshes.

## AI Receipt & Text Extraction (Gemini)
- **Unified Add Dialog**: Switch between **Manual** and **AI** tabs inside `<expense-add>`.
- **Image & Text Input**: Upload/paste a receipt image or paste card/payment SMS text; `POST /api/ai/analyze` extracts `date`, `currency`, `kind`, `price`, and `installment_months` as structured JSON.
- **Privacy-First**: Uploaded images and raw text are analyzed in-memory and are **not persisted** in PocketBase storage (removed in migration `1794200000_remove_ai_inputs_storage.js`).
- **Configurable**: Configure Gemini API Key, model (default `gemini-3.5-flash-lite`), and custom prompt in **Settings**, with a built-in connection test (`POST /api/ai/test`).

## Analytics & Search
- **Daily Category Spending Chart (`<expense-stats>`)**: Collapsible chronological stacked daily bar chart grouped by currency, with multi-select category pills (and long-press isolation) synced live to the expense list.
- **Month & Period Navigator (`<expense-search>`)**: One-click month cycling, quick presets (`This Month`, `Last Month`, `All`), and Spotlight-style filtering.

## Adaptive UI & PWA
- **Desktop & Mobile Layouts**: Sortable data table on desktop; touch-friendly cards and bottom sheets on mobile/tablet with iOS safe-area support.
- **Themes**: Supports `dark`, `light`, and `system` (`prefers-color-scheme`) preferences saved in `localStorage`.
- **Offline PWA**: Installable via Safari "Add to Home Screen" or Chromium PWA install, backed by `public/manifest.json` and `public/sw.js`.
