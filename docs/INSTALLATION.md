# TTG Business Management

## Stack and workflow

This app uses Next.js 14 App Router, TypeScript, Tailwind CSS, Supabase Auth/Postgres/Storage, and a Capacitor 6 Android WebView shell. Next.js server routes/actions keep existing workflows and data access; TypeScript shapes records and imported catalogue entries; Tailwind follows the responsive TTG UI; Supabase provides identity, persistence, private uploads, and row-level access. Capacitor wraps the deployed web application for Android instead of duplicating the business logic or introducing a second app stack.

Sales: lead/customer capture → customer profile → workbook-backed quotation → private supporting documents → versioned agreement preview and signature records → credit decision → installation scheduling → technician checklist/sign-off → billing readiness/activation.

The app also has distinct sales dashboard, customers, pricing catalogue, quotations, tasks, appointments, application tracking, credit, operations, technician, accounts, and admin/audit screens.

## Supabase setup

1. Create a Supabase project and configure authentication.
2. In the SQL editor, apply migrations in order on a new project:
   1. `supabase/migrations/0001_schema.sql`
   2. `supabase/migrations/0002_security_and_workflow.sql`
   3. `supabase/migrations/0003_seed_reference.sql`
   4. `supabase/migrations/0004_commercial_workflows.sql`
   5. `supabase/migrations/0005_runtime_readiness.sql`
   For an existing project, check its migration history and apply only missing files; do not replay already-applied migrations. The currently configured live project reports ready and exposes the required workflow tables and readiness RPC.
3. Copy `.env.example` to `.env.local`; set the Supabase URL and anon key. Keep the service-role key private and out of the web and Android apps.
4. For a local-only demo, set a disposable `SEED_PASSWORD` of at least 12 characters plus the local service-role key, then run `npm run seed:users`. It creates:
   - `admin@ttg.test`
   - `sales@ttg.test`
   - `credit@ttg.test`
   - `operations@ttg.test`
   - `technician@ttg.test`
   - `accounts@ttg.test`

   All six use the `SEED_PASSWORD` you configured. These are fictional local demonstration accounts, not production users.
5. For real users, provision Supabase Auth accounts and matching `profiles` with least-privilege roles through a trusted administrative process. Configure Supabase Auth email/redirect settings and the production host before invitations.

The app validates Supabase authentication and each user’s active TTG role before entering a role workspace. `/setup` performs read-only PostgREST checks for the readiness RPC, required tables, and critical relationships; stale migration query parameters cannot override a live-ready result. The public TTG logo is excluded from auth middleware so it renders on login/setup pages. Restart the Next server after changing `.env.local` so its server process reloads the configured Supabase project.

After applying migrations, verify the live project from the app folder with:

```powershell
npm run db:check
```

The script checks the anon-safe runtime RPC and probes required tables/relationships without printing credentials or returning rows. It must report `ready` before all commercial workflows can be relied on; authentication, the source-backed catalogue, and available tables remain usable while migrations are pending. The dashboard shows an unavailable metric rather than a false zero, the application list falls back when the quotation relation is missing, and quote/task errors show the exact PostgREST code with retry/setup actions. Task completion also verifies a row was actually updated before showing success.

**Current live verification:** `npm run db:check` reports `ready`; the runtime function confirms all 14 required tables have RLS enabled and authenticated SELECT grants, and confirms the application→quotation, quotation-item→quotation, and task→customer foreign keys. PostgREST returns HTTP 200 for quotations, quotation items, tasks, applications, and their quotation relationship. A sign-in using the existing disposable demo sales account succeeded; all dashboard, task, appointment, quotation, and application queries succeeded under its sales role and returned genuine empty states. The project has six active Auth users matched to six active profiles (one per TTG role), so no demo accounts or business records were created.

The migration history table itself is not exposed through the configured REST API, and this environment has no management token or SQL connection for querying its ledger. Consequently, this verifies the live schema/readiness effects needed by the app rather than claiming exact migration ledger rows. No migration needed applying to make the current configured project ready. If `.env.local` changes to a different project, restart the Next server and run `npm run db:check` again; a still-running server can retain the previous project configuration.

Role access does not depend on the readiness RPC; the RPC is diagnostic rather than a global route gate. The dashboard renders actual metrics or labels unavailable metrics, application tracking has a fallback for a missing quotation join, and quotation/task errors show their API code with retry/setup actions. When the live RPC reports ready, authenticated module queries show real rows or genuine empty states.

## Importing and interpreting the pricing workbook

The committed typed source is `src/data/pricing-workbook.json`; regenerate it and its complete source-row report when the approved workbook changes:

```powershell
python scripts\import-pricing.py --input "C:\path\to\TTG Pricing-Updated.xlsx"
python -m unittest discover -s tests -p test_pricing_import.py
```

