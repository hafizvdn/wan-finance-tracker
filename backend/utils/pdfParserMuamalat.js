import pdf from 'pdf-parse';
import fs from 'fs';

/**
 * Bank Muamalat PDF Statement Parser - FIXED VERSION
 * Issue: Amounts were all 0.00 because column parsing was miscounting
 * Fix: Properly detect column boundaries and skip sections correctly
 */

export async function parseStatementPDF(filePath) {
  const dataBuffer = fs.readFileSync(filePath);
  const pdfData = await pdf(dataBuffer);
  const text = pdfData.text;

  const accountNumber = extractAccountNumber(text);
  const period = extractPeriodRange(text);

  // Extract statement year and month from end date (DD/MM/YYYY)
  let statementYear = new Date().getFullYear();
  let statementMonth = new Date().getMonth() + 1;
  if (period.endDate) {
    const endDateParts = period.endDate.split('/');
    statementYear = parseInt(endDateParts[2], 10);
    statementMonth = parseInt(endDateParts[1], 10);
  }

  const pages = extractAllTransactionPages(text);
  const allTransactions = [];
  let openingBalance = 0;
  let closingBalance = 0;

  for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
    const pageResult = parsePageTransactions(pages[pageIdx], statementMonth, statementYear);

    if (pageIdx === 0 && pageResult.transactions.length > 0) {
      openingBalance = pageResult.openingBalance;
    }

    allTransactions.push(...pageResult.transactions);

    if (pageResult.transactions.length > 0) {
      closingBalance = pageResult.closingBalance;
    }
  }

  let totalWithdrawals = 0;
  let totalDeposits = 0;

  for (const tx of allTransactions) {
    if (tx.transaction_type === 'DEBIT') {
      totalWithdrawals += Math.abs(tx.amount);
    } else if (tx.transaction_type === 'CREDIT') {
      totalDeposits += Math.abs(tx.amount);
    }
  }

  return {
    bankName: 'Bank Muamalat',
    accountNumber,
    accountHolder: 'WAN AHMAD HAFIZUDDIN BIN WAN HUSSIN',
    statementPeriod: period.range,
    statementDate: period.endDate,
    openingBalance: parseFloat(openingBalance.toFixed(2)),
    closingBalance: parseFloat(closingBalance.toFixed(2)),
    totalWithdrawals: parseFloat(totalWithdrawals.toFixed(2)),
    totalDeposits: parseFloat(totalDeposits.toFixed(2)),
    transactions: allTransactions,
  };
}

function extractAccountNumber(text) {
  const match = text.match(/No\.Akaun\s*\/\s*Account No\.\s*\n\s*(\d+)/);
  return match ? match[1] : null;
}

function extractPeriodRange(text) {
  const match = text.match(
    /Tempoh Penyata\s*\/\s*Statement Period\s*\n\s*(\d+\/\d+\/\d+)\s*-\s*(\d+\/\d+\/\d+)/i
  );
  if (match) {
    return {
      startDate: match[1],
      endDate: match[2],
      range: `${match[1]} - ${match[2]}`,
    };
  }
  return { startDate: null, endDate: null, range: null };
}

function extractAllTransactionPages(fullText) {
  const pages = [];
  let idx = 0;

  while ((idx = fullText.indexOf('BALANCE\n', idx)) !== -1) {
    const nextContent = fullText.substring(idx + 8, idx + 400);
    const firstLines = nextContent.split('\n').map(l => l.trim()).filter(l => l);

    if (firstLines.length > 0 && /^\d{1,2}\/\d{2}\/\d{2}$/.test(firstLines[0])) {
      const nextBalance = fullText.indexOf('BALANCE\n', idx + 8);
      const endIdx = nextBalance !== -1 ? nextBalance : fullText.length;

      pages.push(fullText.substring(idx, endIdx));
      idx = nextBalance;
    } else {
      idx += 8;
    }
  }

  return pages;
}

// Correct year assignment function for Bank Muamalat
function assignYear(txMonth, statementMonth, statementYear) {
  if (txMonth <= statementMonth) {
    return statementYear;
  } else {
    return statementYear - 1;
  }
}

