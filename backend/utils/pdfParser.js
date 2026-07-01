import pdf from 'pdf-parse';
import fs from 'fs';

// ─────────────────────────────────────────────────────────────────────────────
// HOW pdf-parse ACTUALLY RENDERS THIS PUBLIC BANK STATEMENT
// ─────────────────────────────────────────────────────────────────────────────
//
// After empirical analysis of the raw extracted text, the library renders
// the columnar table out of visual order. The AMOUNT and BALANCE columns
// appear BEFORE the TRANSACTION (keyword) column on the same logical row.
//
// The per-transaction pattern across pages 2–9:
//
//   [OPTIONAL] "DD/MM"                     ← date-only line
//   "AMOUNT BALANCE"                        ← two decimals smashed together
//   "DUITNOW TRSF CR 085377"                ← keyword + reference
//   "ZALIZAN ABD KARIM BANNER"              ← merchant / payee (0 or more lines)
//   "AMOUNT BALANCE"                        ← NEXT transaction starts here
//   ...
//
// Page 1 uses a denser compact layout:
//   "13/0240.00108,170.26DUITNOW TRSF CR 085377"    (date+amt+balance+kw merged)
//   "2,706.00105,464.26DUITNOW TRSF DR 572854"       (amt+balance+kw merged, no date)
//
// Special keyword ordering:
//   ADV          → keyword appears BEFORE its amount line (opposite of normal)
//   All others   → amounts appear BEFORE the keyword
//
// GST DR lines are fee markers with 0.00 amount → skipped entirely.
// Balance B/F / Balance C/F lines (some have embedded dates) → skipped as noise.
// ─────────────────────────────────────────────────────────────────────────────

// ── CONSTANTS ─────────────────────────────────────────────────────────────────

const TX_KEYWORDS = [
  // ─── DIGITAL FUND TRANSFERS & INSTANT PAY ───────────────────────────────────
  'DUITNOW TRSF CR',   // Explicit credit variant — must be before generic DUITNOW TRSF
  'DUITNOW TRSF DR',   // Explicit debit variant — must be before generic DUITNOW TRSF
  'DUITNOW TRSF',
  'DUITNOW QR RPP CR',  // Explicit DUITNOW QR RPP CREDIT variant
  'DUITNOW QR RPP DR',  // Explicit DUITNOW QR RPP DEBIT variant
  'DUITNOW QR RPP',     // Generic DUITNOW QR RPP (fallback if CR/DR missing)
  'DUITNOW QR CR',      // Explicit DUITNOW QR CREDIT variant (non-RPP)
  'DUITNOW QR DR',      // Explicit DUITNOW QR DEBIT variant (non-RPP)
  'DUITNOW QR',         // Generic DUITNOW QR (catch remaining QR transactions)
  'RENTAS TRSF',        // Real-time large amount transfer (specific)
  'RENTAS',             // Real-time gross settlement transfer
  'IBG TRSF',           // Interbank GIRO transfer (specific)
  'IBG',                // Interbank GIRO
  'GIRO PYMT-ATM/EFT',  // GIRO PYMT-ATM/EFT (must come before generic GIRO PYMT)
  'GIRO PYMT',
  'TSFR FUND',
  'EFT',                // Electronic Funds Transfer
  'PB VISA DIRECT',     // Visa Direct network transfer

  // ─── ATM & CASH TRANSACTIONS ─────────────────────────────────────────────────
  'MEPS WDL',           // Rival bank ATM withdrawal via MEPS network
  'ATM WDL',            // ATM cash withdrawal
  'ATM DEP CR',         // Cash deposit machine credit (specific)
  'ATM DEP',            // Cash deposit machine deposit
  'CRM DEP',            // Cash recycling machine deposit
  'CASH WDL',

  // ─── CHEQUE & DEPOSIT TRANSACTIONS ──────────────────────────────────────────
  'DEP-HSE CHEQ',       // House cheque deposit (specific — before generic DEP-)
  'CHQ DEP',            // Cheque deposit/clearing
  'CHQ RET',            // Returned cheque
  'OC RTN',             // Outward cheque return (unpaid cheque debited back)
  'CHQ PROCESS FEE',
  'CHEQ STAMP',         // Check CHEQ STAMP first (longer pattern)
  'CHEQ',               // Then catch plain CHEQ (CHEQ 327589 etc.)

  // ─── CARD & E-WALLET TRANSACTIONS ──────────────────────────────────────────
  'PB DEBIT CARD',      // Visa/debit card transactions
  'DR MYDEBIT',         // DR MYDEBIT (must come before DR-ECP)
  'MYDEBIT',            // Local retail chip-and-pin/contactless
  'E-COMMERCE',         // Extended notation for online card transactions
  'E-COMM',             // Electronic Commerce (online payment)
  'POS',                // Point of Sale counter payment
  'TNG EWALLET',        // Touch 'n Go e-wallet top-up/payment
  'RELOAD',             // Pre-paid mobile top-up or card-wallet reloads

  // ─── ELECTRONIC & ONLINE BANKING ───────────────────────────────────────────
  'FPX-DEBIT',          // FPX automated merchant debiting (specific)
  'FPX',                // Financial Process Exchange online banking
  'DEP-ECP',            // ECP deposit
  'DEP-LOC',            // Local deposit
  'DR-ECP',

  // ─── STANDING INSTRUCTIONS & DIRECT DEBITS ────────────────────────────────
  'DIRECT DEBIT',       // Merchant-initiated pre-authorized billing
  'SI',                 // Standing Instruction (recurring fixed-amount schedules)

  // ─── FEES, INTEREST & ADJUSTMENTS ──────────────────────────────────────────
  'DEP-CASH CDT',       // Cash deposit credit — CREDIT
  'DEP-CASH',           // Cash deposit — CREDIT
  'HANDLING CHRG',      // Handling charge / bank fee — DEBIT
  'ANNUAL FEE',         // Card annual fee charge
  'SERVICE CHG',        // Ledger/falling-below-minimum balance fee
  'SVC CHG',            // Service charge (alternate notation)
  'SST DR',             // Service tax/fee
  'GST DR',             // GST debit/fee
  'MISC DR',            // Miscellaneous debit (MISC DR OTHERS STATEMENT, etc.)
  'INT CR',             // Interest credited (specific)
  'INT DR',             // Interest debited/charged (specific)
  'INT',                // Interest (generic)
  'REVERSAL',           // Transaction error reversal
  'CONTR',              // Contra reversal entry (bank error correction)
  'STAMP DUTY',         // Statutory revenue charge for loan documents
  'WHT',                // Withholding Tax processing deduction

  // ─── OTHER TRANSACTION TYPES ──────────────────────────────────────────────
  'ADV',                // Advances/salary advances
];