The importer reads every sheet’s used rows/cells, merged ranges, workbook values, cached formula results, original formula expressions, cell locations, and style indices. The supplied workbook has sheets **EXT PRICING**, **AXX PRICING**, **ERIC FIBRE**, and **CLEAR ACCESS**; 403 populated source rows, one merged range (`CLEAR ACCESS!A1:B2`), and 10 formulas. The catalogue contains 294 structured entries (28 EXT PRICING, 32 AXX PRICING, 64 ERIC FIBRE, and 170 CLEAR ACCESS) across Connectivity, Voice & telephony, Print & document, Advisory, and Security. All 403 source rows have a stored disposition in `rowAudit`; the generated `docs/PRICING-IMPORT-REPORT.md` summarizes source coverage, offers per service section, and review items. Automated checks verify table boundaries, source-cell isolation, price classes, and ambiguous references.

Interpretation rules:

- **EXT PRICING:** row 2 is the real column header; column A is the product; a single populated A cell marks a section heading. Columns B–G retain the workbook’s month-to-month, term, cash, and installation prices. Column H is agent commission, explicitly marked as internal commission rather than a customer quote price.
- **AXX PRICING:** each real table is parsed using its own layout: MTN/Vodacom 5G puts price in A and device description in B; Openserve FTTH uses A/B, FTTB uses D/E and installation is in F. A side-by-side fibre product contains only its own cells so the neighboring plan can’t leak into its source card. Hosted extensions, SIP PBX, VoIP, smartphone, and uncapped calling use their explicit Product/Monthly/Once-off/Price headers. The six uncapped-calling values under the generic **Price** heading remain flagged because the workbook does not specify whether they are monthly or once-off.
- **ERIC FIBRE:** products are descriptions under the repeated Description/Term/MRC/NRC headers; MRC/NRC columns are always labelled **wholesale partner cost**. These are not treated as customer retail pricing. Contract term is metadata, not a price.
- **CLEAR ACCESS:** only products below the real Mbps/Monthly or Once Off Fee headers become catalogue entries. Section names and nearby installation/term/VAT/network notes remain attached as context; 16 exact installation/contract notes are surfaced in a separate review state to confirm applicability, never added to product or customer prices. The merged workbook title is not a product.
- Product labels use the source product/speed cells, never table names or headers. Each item retains sheet, source row, section heading, exact source cells/addresses/raw values, and formulas. Formula results are shown as cached by the workbook and the exact formula is also retained.
- **POA, N/A, open-ended rates, inconsistent numeric separators, formulas without cached values, and unspecified price bases are visibly flagged, not converted.** There are 48 ambiguous source values and 16 contextual fee/term notes shown separately (64 source records in the review queue). Source/wholesale/commission amounts are not copied as customer selling prices. Every quote requires staff to enter an approved monthly and/or once-off sell price; quantity totals use those sell prices only.

## Run the web application

Install Node.js 20+ and Python 3.10+:

```powershell
npm ci
npm run typecheck
npm run build
npm run dev
```

Open `http://localhost:3000`. Apply the Supabase migration and set `.env.local` before signing in. The website and its role-specific routes continue to be the backend/UI used by the Android wrapper.

## Fastest phone install (PWA)

The website now has a web app manifest and TTG-branded 192/512px install icons. For the quickest phone install, deploy it to a public HTTPS host, open its URL in Android Chrome, use **⋮ → Install app** (or **Add to Home screen**), and confirm. This installs a small home-screen web app; it is not an APK.

To publish this private GitHub repository with Vercel:

1. Sign in to <https://vercel.com/new> with the GitHub account that owns `achishramnarain/ttg-business-management`, import that private repository, and keep the detected Next.js defaults.
2. Before deploying, add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` from your local `.env.local` in Vercel's project environment-variable settings. Add the values for Production (and Preview if desired). **Never add `SUPABASE_SERVICE_ROLE_KEY`, `SEED_PASSWORD`, or other server secrets as `NEXT_PUBLIC_*` variables.**
3. Deploy. In Supabase Authentication → URL Configuration, set the deployed HTTPS origin as the Site URL and add it to the allowed redirect URLs. Open the Vercel HTTPS URL on the phone and install from Chrome.

For an APK after deployment, set `CAPACITOR_SERVER_URL` to that HTTPS URL, install JDK 17 and Android SDK Platform 34 / Build Tools 34.0.0, then run `npm run android:apk`. The debug APK appears at `android\app\build\outputs\apk\debug\app-debug.apk`. To provide a QR download, upload that APK to a public HTTPS file location and encode its **direct download URL** as a QR; a QR to `localhost`, a LAN address, or a private GitHub repository will not work for other phones. Rebuild the APK after changing its website URL.

## Android app (Capacitor)

The Android project is a WebView shell around the hosted TTG Next.js app so server-rendered workflows and Supabase sessions remain intact. It is not a bundled offline Next.js export. The native app must point at a reachable deployed TTG HTTPS address for customer use.

### Prepare the Android project

1. Install JDK 17+, Android SDK Platform 34, Build Tools 34.0.0, and Platform Tools. With winget on Windows:

   ```powershell
   winget install --exact --id EclipseAdoptium.Temurin.17.JDK
   winget install --exact --id Google.AndroidStudio
   ```

   Open Android Studio once, complete its setup wizard, and install Android SDK Platform 34, Build Tools 34.0.0, and Android SDK Platform-Tools in SDK Manager. Set `JAVA_HOME` to the JDK 17 installation and set `ANDROID_SDK_ROOT` (or `ANDROID_HOME`) to the SDK location. Alternatively, install the standalone Android command-line tools from <https://developer.android.com/studio#command-tools>, then run:

   ```powershell
   $env:ANDROID_SDK_ROOT = "$env:LOCALAPPDATA\Android\Sdk"
   & "$env:ANDROID_SDK_ROOT\cmdline-tools\latest\bin\sdkmanager.bat" --licenses
   & "$env:ANDROID_SDK_ROOT\cmdline-tools\latest\bin\sdkmanager.bat" --sdk_root=$env:ANDROID_SDK_ROOT "platform-tools" "platforms;android-34" "build-tools;34.0.0"
   ```
2. The Android project is included in `android/`. In the project folder run:

   ```powershell
   npm ci
   npm run android:icon
   ```

   The icon-generation step rebuilds adaptive and legacy launcher images from the supplied `public/ttg-logo.png`. Do not run `npx cap add android` for normal setup; that command is only for recreating a missing native project.

### Run the debug app

Start the Next.js application and Supabase connection separately:

```powershell
npm run dev
```

For an Android emulator, open a second terminal and run:

```powershell
$env:CAPACITOR_SERVER_URL = "http://10.0.2.2:3000"
npm run android:icon
npm run android:sync
npm run android:open
```

Select an emulator or connected device in Android Studio and press Run. A physical phone cannot reach the PC through `10.0.2.2`; use the computer’s reachable LAN address and allow local HTTP for development only.

### Build and install an APK

For a distributable build, point the Android WebView at the deployed TTG **HTTPS** website. Replace the sample host with the actual deployment domain; the APK command rejects missing, localhost, and example URLs:

```powershell
$env:CAPACITOR_SERVER_URL = "https://ttg.yourcompany.com"
npm run android:icon
npm run android:apk
```

For a local debug build for a phone on the same trusted Wi-Fi/LAN as this computer, start the app server so it accepts LAN traffic. In one terminal:

```powershell
npm run build
npm run start -- --hostname 0.0.0.0 --port 3001
```

In another terminal, set the computer's private IPv4 address (find it with `ipconfig`), explicitly enable the LAN-only HTTP debug path, and build:

```powershell
$env:CAPACITOR_SERVER_URL = "http://192.168.1.25:3001"
$env:TTG_ANDROID_ALLOW_LAN_HTTP = "1"
npm run android:icon
npm run android:apk
```

Replace `192.168.1.25` with this computer's current LAN address. The phone must use the same network and the server must remain running. This debug APK contains only the web-app URL; Supabase service-role credentials stay on the server and are not copied into the Android project or package. Do not share a LAN debug APK outside a trusted test network. For a production/test APK intended to work away from this computer, use the deployed HTTPS host instead.

The installable debug APK is written to:

```text
android\app\build\outputs\apk\debug\app-debug.apk
```

To install by direct transfer, copy `app-debug.apk` to the phone (for example over USB into Downloads), open it in the Android Files app, allow installs from that source if Android prompts, and tap **Install**. No ADB connection is required. If ADB is installed and USB debugging is enabled, the alternative is:

```powershell
adb install -r android\app\build\outputs\apk\debug\app-debug.apk
```

The generated project can also be opened with `npm run android:open` and built from Android Studio. Configure a signing key and release build type before distributing an APK outside trusted testing. Re-run `npm run android:apk` after changing the website URL or Capacitor/native setup; the command regenerates launcher icons, syncs Capacitor assets, and runs Gradle `assembleDebug`.

This project uses Gradle 8.2.1, JDK 17+, Android SDK Platform 34, and Build Tools 34.0.0. Install Android Studio (which supplies a JDK and SDK), or install a standalone JDK and the Android command-line tools from <https://developer.android.com/studio#command-tools>. Ensure `JAVA_HOME` and `ANDROID_SDK_ROOT` point to the chosen installations and accept the Android SDK licenses before building.

## TTG logo

The provided TT/arrow logo is preserved unchanged as `public/ttg-logo.png`, displayed in the branded app shell and catalogue, and used to generate the Android adaptive/legacy launcher icons and navy-background splash screens. The Android layout supports rotation, uses the navy brand colors for status/navigation bars, resizes around the keyboard, and accounts for mobile safe areas. Replace the logo only with an approved TTG brand asset; do not substitute a generic mark.

## Remaining integrations and production checks

- The agreement PDF and uploaded signature images are an internal workflow preview/evidence process, not an approved legal contract or certified e-signature provider. Obtain approved wording and use a contracted signing provider before customer rollout.
- SmartEngies/SmartEdge API activation, CRM synchronization, payment processing, email, and SMS are not implemented. Manual/SmartEdge-export billing references can be recorded.
- Apply/test migrations and role policies in a disposable Supabase project before production. Use a private, backed-up Supabase project and production hosting.
- Review customer sell prices, wholesale margins, commission visibility, VAT/tax handling, and any workbook ambiguities with TTG. Configure production credentials, custom domain, Android HTTPS host, user invitations, and signing before release.