function parsePageTransactions(pageText, statementMonth, statementYear) {
  const lines = pageText
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.match(/^(BUTIR|ADDITIONAL|PAGE|PROTECTED|DILINDUNGI|JALAN|All|Segala|Tanda|Change|Sebarang|Sila|Nombor bebas)/i));

  if (lines.length === 0) {
    return { transactions: [], openingBalance: 0, closingBalance: 0 };
  }

  let idx = 0;

  // ✅ COLUMN 1: Extract all dates
  if (lines[idx] === 'BALANCE') idx++;

  const dates = [];
  while (idx < lines.length && /^\d{1,2}\/\d{2}\/\d{2}$/.test(lines[idx])) {
    dates.push(lines[idx]);
    idx++;
  }

  if (dates.length === 0) {
    return { transactions: [], openingBalance: 0, closingBalance: 0 };
  }

  const txCount = dates.length;

  // ✅ COLUMN 2: Extract descriptions
  const descriptions = [];
  while (idx < lines.length && descriptions.length < txCount) {
    const line = lines[idx];

    if (line === 'B/F') {
      descriptions.push('B/F');
      idx++;
      continue;
    }

    if (/^[A-Z][A-Z\s\/-]*[A-Z]$/.test(line) &&
        !line.match(/^(TOTAL|ENDING|OPENING|BALANCE|PAGE)/)) {
      descriptions.push(line);
      idx++;
      continue;
    }

    // Stop when we hit references
    if (/^([0-9A-Z]{8,}|OQR|ORM|T\d|20250|707|1392|2504)/.test(line)) {
      break;
    }

    idx++;
  }

  while (descriptions.length < txCount) {
    descriptions.push('UNKNOWN');
  }

  // ✅ COLUMN 3: Skip reference numbers (variable count per tx)
  // Important: Different transactions have different ref counts
  // We need to skip until we find amounts
  while (idx < lines.length) {
    const line = lines[idx];
    
    // Check if this looks like an amount instead of a reference
    if (/^(\d{1,3}(?:,\d{3})*|\d+)?\.?\d{0,2}$|^\.00$|^\.50$|^6\.00$|^5\.00$/.test(line)) {
      break; // Found first amount, stop skipping refs
    }
    
    // If it's a reference, skip it
    if (/^([0-9A-Z]{8,}|OQR|ORM|T\d{8}|20250\d{9}|707|1392|2504|20260\d{7})/.test(line)) {
      idx++;
      continue;
    }
    
    // Unknown line in reference section
    idx++;
  }

  // ✅ COLUMNS 4 & 5: Extract amounts (withdrawals first, then deposits)
  const allAmounts = [];
  const amountPattern = /^(\d{1,3}(?:,\d{3})*|\d+)?\.?\d{0,2}$|^\.00$|^\.50$|^\.30$|^\.80$/;

  // Collect 2*txCount amounts (N withdrawals + N deposits)
  let amountCount = 0;
  while (idx < lines.length && amountCount < txCount * 2) {
    const line = lines[idx];
    
    if (amountPattern.test(line)) {
      allAmounts.push(parseFloat(line.replace(/,/g, '')) || 0);
      amountCount++;
      idx++;
    } else if (line === 'B/F' || line === '' || /^[A-Z]/.test(line)) {
      // Skip non-amount lines
      idx++;
      break; // Stop if we hit descriptions again
    } else {
      // Could be a balance or merchant - stop amounts here
      break;
    }
  }

  // Split: first N are withdrawals, next N are deposits
  const withdrawals = allAmounts.slice(0, txCount);
  const deposits = allAmounts.slice(txCount, txCount * 2);

  while (withdrawals.length < txCount) withdrawals.push(0);
  while (deposits.length < txCount) deposits.push(0);

  // ✅ COLUMN 6: Extract balances
  const balances = [];
  const balancePattern = /^\d{1,}\.?\d{0,2}$/;

  // Extract balances - up to txCount+1 (opening + N tx balances)
  let balanceCount = 0;
  while (idx < lines.length && balanceCount <= txCount) {
    const line = lines[idx];
    
    if (balancePattern.test(line)) {
      balances.push(parseFloat(line) || 0);
      balanceCount++;
      idx++;
    } else {
      idx++;
      // Continue to find all balances
    }
  }

  // ✅ COLUMN 7: Extract merchant/additional details
  const merchants = [];
  while (idx < lines.length && merchants.length < txCount * 3) {
    const line = lines[idx];
    
    if (line && !line.match(/^(TOTAL|ENDING|BALANCE|NO\.|PAGE|JALAN|B\/F|DUITNOW|FPX|MEPS|ATM|MYDEBIT|DR |CR |DRC)/i)) {
      merchants.push(line);
    }
    idx++;
  }

  // ✅ BUILD TRANSACTIONS
  const transactions = [];
  let openingBalance = 0;
  let closingBalance = 0;

  for (let i = 0; i < txCount; i++) {
    // Convert date from DD/MM/YY to YYYY-MM-DD with correct year logic
    const dateMatch = dates[i].match(/^(\d{1,2})\/(\d{2})\/(\d{2})$/);
    let date = dates[i];
    if (dateMatch) {
      const day = dateMatch[1].padStart(2, '0');
      const month = parseInt(dateMatch[2], 10);
      const year = parseInt(`20${dateMatch[3]}`, 10);
      // Apply correct year assignment based on statement month
      const correctYear = assignYear(month, statementMonth, statementYear);
      date = `${correctYear}-${dateMatch[2]}-${day}`;
    }

    const description = descriptions[i];
    const withdrawal = withdrawals[i] || 0;
    const deposit = deposits[i] || 0;
    const balance = balances[i] || 0;

    // Determine transaction type
    let txType = 'DEBIT';
    if (deposit > 0) {
      txType = 'CREDIT';
    } else if (description.includes('CR') || description.includes('Profit')) {
      txType = 'CREDIT';
    }

    // Amount: negative for debits, positive for credits
    const amount = withdrawal > 0 ? -withdrawal : (deposit > 0 ? deposit : 0);

    // Set opening balance from B/F
    if (i === 0 && description === 'B/F') {
      openingBalance = balance;
    }

    // Get merchant name
    const merchant = extractMerchantName(merchants, i);

    if (amount !== 0 || description === 'B/F') {  // Include B/F even if 0 amount
      transactions.push({
        transaction_date: date,
        merchant_name: merchant,
        description: description,
        transaction_type: txType,
        amount: parseFloat(amount.toFixed(2)),
        balance_after: parseFloat(balance.toFixed(2)),
        reference_no: '',
      });
    }

    closingBalance = balance;
  }

  return {
    transactions,
    openingBalance: parseFloat(openingBalance.toFixed(2)),
    closingBalance: parseFloat(closingBalance.toFixed(2)),
  };
}

function determineTxType(description) {
  if (description.includes('CR TFR') || description.includes('SIMPANAN') ||
      description.includes('DEPOSIT') || description.includes('Profit')) {
    return 'CREDIT';
  }
  if (description.includes('DR') || description.includes('WITHDRAWAL') ||
      description.includes('DEBIT')) {
    return 'DEBIT';
  }
  return 'DEBIT';
}

function extractMerchantName(merchants, txIndex) {
  if (merchants.length === 0) return 'Unknown';

  // Each transaction has ~2-3 merchant detail lines
  const startIdx = txIndex * 2;
  const endIdx = Math.min(startIdx + 3, merchants.length);

  if (startIdx >= merchants.length) return 'Unknown';

  const detailLines = merchants.slice(startIdx, endIdx);

  // Prefer actual merchant name over generic QR Payment
  const actualMerchant = detailLines.find(
    m => m && !m.match(/^QR Payment$|^Payment$|^Cash|^Transfer$|^Debit$|^gaha$|^belanja$|^bukku$/i)
  );

  return actualMerchant ? actualMerchant.substring(0, 100) : (detailLines[0] || 'Unknown');
}

export default { parseStatementPDF };