// Lines to strip entirely before parsing
const NOISE_PATTERNS = [
  // Balance carry-forward lines (various formats)
  /Balance\s+(?:B\/F|C\/F|From Last Statement)/i,
  /^\d{2}\/\d{2}Balance\s+(?:B\/F|C\/F|From Last Statement)/i,
  /^Balance\s*C\/F\d/i,           // "Balance C/F98,939.26" (compact)
  /^Closing Balance In This Statement/i,
  // Statement summary labels
  /^Jumlah\s+(?:Debit|Kredit)/i,
  /^Bil\.\s+(?:Debit|Kredit)/i,
  /^Baki Penutup/i,
  // Page headers / footers
  /^Muka Surat/i,
  /^Page \d+ of \d+/i,
  /^TARIKH\s*URUS\s*NIAGA/i,
  /^DATE\s*TRANSACTION/i,
  /^DEBIT\s*KREDIT\s*BAKI/i,
  /^CREDIT\s*BALANCE/i,
  /^Penyata ini dicetak/i,
  /^This is a computer generated/i,
  // Address / branch header
  /^WAN ADVERTISING$/,
  /^KUALA TERENGGANU BRANCH$/,
  /^\d{4},\s*BANGUNAN/i,
  /^JALAN SULTAN/i,
  /^\d{5}\s+KUALA/i,
  /^TEL:/i,
  // PIDM disclaimer
  /^Dilindungi/i,
  /^Protected by PIDM/i,
  /^pendeposit\.$/i,
  // Account details
  /^Nombor Akaun/i,
  /^Tarikh Penyata/i,
  /^PENYATA AKAUN/i,
  /^STATEMENT OF ACCOUNT/i,
  /^Jenis Akaun/i,
  // Statement date values (BUG FIX: skip "12 May 2026" style dates)
  /^\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}$/i,
  /^\d{1,2}\/\d{2}\/\d{4}$/,  // DD/MM/YYYY format
  // Reference lines that look like keywords but aren't (DUITNOW QR QR REF NO:xxx)
  /^DUITNOW QR QR\s+/i,
  // DUITNOW QR boilerplate description — not a transaction, not a merchant name
  /^DUITQR MCHT TRANSFER$/i,
  // Summary section
  /^RINGKASAN/i,
  /^SUMMARY/i,
  // Campaign / highlights text
  /^TEGASAN/i,
  /^HIGHLIGHTS/i,
  /^Gandakan/i,
  /^Double your happiness/i,
  /^Campaign!/i,
  /^earmark/i,
  /^03-2170/i,
  /^Deposit & Earn/i,
  /^sebanyak/i,
  /^selama/i,
  /^layari/i,
  // Footer text
  /^Baki Harian/i,
  /^Daily And Closing/i,
  /^Terima Kasih/i,
  /^Thank You For Banking/i,
  /^Kemusykilan/i,
  /^Your banking questions/i,
  /^Anda boleh/i,
  /^You may view/i,
  // Attention / legal notice
  /^PERHATIAN/i,
  /^Dimaklumkan/i,
  /^Please be informed/i,
  /^sifar/i,
  /^tolerance/i,
  /^sila layari/i,
  /^visit the Bank/i,
  // Specific bare values / codes
  /^3094597636$/,
  /^12 Mar 2024$/,
  /^RM Plus Current Account$/,
  /^\d+$/,           // bare integers (page count, debit/credit count)
  /^030$/,
  /^1012 JLN/,
  /^20000 KUALA/,
];

