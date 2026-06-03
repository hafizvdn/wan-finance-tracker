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
  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Static files for uploaded content (use same baseDir as database)
  app.use('/uploads', express.static(path.join(baseDir, 'uploads')));
  app.use('/exports', express.static(path.join(baseDir, 'exports')));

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

app.listen(PORT, () => {
    console.log(`WAN Advertising server running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

export default app;
