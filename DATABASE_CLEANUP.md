# Database Cleanup Guide

Quick reference for clearing transactions and resetting the database during development and testing.

---

## **Option 1: SQLite CLI (Fastest & Recommended)**

### Prerequisites
- SQLite3 installed (usually included with Node.js)

### Steps

1. Open PowerShell in the backend data directory:
```powershell
cd C:\Users\ACER\Desktop\Hafizuddin\Project\wan-advertising\backend\data
sqlite3 wan_advertising.db
```

2. Inside SQLite prompt, run your cleanup command:

### Common Commands

#### **Transactions Only**

**Delete ALL transactions:**
```sql
DELETE FROM transactions;
SELECT COUNT(*) FROM transactions;  -- Verify (should show 0)
.exit
```

**Delete transactions from a specific statement:**
```sql
DELETE FROM transactions WHERE statement_id = 5;
.exit
```

**Delete recent transactions (last X days):**
```sql
DELETE FROM transactions WHERE created_at > datetime('now', '-1 day');
.exit
```

#### **Statements Only**

**Delete ALL statements:**
```sql
DELETE FROM statements;
SELECT COUNT(*) FROM statements;  -- Verify (should show 0)
.exit
```

**Delete a specific statement by ID:**
```sql
DELETE FROM statements WHERE id = 5;
.exit
```

**Delete statements from a specific month:**
```sql
DELETE FROM statements WHERE month_year = '2026-05';
.exit
```

**Delete statements from a specific bank:**
```sql
DELETE FROM statements WHERE bank_name = 'Public Bank';
.exit
```

#### **Both Transactions AND Statements**

**Delete everything (fastest):**
```sql
DELETE FROM transactions;
DELETE FROM statements;
SELECT COUNT(*) as transactions FROM transactions;
SELECT COUNT(*) as statements FROM statements;
.exit
```

**Delete cascade (statement + its transactions):**
```sql
-- Delete transactions first (they reference statements)
DELETE FROM transactions WHERE statement_id = 5;
-- Then delete the statement
DELETE FROM statements WHERE id = 5;
.exit
```

#### **Check Before Deleting**

**View all statements:**
```sql
SELECT id, month_year, bank_name, file_name, created_at FROM statements;
.exit
```

**Count transactions and statements:**
```sql
SELECT 
  (SELECT COUNT(*) FROM transactions) as transactions,
  (SELECT COUNT(*) FROM statements) as statements;
.exit
```

**Find statements from specific month:**
```sql
SELECT id, month_year, bank_name, created_at FROM statements WHERE month_year = '2026-05';
.exit
```

---

## **Option 2: Node.js Script (Programmatic)**

Create `backend/cleanup.js`:

```javascript
import { initializeDatabase, getDb } from './database.js';

async function cleanupDatabase() {
  try {
    await initializeDatabase();
    const db = getDb();

    // Get counts before deletion
    const before = {
      transactions: db.prepare('SELECT COUNT(*) as cnt FROM transactions').get().cnt,
      statements: db.prepare('SELECT COUNT(*) as cnt FROM statements').get().cnt,
    };
    console.log(`📊 Before: ${before.transactions} transactions, ${before.statements} statements`);

    // Clear transactions first (they reference statements)
    const txResult = db.prepare('DELETE FROM transactions').run();
    console.log(`✅ Deleted ${txResult.changes} transactions`);

    // Clear statements
    const stmtResult = db.prepare('DELETE FROM statements').run();
    console.log(`✅ Deleted ${stmtResult.changes} statements`);

    // Verify
    const after = {
      transactions: db.prepare('SELECT COUNT(*) as cnt FROM transactions').get().cnt,
      statements: db.prepare('SELECT COUNT(*) as cnt FROM statements').get().cnt,
    };
    console.log(`📊 After: ${after.transactions} transactions, ${after.statements} statements`);
    
    process.exit(0);
  } catch (err) {
    console.error('❌ Cleanup failed:', err.message);
    process.exit(1);
  }
}

cleanupDatabase();
```

Run it:
```powershell
cd backend
node cleanup.js
```

### Variations

**Delete only transactions (keep statements):**
```javascript
const txResult = db.prepare('DELETE FROM transactions').run();
console.log(`✅ Deleted ${txResult.changes} transactions`);
```

**Delete only statements (auto-cascades transactions):**
```javascript
const stmtResult = db.prepare('DELETE FROM statements').run();
console.log(`✅ Deleted ${stmtResult.changes} statements`);
```

**Delete specific month:**
```javascript
const result = db.prepare('DELETE FROM statements WHERE month_year = ?').run('2026-05');
const txResult = db.prepare('DELETE FROM transactions WHERE statement_id NOT IN (SELECT id FROM statements)').run();
console.log(`✅ Deleted statements and ${txResult.changes} orphaned transactions`);
```