// ── REGEX PATTERNS ────────────────────────────────────────────────────────────

// Two monetary values smashed together: "15.0098,954.26" or "2,706.00105,464.26"
const AMOUNT_BALANCE_RE =
  /^(\d{1,3}(?:,\d{3})*\.\d{2})(\d{1,3}(?:,\d{3})*\.\d{2})$/;

// Page-1 WITH date: "13/0240.00108,170.26DUITNOW TRSF CR 085377"
const P1_DATE_RE =
  /^(\d{2})\/(\d{2})(\d{1,3}(?:,\d{3})*\.\d{2})(\d{1,3}(?:,\d{3})*\.\d{2})(.+)$/;

// Page-1 NO date: "2,706.00105,464.26DUITNOW TRSF DR 572854"
// Keyword prefixes that appear in this compact format
const P1_NODATE_KW = 'DUITNOW|RENTAS|IBG|GIRO PYMT|MEPS WDL|ATM|CASH WDL|TSFR FUND|CHQ |CHEQ |DEP-|FPX|TNG|POS|RELOAD|HANDLING CHRG|ANNUAL FEE|SERVICE CHG|SVC CHG|OC RTN|DR-ECP|DR MYDEBIT|MYDEBIT|DIRECT DEBIT|MISC DR|REVERSAL|CONTR|PB DEBIT|E-COMM';
const P1_NODATE_RE = new RegExp(
  `^(\\d{1,3}(?:,\\d{3})*\\.\\d{2})(\\d{1,3}(?:,\\d{3})*\\.\\d{2})(${P1_NODATE_KW})`
);

// Date-only line: "15/02"
const DATE_ONLY_RE = /^(\d{2})\/(\d{2})$/;

// Date-prefixed inline transaction: "14/03 DUITNOW TRSF CR 052526 200.00 37,634.61"
// Format: DD/MM<space>KEYWORD<space>AMOUNT<space>BALANCE
const DATE_KW_INLINE_RE =
  /^(\d{2})\/(\d{2})\s+(.+?)\s+(\d{1,3}(?:,\d{3})*\.\d{2})\s+(\d{1,3}(?:,\d{3})*\.\d{2})$/;

// Standalone single monetary value (carry-forward balance after Balance C/F)
const BARE_AMT_RE = /^(\d{1,3}(?:,\d{3})*\.\d{2})$/;

// ── HELPERS ───────────────────────────────────────────────────────────────────

function isNoiseLine(line) {
  return NOISE_PATTERNS.some(p => p.test(line));
}

function startsWithKeyword(line) {
  // More strict: keyword must be at START of line and followed by space or end
  // This prevents matching "ADV" in "WAN AHMAD ASYRAF BIN WAN HUSSIN ADV"
  return TX_KEYWORDS.some(kw => {
    if (!line.startsWith(kw)) return false;
    const nextChar = line[kw.length];
    return nextChar === undefined || /\s/.test(nextChar);
  });
}

/**
 * Determine transaction type from keyword text.
 * DEP-ECP and DEP-LOC are always CREDIT (Deposits into account).
 * Keywords with explicit CR/DR suffix follow that designation.
 * Otherwise defaults to DEBIT for safety.
 */
