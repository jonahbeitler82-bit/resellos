# ResellOS

**Self-hosted open-source workbench for secondhand fashion resellers.**

ResellOS gives independent European secondhand sellers full control over their inventory, margins, deal evaluation, listings, parcel tracking, and accounting — with zero subscription fees, zero usage caps, and local-first SQLite storage.

## Why ResellOS?

Independent resellers on marketplaces like Vinted are mostly limited to closed-source, SaaS-only tools that enforce usage caps, store financial history on proprietary clouds, and lack EU-specific compliance tracking (such as DAC7 reporting thresholds). ResellOS replaces those silos with a single self-hosted stack you own and control.

## Features

- **Analytics & EU DAC7 Tracker** — Revenue, expenses, net profit, monthly goal gauge, category & price-tier insights, and annual EU DAC7 reporting-threshold monitoring (30 sales / €2,000 turnover).
- **Full-Lifecycle Inventory** — Track items across `Purchased` → `Arrived` → `Listed` → `Sold` with photo galleries, SKUs, automatic marketplace fee calculation (`€0.70 + 5%`), and real-time profit & margin computation.
- **AI-Assisted Buy Advisor** — Evaluate deals (`Buy` / `Negotiate` / `Skip`) using editable regional price benchmarks (84 built-in European secondhand fashion benchmarks) plus optional vision/LLM analysis via Google Gemini, OpenAI, OpenRouter, or self-hosted Ollama.
- **Listing Generator & Relister** — Generate bilingual (DE/EN) SEO titles, clean descriptions, and hashtags, with a safe 3-step relisting workflow (create new listing → verify online → remove old listing) and dry-run mode.
- **Parcel & Shipment Tracking** — Track incoming purchases and outgoing sales with carrier links and delivery status updates.
- **Accounting & Exports** — Itemized ledger view (`Purchase → Sale → Net Profit`), receipt tracking, multi-sheet Excel (`.xlsx`), UTF-8 CSV, and full JSON database backups.
- **Multi-Platform Clients** — Responsive PWA (React + TypeScript), Manifest V3 extensions for Chrome and Safari (macOS & iOS), and a native SwiftUI iOS client.

## Architecture

```text
resellos/
├── server/                 # Node.js 22 + Express 5 + built-in node:sqlite API
├── web/                    # React 19 + TypeScript + Tailwind CSS v4 + Recharts PWA
├── extension/              # Chrome Manifest V3 extension (side panel + page bar)
├── safari-extension-src/   # Safari Web Extension source (macOS & iOS)
├── ios/                    # Native SwiftUI iOS app + embedded Safari Web Extension
└── colab-gpu/              # Optional Google Colab helper for Ollama / ComfyUI
```

## Quick Start

### Option 1: Node.js (Recommended for local dev)

Requires **Node.js 22.5+** (uses Node's built-in `node:sqlite`, no native compilation required).

```bash
# 1. Install backend and frontend dependencies
npm install
npm --prefix web install

# 2. Build the web app
npm run build

# 3. Start the server
npm start
```

Open [http://localhost:3847](http://localhost:3847). On first launch, ResellOS creates a local SQLite database in `./data/reseller.db` with sample items so you can explore every view immediately (clearable anytime under **Settings**).

### Option 2: Docker Compose

```bash
docker compose up -d --build
```

Data persists in `./data`.

### Development Mode (Hot Reload)

Run backend and Vite dev server in two terminals:

```bash
npm run dev:server
npm run dev:web
```

## Browser Extensions

### Chrome / Chromium (Manifest V3)
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. By default, the extension connects to `http://localhost:3847`. You can point it to a custom self-hosted URL via extension storage (`resellos_server_url`).

### Safari (macOS & iOS)
Use `safari-extension-src/` with Xcode's `safari-web-extension-converter` or integrate it with the SwiftUI sources in `ios/ResellOS/`.

## Configuration

Copy `.env.example` to `.env` to customize:

- `PORT` — HTTP port (default `3847`)
- `DATA_DIR` — Directory for `reseller.db` and uploaded images (default `./data`)
- `APP_ORIGIN` — Origin URL sent to optional external AI APIs (default `http://localhost:3847`)

Optional AI providers (Gemini, OpenAI, OpenRouter, Ollama, or ComfyUI) can be configured directly inside the web UI under **Settings**. Without an API key, ResellOS runs completely offline using its local parser and editable benchmark table.

## Roadmap

- Automated unit & integration test suite for margin, marketplace fee, and DAC7 calculations
- Multi-marketplace fee profiles (Vinted, Depop, eBay, Vestiaire Collective)
- Extension options UI for one-click custom server URL & reverse-proxy authentication
- Automated backup scheduling and encrypted exports
- Expanded localization and contributor documentation

## Contributing

Contributions, bug reports, and feature ideas are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## License

Released under the [MIT License](LICENSE).

## Disclaimer

ResellOS is an independent, self-hosted open-source project and is not affiliated with, endorsed by, or sponsored by Vinted or any other secondhand marketplace. All product names, logos, and trademarks are the property of their respective owners.