---

## **Option 3: Express Debug Endpoint**

Add this to `backend/server.js` (only in development):

```javascript
// Only in development! Remove before production
if (process.env.NODE_ENV !== 'production') {
  // Clear all transactions
  app.delete('/api/debug/transactions/clear', (req, res) => {
    try {
      const db = getDb();
      const result = db.prepare('DELETE FROM transactions').run();
      res.json({ 
        success: true, 
        message: `Deleted ${result.changes} transactions` 
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Clear all statements (cascades transactions)
  app.delete('/api/debug/statements/clear', (req, res) => {
    try {
      const db = getDb();
      const result = db.prepare('DELETE FROM statements').run();
      res.json({ 
        success: true, 
        message: `Deleted ${result.changes} statements` 
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Clear everything (transactions + statements)
  app.delete('/api/debug/clear-all', (req, res) => {
    try {
      const db = getDb();
      const txResult = db.prepare('DELETE FROM transactions').run();
      const stmtResult = db.prepare('DELETE FROM statements').run();
      res.json({ 
        success: true, 
        message: `Deleted ${txResult.changes} transactions and ${stmtResult.changes} statements` 
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Clear statements from specific month
  app.delete('/api/debug/statements/month/:monthYear', (req, res) => {
    try {
      const db = getDb();
      const { monthYear } = req.params;  // format: 2026-05
      const result = db.prepare('DELETE FROM statements WHERE month_year = ?').run(monthYear);
      res.json({ 
        success: true, 
        message: `Deleted ${result.changes} statements from ${monthYear}` 
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Get database status
  app.get('/api/debug/status', (req, res) => {
    try {
      const db = getDb();
      const txCount = db.prepare('SELECT COUNT(*) as cnt FROM transactions').get().cnt;
      const stmtCount = db.prepare('SELECT COUNT(*) as cnt FROM statements').get().cnt;
      res.json({ 
        success: true, 
        transactions: txCount,
        statements: stmtCount
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
}
```

### Usage

```powershell
# Check current status
curl http://localhost:3000/api/debug/status

# Clear only transactions
curl -X DELETE http://localhost:3000/api/debug/transactions/clear

# Clear only statements
curl -X DELETE http://localhost:3000/api/debug/statements/clear

# Clear everything
curl -X DELETE http://localhost:3000/api/debug/clear-all

# Clear statements from specific month
curl -X DELETE http://localhost:3000/api/debug/statements/month/2026-05
```

---

## **Option 4: Complete Database Reset**

Delete the database file entirely (it will be recreated fresh):

```powershell
rm C:\Users\ACER\Desktop\Hafizuddin\Project\wan-advertising\backend\data\wan_advertising.db
# Restart the backend server — it will reinitialize
```

---

## **Use Cases**

| Task | Command | Option |
|------|---------|--------|
| Quick transaction wipe during testing | `DELETE FROM transactions;` | Option 1 |
| Quick statement wipe during testing | `DELETE FROM statements;` | Option 1 |
| Clear both transactions & statements | `DELETE FROM transactions; DELETE FROM statements;` | Option 1 |
| Delete one statement's data | `DELETE FROM statements WHERE id = 5;` | Option 1 |
| Delete statements from month | `DELETE FROM statements WHERE month_year = '2026-05';` | Option 1 |
| Automated cleanup in scripts | `node cleanup.js` | Option 2 |
| Test API endpoint cleanup | `curl DELETE` endpoint | Option 3 |
| Check DB status before cleanup | `curl /api/debug/status` | Option 3 |
| Start completely fresh | Delete .db file | Option 4 |

---

## **Safety Tips**

✅ **Always verify before deleting:**
```sql
-- Check what you're about to delete
SELECT COUNT(*) FROM transactions;
SELECT COUNT(*) FROM statements;
```

✅ **Backup first (optional):**
```powershell
cp backend/data/wan_advertising.db backend/data/wan_advertising.db.backup
```

✅ **Test on small datasets first** when modifying the deletion script

❌ **Never use in production** — these are development-only tools

---

## **Troubleshooting**

**"Database is locked" error:**
- Make sure the backend server is stopped
- Try again after a few seconds

**SQLite3 command not found:**
```powershell
# Install via npm
npm install -g sqlite3

# Or use the one bundled with Node
npx sqlite3 wan_advertising.db
```

**Can't delete — permission denied:**
- Close any file explorer windows showing the data folder
- Stop the Node.js server
- Try deletion again

---

## **Recommended Workflow**

1. **During PDF parser testing:** Use **Option 1 (SQLite CLI)** for quick iteration
2. **In CI/CD pipelines:** Use **Option 2 (Node.js script)**
3. **During development:** Use **Option 3 (Debug endpoint)** from frontend
4. **Final reset:** Use **Option 4 (Delete file)** to start completely fresh

