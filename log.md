Here's the full audit. Nothing was changed — findings only, with file references, severity, and recommendations.

1. Security
Issue	File(s)	Sev	Recommendation
No authentication/authorization on any route — full CRUD on payroll, staff, finances is open	all backend/routes/, server.js:62-73	Critical	Add a session/PIN gate; at minimum bind to localhost
Server listens implicitly on 0.0.0.0 → reachable on the LAN	server.js:91	High	app.listen(PORT, '127.0.0.1')
cors() wide open — with no auth, any web page can call localhost:3000	server.js:47	High	Restrict origin or drop CORS (same-origin in Electron)
Upload filter is mimetype-only (spoofable); originalname used unsanitized in stored filename → path-traversal risk	statements.js:26-42	High	Use random/basename filename; verify PDF magic bytes
/uploads & /exports served statically with no auth — bank PDFs downloadable by anyone on the port	server.js:52-53	Medium	Gate behind auth
SQL injection — low risk: prepared statements + ? placeholders used consistently, incl. dynamic IN (${placeholders})	staff.js:159, all routes	Low	No action; keep the pattern
Raw err.message returned to client	errorHandler.js:6-9	Low	Generic message in prod
DevTools force-opened in packaged app	electron/main.js:160	Low	Guard with !app.isPackaged
DB / .env / uploads correctly gitignored & untracked	.gitignore	Low (good)	—
2. Data Integrity & Error Handling
Issue	File(s)	Sev	Recommendation
DELETE FROM staff_payments targets a table that is never created (only a comment) → statement deletion throws & rolls back	statements.js:504, database.js:123-126	Critical	Remove the legacy delete (or create the table)
Statement INSERT runs before the tx block; if insertAll() throws, orphaned statement + saved file remain	statements.js:152-250	Medium	Wrap statement + tx inserts in one db.transaction()
Orphaned upload files on parse failure (unlink only on dup paths)	statements.js:92-107	Medium	finally-cleanup on any failure
Reconciliation returns {error} / res.status(500) directly instead of next(err)	reconciliation.js:19,105,163	Medium	Route through errorHandler
Numeric inputs unvalidated (negative/NaN salary, allowances, OT hours accepted)	staff.js:141-174, payroll.js:296-341	Medium	Coerce + validate non-negative
Reconciliation "match" reassigns a payroll tx's statement_id; forced re-upload can steal it from another statement	statements.js:190-225	Medium	Scope match to unattached tx
3. PDF Parsing Robustness
Issue	File(s)	Sev	Recommendation
Unknown keyword → silently defaults to DEBIT (console only) → misclassified credits, wrong totals	pdfParser.js:288-291	High	Flag unknown-direction tx for review
Rejected transactions dropped; only first 10 logged → silent missed transactions	pdfParser.js:647-653	High	Return a parse-warning count to the UI
Parser tuned to one statement: hardcoded counts (178/169/347), branch address, account no., dates in noise patterns	pdfParser.js:135-199, 773-777	High	Strip statement-specific literals
TX_KEYWORDS hardcoded & order-sensitive — brittle to new tx types	pdfParser.js:35-114	Medium	Move to config; report unrecognized keywords
pdfParserBM.js never wired into upload	statements.js:84-90	Low	Wire up or remove
4. Reconciliation Logic
Issue	File(s)	Sev	Recommendation
Match is exact amount + date-only / hardcoded days 01–03 window; no partial/split/fuzzy; off-window payments never match	utils/reconciliation.js:8-48	High	Configurable window; partial/split support
Two identical salaries/advances same date → NEEDS_REVIEW → tx skipped entirely (not imported) → missing tx & broken totals	statements.js:196-200, reconciliation.js:19,48	High	Import anyway; flag, don't drop
False positive: a vendor payment equal to a net salary auto-attaches to payroll, hiding the real tx	reconciliation.js	Medium	Require reference/merchant signal before auto-match
validate compares totals only — offsetting misclassifications still "reconcile"	reconciliation.js:76-81	Medium	Compare signed/per-tx sums
5. Frontend
Issue	File(s)	Sev	Recommendation
Loading exists but error states thin (errors → console, no user feedback)	pages/ e.g. TransactionsList.jsx:62-80	Medium	Add error banners/retry
i18n synced manually; risk of missing keys / hardcoded strings	locales/, all pages	Medium	Add key-parity check + literal-string audit
Accessibility not addressed (labels, focus trap in ConfirmDialog, keyboard nav, contrast)	components/	Medium/Low	Add aria/labels/focus mgmt
Transactions server-paginated (good); some views load all rows	TransactionsList.jsx, reconciliation status-all	Low	Fine at current volume
uploadStatement uses raw axios+full path while rest uses the api instance	services/api.js:9-19	Low	Use shared instance
6. Database
Issue	File(s)	Sev	Recommendation
Startup "category reseed" DELETEs all categories/rules & NULLs transaction categories whenever the set changes → wipes manual categorizations	database.js:407-441	High	Make idempotent/upsert; never clear user data on boot
No schema versioning; migrations are ad-hoc try/catch ALTER; CREATE TABLE IF NOT EXISTS never alters existing columns	database.js:298-303	High	user_version-based migration runner
Missing index on transactions(reference_type, reference_id) — scanned every import row by the matcher	database.js:266-288, reconciliation.js:8-39	Medium	Add composite index
Missing CHECK constraints (amount ≥ 0, transaction_type IN (…), status enums); many amount cols nullable	database.js:84-107	Medium	Add CHECK/NOT NULL where safe
category_id FK has no ON DELETE behavior	database.js:104-105	Medium	ON DELETE SET NULL
WAL not enabled	database.js:33-36	Low	pragma journal_mode = WAL
7. Testing & Code Quality
Issue	File(s)	Sev	Recommendation
Zero automated tests (only node_modules) — for a system claiming 100% financial accuracy	repo-wide	High	Unit tests for parser + reconciliation with sample PDFs
Inconsistent API shapes ({success,data} vs {error}); api.js mixes bare fns (return res.data) with *API objects (return full response)	reconciliation.js, services/api.js:277-346	Medium	Standardize envelope + client access
Dead/legacy code: staff_payments, unused pdfParserBM, seedDummyData.js, possibly unused uuid dep	multiple	Low/Medium	Remove after confirming
Verbose parser debug logging in production path	pdfParser.js:764-786	Low	Gate behind DEBUG flag
8. Production Readiness
Issue	File(s)	Sev	Recommendation
No automated DB backup/recovery for a finance app (single file in userData)	database.js, electron/main.js	High	Scheduled timestamped copy on launch/close + WAL
Config hardcoded (CORS, upload size, logging); only APP_USER_DATA/PORT env-driven; no .env.example	server.js, statements.js	Medium	Externalize config
console.* only; Electron appends to a single unbounded log file	electron/main.js:14-21	Medium	Structured logging + rotation
better-sqlite3 synchronous — large parse/insert blocks event loop	pdfParser.js, statements.js	Low/Medium	Fine now; worker for big files
SQLite ~100k ceiling acceptable at current volume	—	Low	Revisit if multi-user
Top 5 — Fix First
Broken statement deletion — staff_payments table doesn't exist (statements.js:504); deletes fail. (Critical)
Security exposure — no auth + 0.0.0.0 bind + open CORS + unauthenticated /uploads. Bind to 127.0.0.1 and lock down. (Critical/High)
Silent financial errors in the parser — unknown types default to DEBIT; rejected transactions dropped with no user-visible warning. (High)
Startup category reseed wipes manual categorizations + no migration versioning — data-loss risk. (High)
No tests + no DB backup for a system marketed as 100% money-accurate. (High)
Two notable positives: SQL injection risk is genuinely low (prepared statements throughout), and secrets/DB/uploads are correctly kept out of git.

I've saved this report to the plan file. Since you asked for findings only, there's nothing to implement yet — let me know if you'd like me to turn any of the Top 5 into an implementation plan.