function determineTxType(keyword, warnings) {
  // ── Tier 0: Explicit correction markers — (CR) or (DR) anywhere override everything ─
  if (/\(CR\)/i.test(keyword)) return 'CREDIT';
  if (/\(DR\)/i.test(keyword)) return 'DEBIT';

  // ── Tier 1: Fully explicit keyword+direction matches (highest priority) ──────
  if (/^DUITNOW TRSF CR/i.test(keyword))    return 'CREDIT';
  if (/^DUITNOW TRSF DR/i.test(keyword))    return 'DEBIT';
  if (/^DUITNOW QR RPP CR/i.test(keyword))  return 'CREDIT';
  if (/^DUITNOW QR RPP DR/i.test(keyword))  return 'DEBIT';
  if (/^DUITNOW QR CR/i.test(keyword))      return 'CREDIT';
  if (/^DUITNOW QR DR/i.test(keyword))      return 'DEBIT';

  // ── Tier 2: Keywords that are always CREDIT regardless of suffix ─────────────
  if (/^HANDLING CHRG/i.test(keyword))      return 'DEBIT'; // bank fee/charge
  if (/DEP-ECP|DEP-LOC|DEP-HSE|DEP-CASH|ATM DEP CR|CHQ DEP|CRM DEP/i.test(keyword)) return 'CREDIT';
  if (/^INT CR\b/i.test(keyword))           return 'CREDIT';
  if (/^REVERSAL/i.test(keyword))           return 'CREDIT';

  // ── Tier 3: Keywords that are always DEBIT ───────────────────────────────────
  if (/^OC RTN/i.test(keyword))             return 'DEBIT';
  if (/^CHQ RET/i.test(keyword))            return 'DEBIT';
  if (/^ANNUAL FEE/i.test(keyword))         return 'DEBIT';
  if (/^SERVICE CHG|^SVC CHG|^SST DR|^GST DR|^MISC DR|^STAMP DUTY|^WHT/i.test(keyword)) return 'DEBIT';
  if (/^CHQ PROCESS FEE/i.test(keyword))    return 'DEBIT';
  if (/^MEPS WDL|^ATM WDL|^CASH WDL/i.test(keyword)) return 'DEBIT';
  if (/^DR MYDEBIT|^DR-ECP/i.test(keyword)) return 'DEBIT';

  // ── Tier 4: CR/DR suffix on ambiguous transfer keywords ─────────────────────
  if (/(?:TSFR FUND|INT|CONTR|FPX|RENTAS|IBG|GIRO)\s+CR\b/i.test(keyword)) return 'CREDIT';
  if (/(?:TSFR FUND|INT|CONTR|FPX|RENTAS|IBG|GIRO)\s+DR\b/i.test(keyword)) return 'DEBIT';

  // ── Tier 5: Generic CR/DR word boundary scan ─────────────────────────────────
  if (/\bCR\b/.test(keyword)) return 'CREDIT';
  if (/\bDR\b/.test(keyword)) return 'DEBIT';

  // ── Default ──────────────────────────────────────────────────────────────────
  // No explicit CR/DR direction found. We still default to DEBIT for safety, but
  // record a warning so the caller can surface it instead of silently
  // (mis)classifying what might actually be income.
  if (warnings) warnings.push({ keyword: keyword.substring(0, 60), reason: 'UNKNOWN_DIRECTION_DEFAULTED_DEBIT' });
  console.log(`[PARSER] No CR/DR found, defaulting DEBIT: "${keyword.substring(0, 60)}"`);
  return 'DEBIT';
}

/**
 * Extract the best human-readable merchant/payee name from description lines.
 * Public Bank often prints the name twice (long + short echo), so we pick the
 * shorter/cleaner one where appropriate.
 */
function extractMerchant(keyword, descLines) {
  if (descLines.length === 0) {
    // Fall back to the keyword itself (e.g. CASH WDL, ADV)
    return keyword.replace(/\b\d{6,}\b/g, '').trim() || keyword;
  }

  // First description line is usually the best merchant name
  let best = descLines[0];

  // If there's a second line that looks like a shortened echo of the first, use it
  if (descLines.length > 1) {
    const second = descLines[1];
    if (
      second.length > 3 &&
      second.length < best.length &&
      best.toLowerCase().includes(second.toLowerCase().slice(0, 6))
    ) {
      best = second;
    }
  }

  // If the chosen line is a bare alphanumeric blob (reference), skip it
  if (/^[A-Z0-9]{8,}$/.test(best) || /^\d+$/.test(best)) {
    best =
      descLines.find(
        d => !/^[A-Z0-9]{8,}$/.test(d) && !/^\d+$/.test(d)
      ) || keyword;
  }

  return best.trim().substring(0, 200);
}

/** Extract a reference number from the keyword line */
function extractRef(keyword) {
  // For DR-ECP and DR MYDEBIT: use the FULL transaction ID (16+ digit code) if present,
  // since two transactions can share the same short code but have different transaction IDs.
  // e.g. "DR-ECP 594963 2410091257260208" → use "2410091257260208" as ref
  const ecp = keyword.match(/^(?:DR-ECP|DR MYDEBIT)\s+\S+\s+(\d{10,})/i);
  if (ecp) return ecp[1];

  // Primary: known keyword patterns followed by their reference code
  const m = keyword.match(/(?:DUITNOW TRSF(?: CR| DR)?|RENTAS(?:\s+TRSF)?|IBG(?:\s+TRSF)?|GIRO PYMT[^\s]*|DEP-(?:ECP|LOC|HSE|CASH)[^\s]*|TSFR FUND[^\s]*|DR-ECP|DR MYDEBIT|MYDEBIT|FPX|CHQ[^\s]*|CHEQ[^\s]*|OC RTN)\s+([A-Z0-9]{5,})/i);
  if (m) return m[1];
  // Prefer a pure numeric code (actual reference) over a word-like code (keyword fragment)
  const numRef = keyword.match(/\b(\d{5,8})\b/);
  if (numRef) return numRef[1];
  // Last resort: any 6+ alphanumeric token
  const fallback = keyword.match(/\b([A-Z0-9]{6,})\b/);
  return fallback ? fallback[1] : '';
}

// ── DESCRIPTION LINE FILTER ───────────────────────────────────────────────────

/**
 * Returns true for lines that look like internal bank reference codes,
 * not human-readable merchant descriptions.
 * BUG FIX: Detect date+reference patterns like "20260413PBBEMYKL010ORM23104598"
 */
