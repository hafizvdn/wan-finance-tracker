import { Router } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { getDb } from '../database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const router = Router();

// Determine data directory (same logic as server.js)
const baseDir = process.env.APP_USER_DATA || path.join(__dirname, '..', '..');
const dbPath = path.join(baseDir, 'data', 'wan_advertising.db');

// GET /api/settings/info - Database and app info
router.get('/info', (req, res) => {
  try {
    const db = getDb();

    // Get database stats
    let dbSize = 0;
    let lastModified = null;
    if (fs.existsSync(dbPath)) {
      const stats = fs.statSync(dbPath);
      dbSize = stats.size;
      lastModified = stats.mtime;
    }

    // Count records
    const transactionCount = db
      .prepare('SELECT COUNT(*) as cnt FROM transactions')
      .get().cnt;
    const staffCount = db.prepare('SELECT COUNT(*) as cnt FROM staff').get().cnt;
    const statementCount = db
      .prepare('SELECT COUNT(*) as cnt FROM statements')
      .get().cnt;

    res.json({
      success: true,
      database: {
        path: dbPath,
        size: dbSize,
        sizeFormatted: formatBytes(dbSize),
        lastModified,
      },
      records: {
        transactions: transactionCount,
        staff: staffCount,
        statements: statementCount,
      },
      app: {
        version: '1.0.0',
        nodeVersion: process.version,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error('Settings info error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/settings/backup - Download database backup
router.get('/backup', (req, res) => {
  try {
    if (!fs.existsSync(dbPath)) {
      return res.status(404).json({
        success: false,
        error: 'Database file not found',
      });
    }

    const timestamp = new Date().toISOString().split('T')[0];
    const backupFileName = `wan_advertising_backup_${timestamp}.db`;

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${backupFileName}"`);

    const fileStream = fs.createReadStream(dbPath);
    fileStream.pipe(res);

    fileStream.on('error', (err) => {
      console.error('Backup download error:', err);
      res.status(500).json({ success: false, error: err.message });
    });
  } catch (err) {
    console.error('Settings backup error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/settings/restore - Upload and restore database backup
router.post('/restore', (req, res) => {
  try {
    // Use multer or raw body handling to accept .db file upload
    // For now, expect base64-encoded data in body
    if (!req.body.data) {
      return res.status(400).json({
        success: false,
        error: 'No backup data provided',
      });
    }

    // Validate it's a SQLite database
    const buffer = Buffer.from(req.body.data, 'base64');
    const header = buffer.toString('utf8', 0, 16);
    if (!header.startsWith('SQLite format 3')) {
      return res.status(400).json({
        success: false,
        error: 'Invalid database file. Must be a valid SQLite database.',
      });
    }

    // Backup current database
    const backupPath = `${dbPath}.backup_${Date.now()}`;
    if (fs.existsSync(dbPath)) {
      fs.copyFileSync(dbPath, backupPath);
    }

    // Write restored database
    fs.writeFileSync(dbPath, buffer);

    // Verify by opening it
    const db = getDb();
    db.prepare('SELECT 1 LIMIT 1').get();

    res.json({
      success: true,
      message: 'Database restored successfully',
      backupCreated: backupPath,
    });
  } catch (err) {
    console.error('Settings restore error:', err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}

export default router;
