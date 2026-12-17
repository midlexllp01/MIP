# Midlex Internship Programme — Individual Intern Assessment Report Card

Interactive web application branded with the official **Midlex (Litigation | Mediation | Consultation)** logo and Deep Forest Green & Metallic Gold theme for creating, scoring, endorsing, managing, syncing to **Google Sheets**, and exporting official **Midlex Internship Programme Individual Intern Assessment Report Cards (Cohort Two, 2026 — "Learn. Grow. Impact.")**.

## Key Features
- **Official Midlex Branding Built In**:
  - Pre-loaded with `assets/midlex-logo.png` and Midlex Deep Forest Green (`#0B4F24`) & Gold (`#C99B32`) styling across the app, live A4 preview, print view, and exported PDFs (plus custom logo upload & Official Monochrome B&W toggle).
- **Google Sheets Live Database (Master Table + Per-Individual Report Card Tabs)**:
  - Ready-to-deploy Google Apps Script backend in [`google-apps-script/Code.gs`](./google-apps-script/Code.gs).
  - Maintains a master **`Cohort_Database`** sheet (one row per intern) **and** automatically creates/updates an **individual formatted Report Card worksheet tab for each intern** (with live Google Sheets `=SUM()` and rating `=IF()` formulas and clickable hyperlinks from the master database).
  - Real-time debounced auto-sync with automatic browser `localStorage` offline fallback, plus **Pull from Google Sheets**, **Push All Local to Sheets**, and per-intern **Sheet ↗** quick links.
- **Full Official Report Card Coverage (Sections A–F)**:
  - **Section A:** Intern's Details
  - **Section B:** 9-criterion Performance Scorecard (`/10` and `/15`, total `/100`) with synchronized sliders and inputs
  - **Section C:** Supervisor's Comments (all 4 prompts + optional score-based draft starter)
  - **Section D:** Automatic Final Performance Rating mapping (`Outstanding` 90–100 through `Needs Improvement` Below 50)
  - **Section E:** Supervisor's Recommendation checkboxes
  - **Section F:** Approval & Certification (fixed `"intern's"` typo, Supervisor & Coordinator sign-off blocks with 4 signature modes: **Wet Ink**, **Typed Cursive**, **Freehand Draw**, or **Upload Image**)
- **Clean 2-Page Print & Vector PDF Export**:
  - **Download PDF:** Built-in zero-dependency `PDF 1.4` generator embedding the official Midlex logo & signatures with zero split sections and zero trailing blank page.
  - **Print / Save PDF:** Matching `@media print` A4 stylesheet.
  - **Blank Printable PDF:** Generate a clean empty assessment template with writing lines.
- **Cohort Dashboard**:
  - KPI cards, 6-tier rating distribution chart, search/filter/sort, **Export Cohort CSV**, **Backup JSON**, and **Import JSON**.

## How to Run
Zero `npm install` or build step required:

1. **Local Web Server (recommended for one-click Copy Script & full PDF logo embedding):**
   ```powershell
   node server.mjs
   ```
   Then open `http://127.0.0.1:4173`.
2. **Direct Open:** Double-click `index.html` in File Explorer.
3. **Static Deployment:** Deploy this folder directly to Netlify, Vercel, or GitHub Pages.

## Connecting Google Sheets as Your Database
1. Create a new Google Sheet (e.g., *Midlex Cohort Two Intern Assessments*).
2. Open **Extensions → Apps Script**, replace the editor content with [`google-apps-script/Code.gs`](./google-apps-script/Code.gs) (or click **Google Sheets DB → Copy Code.gs** inside the app).
3. Click **Save**, then **Deploy → New deployment → Web app** (`Execute as: Me`, `Who has access: Anyone`).
4. Paste the `/exec` Web App URL into **Google Sheets DB** inside the app and click **Test & Save Connection**.

## Enabling Google Sign-In
1. In Firebase Console, enable **Authentication → Sign-in method → Google** and add both `midlex-internship-program.midlex.xyz` and `admin.mip.midlex.xyz` to **Authorized domains**.
2. The Google OAuth Web Client ID from `google-services.json` is configured in `js/google-auth-config.js`. Add both domains as authorized JavaScript origins for that OAuth client in Google Cloud Console.
3. The Firebase Web API key and OAuth client ID are set in `google-apps-script/Code.gs`. Copy the updated file into Apps Script and deploy a new version of the Web App.

The browser uses Google's official Sign in with Google button. Apps Script exchanges the Google credential with Firebase Authentication before opening an intern record. The API key and client ID are public configuration values; never add a Firebase service-account JSON key to this website or repository.

Admin access also asks for the existing coordinator passcode after Google account verification. Admin self-registration is intentionally unavailable.