function isBlobReference(line) {
  return (
    /^[A-Z0-9]{15,}$/.test(line) ||      // long alphanum blob
    /^0{8,}/.test(line) ||                // leading zeros (cheque number)
    /^\d{8}[A-Z0-9]{10,}$/.test(line) ||  // date+ref format (e.g., "20260413PBBEMYKL...")
    /^20\d{6}[A-Z0-9]{8,}$/.test(line) || // YYYYMMDD + reference
    /^IMEPS\d/i.test(line) ||             // ECP transaction ID
    /^IMYCL\d/i.test(line) ||             // direct debit ref
    /^BATIG\d/i.test(line) ||             // ACH batch ref
    /^OUTWARD ACH FROM/i.test(line) ||
    /^\d{4}XXXXXX/.test(line) ||          // masked account
    /^FPX - /i.test(line) ||
    /^XREF\d/i.test(line) ||
    /^BAYARAN PO\d/i.test(line) ||
    /^CHQB /i.test(line) ||               // cheque batch
    /^QT \d/i.test(line) ||               // quotation ref
    /^QR REF NO:/i.test(line) ||          // DUITNOW QR internal reference line
    /^MYCN\d/i.test(line) ||             // Malaysian bank internal reference (MYCN + digits)
    /^240\d{9,}/.test(line) ||            // EPF date-based ref
    /^NO DEFINE$/i.test(line) ||
    /^Balance\s+(?:B\/F|C\/F)/i.test(line)
  );
}

// ── MAIN EXPORT ───────────────────────────────────────────────────────────────

