import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { initializeDatabase } from './database.js';
import statementsRouter from './routes/statements.js';
import transactionsRouter from './routes/transactions.js';
import categoriesRouter from './routes/categories.js';
import dashboardRouter from './routes/dashboard.js';
import reportsRouter from './routes/reports.js';
import staffRouter from './routes/staff.js';
import attendanceRouter from './routes/attendance.js';
import overtimeRouter from './routes/overtime.js';
import advancesRouter from './routes/advances.js';
import payrollRouter from './routes/payroll.js';
import reconciliationRouter from './routes/reconciliation.js';
import settingsRouter from './routes/settings.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Determine directories: use APP_USER_DATA if set (Electron packaged app),
// otherwise use project-relative paths (development)
const baseDir = process.env.APP_USER_DATA || path.join(__dirname, '..');
const dirs = [
  path.join(baseDir, 'data'),
  path.join(baseDir, 'uploads', 'statements'),
  path.join(baseDir, 'uploads', 'receipts'),
  path.join(baseDir, 'exports'),
];
for (const dir of dirs) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// Initialize database
async function start() {
  await initializeDatabase();

  // Middleware
  // Lock CORS to local origins only. The packaged Electron app is same-origin
  // (frontend is served by this same server); the Vite dev server reaches the
  // API through its own proxy, so cross-origin browser access is never needed.
  const allowedOrigins = [
    `http://localhost:${PORT}`,
    `http://127.0.0.1:${PORT}`,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ];
  app.use(cors({
    origin(origin, cb) {
      // Allow same-origin / non-browser requests (no Origin header) and whitelisted local origins
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      return cb(new Error('Not allowed by CORS'));
    },
  }));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // NOTE: uploaded statements and generated exports are intentionally NOT served
  // as public static files. Statement PDFs are delivered through the authorized
  // route GET /api/statements/:id/pdf, and reports stream directly from their
  // API endpoints. This prevents anyone on the machine from browsing raw files.

// Serve frontend in production
const frontendDist = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
}

// API Routes
app.use('/api/statements', statementsRouter);
app.use('/api/transactions', transactionsRouter);
app.use('/api/categories', categoriesRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/reconciliation', reconciliationRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/payroll/staff', staffRouter);
app.use('/api/payroll/attendance', attendanceRouter);
app.use('/api/payroll/overtime', overtimeRouter);
app.use('/api/payroll/advances', advancesRouter);
app.use('/api/payroll', payrollRouter);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// SPA fallback for production
if (fs.existsSync(frontendDist)) {
  app.get('*', (req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

// Error handling
app.use(notFound);
app.use(errorHandler);

const server = app.listen(PORT, '127.0.0.1', () => {
    console.log(`WAN Advertising server running on http://127.0.0.1:${PORT}`);
  });
  // Fail cleanly (one clear log line) instead of throwing an unhandled stack if
  // the port is already taken by another copy of the app.
  server.on('error', (err) => {
    console.error(`Server could not start on port ${PORT}: ${err.code || err.message}`);
    process.exit(1);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

export default app;