export async function parseStatementPDF(filePath) {
  const buffer = fs.readFileSync(filePath);
  const data = await pdf(buffer);
  const rawText = data.text;

  const result = {
    bankName: 'Public Bank',
    accountNumber: '',
    accountHolder: 'WAN ADVERTISING',
    statementDate: '',
    openingBalance: null,
    closingBalance: null,
    totalWithdrawals: null,
    totalDeposits: null,
    transactions: [],
    warnings: [],                                    // unknown-direction keywords (defaulted to DEBIT)
    rejected: { total: 0, NO_KEYWORD: 0, NO_AMOUNT: 0, NO_DATE: 0 }, // rows dropped during assembly
  };

  // ── 1. HEADER EXTRACTION ────────────────────────────────────────────────────
  const rawLines = rawText.split('\n').map(l => l.trim()).filter(Boolean);

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];

    // Account number (may be on same line or next line after label)
    const accSame = line.match(/(?:Nombor Akaun\s*\/?\s*Account Number)\s*(\d{10,12})/i);
    if (accSame) {
      result.accountNumber = accSame[1];
    } else if (/Nombor Akaun/i.test(line) && i + 1 < rawLines.length) {
      const next = rawLines[i + 1].trim();
      if (/^\d{10,12}$/.test(next)) result.accountNumber = next;
    }

    // Statement date
    const dateSame = line.match(/(?:Tarikh Penyata\s*\/?\s*Statement Date)\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i);
    if (dateSame) {
      result.statementDate = dateSame[1].trim();
    } else if (/Tarikh Penyata/i.test(line) && i + 1 < rawLines.length) {
      const next = rawLines[i + 1].trim();
      if (/\d{1,2}\s+[A-Za-z]+\s+\d{4}/.test(next)) result.statementDate = next;
    }

    // Totals on the same label line (not always present)
    const debitLabel = line.match(/Jumlah Debit\s*\/\s*Total Debits\s*([\d,]+\.\d{2})/i);
    if (debitLabel) result.totalWithdrawals = parseFloat(debitLabel[1].replace(/,/g, ''));

    const creditLabel = line.match(/Jumlah Kredit\s*\/\s*Total Credits\s*([\d,]+\.\d{2})/i);
    if (creditLabel) result.totalDeposits = parseFloat(creditLabel[1].replace(/,/g, ''));

    const closingLabel = line.match(/(?:Baki Penutup|Closing Balance)\s*(?:\/\s*Closing Balance)?\s*([\d,]+\.\d{2})/i);
    if (closingLabel) result.closingBalance = parseFloat(closingLabel[1].replace(/,/g, ''));
  }

  // Summary block: "Baki Penutup\nJumlah Debit\n…\n27,077.23\n102,433.03\n…"
  // Values appear as bare numbers right after the label block
  if (result.closingBalance === null) {
    const si = rawLines.findIndex(l => /Baki Penutup/i.test(l));
    if (si >= 0) {
      const candidates = [];
      for (let j = si + 1; j < Math.min(si + 12, rawLines.length); j++) {
        const m = rawLines[j].match(/^([\d,]+\.\d{2})$/);
        if (m) candidates.push(parseFloat(m[1].replace(/,/g, '')));
      }
      if (result.closingBalance === null && candidates[0] != null) result.closingBalance = candidates[0];
      if (result.totalWithdrawals === null && candidates[1] != null) result.totalWithdrawals = candidates[1];
      if (result.totalDeposits === null && candidates[2] != null) result.totalDeposits = candidates[2];
    }
  }

  // Opening balance from "Balance From Last Statement"
  const openLine = rawLines.find(l => /Balance From Last Statement/i.test(l));
  if (openLine) {
    const m = openLine.match(/([\d,]+\.\d{2})\s*$/);
    if (m) result.openingBalance = parseFloat(m[1].replace(/,/g, ''));
  }

  // Derive statement year and month
  let statementYear = new Date().getFullYear();
  let statementMonth = new Date().getMonth() + 1;
  if (result.statementDate) {
    const ym = result.statementDate.match(/\d{4}/);
    if (ym) statementYear = parseInt(ym[0], 10);

    // Extract month from statement date (e.g., "12 Jan 2026" -> 1 for January)
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    for (let m = 0; m < monthNames.length; m++) {
      if (result.statementDate.includes(monthNames[m])) {
        statementMonth = m + 1;
        break;
      }
    }
  }

  // Correct year assignment function for Public Bank
  // Statement covers 13th of previous month to 12th of statement month
  function assignYear(txMonth, statementMonth, statementYear) {
    if (txMonth <= statementMonth) {
      return statementYear;        // same year as statement
    } else {
      return statementYear - 1;    // previous year (e.g. Dec in a Jan statement)
    }
  }

  // ── 2. BUILD CLEAN WORK-LINE LIST ──────────────────────────────────────────
  //
  // Mark which lines follow a "Balance C/F" or "Balance B/F" line so we can
  // skip the bare carry-forward balance value they print on the next line.
  const skipIdx = new Set();
  for (let i = 0; i < rawLines.length; i++) {
    if (/Balance\s+(?:C\/F|B\/F)/i.test(rawLines[i])) {
      skipIdx.add(i + 1);
    }
  }

  const workLines = [];
  let skippedNoise = 0;
  let skippedBalance = 0;

  for (let idx = 0; idx < rawLines.length; idx++) {
    const line = rawLines[idx];

    // Skip noise
    if (isNoiseLine(line)) {
      skippedNoise++;
      continue;
    }

    // Skip bare carry-forward balance values
    if (skipIdx.has(idx) && BARE_AMT_RE.test(line)) {
      skippedBalance++;
      continue;
    }

    // Page-1 WITH-DATE compact: "13/0240.00108,170.26DUITNOW TRSF CR 085377"
    const p1d = line.match(P1_DATE_RE);
    if (p1d) {
      workLines.push({ type: 'date', day: p1d[1], month: p1d[2] });
      workLines.push({
        type: 'amounts', amount: parseFloat(p1d[3].replace(/,/g, '')),
        balance: parseFloat(p1d[4].replace(/,/g, ''))
      });
      if (p1d[5].trim()) workLines.push({ type: 'keyword', raw: p1d[5].trim() });
      continue;
    }

    // Page-1 NO-DATE compact: "2,706.00105,464.26DUITNOW TRSF DR 572854"
    if (P1_NODATE_RE.test(line)) {
      const split = line.match(
        /^(\d{1,3}(?:,\d{3})*\.\d{2})(\d{1,3}(?:,\d{3})*\.\d{2})(.*)/
      );
      if (split) {
        workLines.push({
          type: 'amounts', amount: parseFloat(split[1].replace(/,/g, '')),
          balance: parseFloat(split[2].replace(/,/g, ''))
        });
        if (split[3].trim()) workLines.push({ type: 'keyword', raw: split[3].trim() });
        continue;
      }
    }

    // Date-prefixed inline: "14/03 DUITNOW TRSF CR 052526 200.00 37,634.61"
    const dki = line.match(DATE_KW_INLINE_RE);
    if (dki && startsWithKeyword(dki[3].trim())) {
      const txMonth = parseInt(dki[2], 10);
      workLines.push({ type: 'date', day: parseInt(dki[1], 10), month: txMonth });
      workLines.push({
        type: 'amounts',
        amount: parseFloat(dki[4].replace(/,/g, '')),
        balance: parseFloat(dki[5].replace(/,/g, '')),
      });
      workLines.push({ type: 'keyword', raw: dki[3].trim() });
      continue;
    }

    // Date-only: "15/02"
    const dom = line.match(DATE_ONLY_RE);
    if (dom) {
      workLines.push({ type: 'date', day: dom[1], month: dom[2] });
      continue;
    }

    // Amount + Balance pair: "15.0098,954.26"
    const abm = line.match(AMOUNT_BALANCE_RE);
    if (abm) {
      workLines.push({
        type: 'amounts',
        amount: parseFloat(abm[1].replace(/,/g, '')),
        balance: parseFloat(abm[2].replace(/,/g, '')),
      });
      continue;
    }

    // Known transaction keyword
    if (startsWithKeyword(line)) {
      // ADV followed by a long blob reference is a description line, not a new ADV transaction
      // e.g. "ADV 20250313PBBEMYKL010ORM22322015" inside a transfer's description
      if (line.startsWith('ADV ') && isBlobReference(line.substring(4).trim())) {
        workLines.push({ type: 'desc', raw: line });
        continue;
      }

      // Detect "KEYWORD ... AMOUNT BALANCE" on same line (space-separated amounts at end)
      // e.g. "GIRO PYMT-ATM/EFT 704627 1,000.00 13,176.16"
      const kwAmtMatch = line.match(/^(.+?)\s+(\d{1,3}(?:,\d{3})*\.\d{2})\s+(\d{1,3}(?:,\d{3})*\.\d{2})$/);
      if (kwAmtMatch && startsWithKeyword(kwAmtMatch[1].trim())) {
        workLines.push({
          type: 'amounts',
          amount: parseFloat(kwAmtMatch[2].replace(/,/g, '')),
          balance: parseFloat(kwAmtMatch[3].replace(/,/g, '')),
        });
        workLines.push({ type: 'keyword', raw: kwAmtMatch[1].trim() });
      } else {
        workLines.push({ type: 'keyword', raw: line });
      }
      continue;
    }

    // Everything else is a description / payee line
    workLines.push({ type: 'desc', raw: line });
  }

  // ── 3. STATE-MACHINE TRANSACTION BUILDER ───────────────────────────────────
  //
  // ADV is the only keyword that appears BEFORE its amount line.
  // All other keywords follow their amount line.
  //
  const KEYWORD_BEFORE_AMOUNT = ['ADV'];

  const rawTransactions = [];
  let currentDate = null;   // { day, month, year }
  let pendingAmounts = null;   // { amount, balance } waiting to be claimed
  let currentTx = null;   // transaction being assembled
  let flushedCount = 0;
  const flushReasons = {};

  function flushCurrentTx(reason = 'normal') {
    if (!currentTx) return;
    flushedCount++;
    flushReasons[reason] = (flushReasons[reason] || 0) + 1;

    const { keyword, amount, balance, descLines, date, qrRefNo } = currentTx;

    // Validate before saving
    if (keyword && amount != null && date) {
      const txType = determineTxType(keyword, result.warnings);
      const merchantName = extractMerchant(keyword, descLines);
      // QR transactions: prefer the QR REF NO extracted from description (unique per transaction)
      const refNo = qrRefNo || extractRef(keyword);
      const yyyy = String(date.year);
      const mm = String(date.month).padStart(2, '0');
      const dd = String(date.day).padStart(2, '0');

      // Log suspicious amounts to debug merchant type issues
      if ([32.00, 22.00, 0.00, 0.50].includes(amount)) {
        console.log(`[SAVE] ${dd}/${mm} | ${merchantName.substring(0, 30).padEnd(30)} | RM ${amount.toFixed(2).padStart(8)} | ${txType.padEnd(6)} | kw: ${keyword.substring(0, 40)}`);
      }

      rawTransactions.push({
        transaction_date: `${yyyy}-${mm}-${dd}`,
        merchant_name: merchantName,
        description: [keyword, ...descLines].join(' ').replace(/\s+/g, ' ').trim(),
        transaction_type: txType,
        amount,
        balance_after: balance,
        reference_no: refNo,
      });
    } else {
      // A row that couldn't be assembled into a valid transaction is DROPPED.
      // Count every drop (not just the first few) so the caller can surface it.
      const issue = !keyword ? 'NO_KEYWORD' : amount == null ? 'NO_AMOUNT' : 'NO_DATE';
      result.rejected.total++;
      result.rejected[issue] = (result.rejected[issue] || 0) + 1;
      if (flushedCount < 10) {
        console.log(`  ⚠️  Rejected (${issue}): keyword="${keyword?.substring(0, 15)}" amount=${amount} date=${date?.day}/${date?.month}`);
      }
    }
    currentTx = null;
  }

  for (let i = 0; i < workLines.length; i++) {
    const wl = workLines[i];

    // ── DATE ──────────────────────────────────────────────────────────────
    if (wl.type === 'date') {
      // A new date signals the start of a new day's block.
      // Any open desc-only continuation for the previous tx is closed by
      // the next amounts/keyword arrival, so just update the date.
      const txMonth = parseInt(wl.month, 10);
      const txYear = assignYear(txMonth, statementMonth, statementYear);

      currentDate = {
        day: parseInt(wl.day, 10),
        month: txMonth,
        year: txYear,
      };
      // If there's an open tx with no amounts yet (shouldn't happen on date change
      // for normal keywords), close it to avoid cross-day contamination.
      if (currentTx && currentTx.amount == null && !KEYWORD_BEFORE_AMOUNT.some(pfx => currentTx.keyword.startsWith(pfx))) {
        flushCurrentTx('date_change');
      }
      continue;
    }

    // ── AMOUNTS ───────────────────────────────────────────────────────────
    if (wl.type === 'amounts') {
      if (currentTx && currentTx.amount == null) {
        // Current tx was a KEYWORD_BEFORE_AMOUNT type waiting for its amount
        currentTx.amount = wl.amount;
        currentTx.balance = wl.balance;
        currentTx.date = currentTx.date || currentDate;
        pendingAmounts = null;
      } else {
        // Normal case: amounts arrive before keyword — park them
        flushCurrentTx('new_amounts');
        pendingAmounts = { amount: wl.amount, balance: wl.balance };
      }
      continue;
    }

    // ── KEYWORD ───────────────────────────────────────────────────────────
    if (wl.type === 'keyword') {
      const kw = wl.raw;

      // GST DR is a fee-marker line with 0.00 — skip it entirely
      // Include GST entries but mark them clearly
      if (kw.startsWith('GST DR')) {
        const yyyy = String(currentDate?.year || statementYear);
        const mm = String(currentDate?.month || 1).padStart(2, '0');
        const dd = String(currentDate?.day || 1).padStart(2, '0');

        rawTransactions.push({
          transaction_date: `${yyyy}-${mm}-${dd}`,
          merchant_name: 'GST Adjustment/Fee',
          description: kw,
          transaction_type: 'DEBIT',
          amount: 0.00,
          balance_after: pendingAmounts?.balance || null,
          reference_no: 'TAX_SYSTEM',
        });
        continue;
      }

      // Close any open transaction before starting a new one
      flushCurrentTx('new_keyword_arriving');

      const isBeforeAmt = KEYWORD_BEFORE_AMOUNT.some(pfx => kw.startsWith(pfx));

      if (isBeforeAmt) {
        // Amount will come on the NEXT amounts line
        currentTx = {
          keyword: kw, amount: null, balance: null,
          descLines: [], date: currentDate, qrRefNo: null,
        };
      } else {
        // Amounts should already be in pendingAmounts
        currentTx = {
          keyword: kw,
          amount: pendingAmounts ? pendingAmounts.amount : null,
          balance: pendingAmounts ? pendingAmounts.balance : null,
          descLines: [], date: currentDate, qrRefNo: null,
        };
        pendingAmounts = null;
      }
      continue;
    }

    // ── DESCRIPTION ───────────────────────────────────────────────────────
    if (wl.type === 'desc') {
      if (currentTx) {
        // Capture QR reference number before blob filtering
        const qrMatch = wl.raw.match(/^QR REF NO:(\d+)/i);
        if (qrMatch) currentTx.qrRefNo = qrMatch[1];

        if (!isBlobReference(wl.raw)) {
          currentTx.descLines.push(wl.raw);
        }
      }
      continue;
    }
  }

  // Flush the last open transaction
  flushCurrentTx('end_of_worklines');

  result.transactions = rawTransactions;

  // ── DEBUG LOGGING ─────────────────────────────────────────
  console.log(`\n📊 Public Bank Parser Debug Report:`);
  console.log(`  Raw lines: ${rawLines.length}`);
  console.log(`  Skipped noise: ${skippedNoise}`);
  console.log(`  Skipped balance: ${skippedBalance}`);
  console.log(`  Work lines created: ${workLines.length}`);
  console.log(`  Avg lines/tx: ${(workLines.length / Math.max(rawTransactions.length, 1)).toFixed(1)}`);
  console.log(`  Total flush calls: ${flushedCount}`);
  console.log(`  Transactions SAVED: ${rawTransactions.length}`);
  const debitCount = rawTransactions.filter(tx => tx.transaction_type === 'DEBIT').length;
  const creditCount = rawTransactions.filter(tx => tx.transaction_type === 'CREDIT').length;
  console.log(`  ✅ Debits: ${debitCount} (expected 178, missing ${Math.max(0, 178 - debitCount)})`);
  console.log(`  ✅ Credits: ${creditCount} (expected 169, missing ${Math.max(0, 169 - creditCount)})`);
  console.log(`  Expected: ~347 (178 debits + 169 credits)`);
  console.log(`  📈 Flush breakdown:`, flushReasons);
  console.log(`  ⚠️  Dropped rows: ${result.rejected.total}`, result.rejected);
  console.log(`  ⚠️  Unknown-direction (defaulted DEBIT): ${result.warnings.length}`);

  // Show first 5 transactions to verify structure
  if (rawTransactions.length > 0) {
    console.log(`\n  📋 First 3 transactions:`);
    rawTransactions.slice(0, 3).forEach((tx, i) => {
      console.log(`    [${i+1}] ${tx.transaction_date} | ${tx.transaction_type} | ${tx.amount} | ${tx.merchant_name.substring(0, 30)}`);
    });
  }

  // ── 4. FALLBACK TOTALS ────────────────────────────────────────────────────
  if (result.totalWithdrawals === null) {
    result.totalWithdrawals = rawTransactions
      .filter(t => t.transaction_type === 'DEBIT')
      .reduce((s, t) => s + t.amount, 0);
  }
  if (result.totalDeposits === null) {
    result.totalDeposits = rawTransactions
      .filter(t => t.transaction_type === 'CREDIT')
      .reduce((s, t) => s + t.amount, 0);
  }

  return result;
}

export default { parseStatementPDF };

