import pdf from 'pdf-parse';
import fs from 'fs';

// ── KEYWORD DICTIONARY ────────────────────────────────────────────────────────
const TX_KEYWORDS = [
  'DUITNOW OR', 'DUITNOW QR', 'DUITNOW TRANSFER', 'DUITNOW\\.OR', 'DUITNOW',
  'FPX DEBIT', 'Profit Paid', 'DEBIT ADVICE', 'ADVICE DEBIT', 'DRC DEBIT',
  'MYDEBIT PURCHASE S', 'MYDEBIT PURCHASE', 'ATM WITHDRAWAL-SA',
  'MEPS MISCELLANEOUS', 'CR TRF/SAL/MISC/AFT', 'CR TFR/SAL/MISC'
];

export async function parseStatementPDF(filePath) {
  const buffer = fs.readFileSync(filePath);
  const data = await pdf(buffer);
  
  // 1. FLATTEN: Smash the entire text into a single line
  const flatText = data.text.replace(/\s+/g, ' ');

  const result = {
    bankName: 'Bank Muamalat',
    accountNumber: '',
    accountHolder: '', // Rarely cleanly extractable from Muamalat headers, usually embedded in address
    statementDate: '',
    openingBalance: null,
    closingBalance: null,
    totalWithdrawals: 0,
    totalDeposits: 0,
    transactions: [],
  };

  // ── PRE-EXTRACTION: Headers & Balances ──────────────────────────────────────
  const accMatch = flatText.match(/No\.Akaun\s*\/\s*Account No\.\s*(\d{10,14})/i);
  if (accMatch) result.accountNumber = accMatch[1];

  const periodMatch = flatText.match(/Tempoh Penyata\s*\/\s*Statement Period\s*(\d{1,2}\/\d{2}\/\d{4})\s+(\d{1,2}\/\d{2}\/\d{4})/i);
  let statementYear = new Date().getFullYear();
  let statementMonth = new Date().getMonth() + 1;
  if (periodMatch) {
    result.statementDate = `${periodMatch[1]} - ${periodMatch[2]}`;
    // Extract year and month from end date (DD/MM/YYYY)
    const endDateParts = periodMatch[2].split('/');
    statementYear = parseInt(endDateParts[2], 10);
    statementMonth = parseInt(endDateParts[1], 10);
  }

  // Correct year assignment function
  function assignYear(txMonth, statementMonth, statementYear) {
    if (txMonth <= statementMonth) {
      return statementYear;
    } else {
      return statementYear - 1;
    }
  }

  const openBalMatch = flatText.match(/BALANCE\s+B\/F.*?(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})/i);
  if (openBalMatch) result.openingBalance = parseFloat(openBalMatch[1].replace(/,/g, ''));

  const closeBalMatch = flatText.match(/ENDING BALANCE.*?(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})(?=\s*$| Segala)/i);
  if (closeBalMatch) result.closingBalance = parseFloat(closeBalMatch[1].replace(/,/g, ''));

  // 2. CLEAN: Strip out artifacts and fix the `.00` quirk
  let cleanedText = flatText
    // Clean page footers/headers
    .replace(/Segala bilangan dan baki tersebut.*?PAGE\s+\d+/gi, ' ')
    .replace(/بنك معاملات Bank Muamalat PENYATA AKAUN ACCOUNT STATEMENT.*?TRANSAKSI AKAUN\/ACCOUNT TRANSACTION/gi, ' ')
    .replace(/Tempoh Penyata \/ Statement Period \d{1,2}\/\d{2}\/\d{4} \d{1,2}\/\d{2}\/\d{4}/gi, ' ')
    .replace(/No\.Akaun \/Account No\. \d+ Cawangan \/ Branch .*? Matawang \/ Currency MYR/gi, ' ')
    .replace(/TARIKH DATE PERKARA DESCRIPTION NO\.CEK\/RUJ CHEQUE\/REF NO PENGELUARAN WITHDRAWAL SIMPANAN DEPOSIT BAKI BALANCE BUTIR-BUTIR TAMBAHAN ADDITIONAL DETAILS/gi, ' ')
    .replace(/TOTAL\s+ENDING BALANCE.*?(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})/gi, ' ')
    // Fix the Bank Muamalat `.00` quirk
    .replace(/(?:^|\s)\.(\d{2})(?=\s|$)/g, ' 0.$1')
    // Re-normalize spaces after replacements
    .replace(/\s+/g, ' ');

  // 3. STEP 1 SPLIT: Split strictly by Dates
  // Lookahead ensures we don't consume the date string, just split right before it.
  const dateChunks = cleanedText.split(/(?=\b\d{1,2}\/\d{2}\/\d{2}\b)/);

  // Compile Keyword Regex for Step 2 Split
  const keywordRegexStr = `(?=\\b(?:${TX_KEYWORDS.join('|')})\\b)`;
  const keywordSplitRegex = new RegExp(keywordRegexStr, 'i');
  const keywordMatchRegex = new RegExp(`^(${TX_KEYWORDS.join('|')})\\b`, 'i');

  for (const dateChunk of dateChunks) {
    // Validate and extract the date string that anchors this chunk
    const dateMatch = dateChunk.match(/^(\d{1,2})\/(\d{2})\/(\d{2})\b/);
    if (!dateMatch) continue;

    const txDay = dateMatch[1].padStart(2, '0');
    const txMonth = parseInt(dateMatch[2], 10);
    const txYear = assignYear(txMonth, statementMonth, statementYear);
    const dateStr = `${txYear}-${dateMatch[2]}-${txDay}`;
    const chunkAfterDate = dateChunk.substring(dateMatch[0].length);

    // 4. STEP 2 SPLIT: Split by Keywords inside the Date block
    const txChunks = chunkAfterDate.split(keywordSplitRegex);

    for (const txChunk of txChunks) {
      const kwMatch = txChunk.match(keywordMatchRegex);
      if (!kwMatch) continue; // Skip non-transaction fragments

      const keyword = kwMatch[1];
      
      // 5. EXTRACT DATA: Isolate the standard monetary payload [Withdrawal, Deposit, Balance]
      const amountRegex = /(?:^|\s)(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})(?=\s|$)/g;
      const amounts = [];
      let match;
      
      while ((match = amountRegex.exec(txChunk)) !== null) {
        amounts.push(parseFloat(match[1].replace(/,/g, '')));
      }

      // We need at least 3 amounts for a standard Bank Muamalat transaction 
      // Sometimes it grabs 4 if an opening balance bled into the string. We want the first 3 core values.
      if (amounts.length >= 3) {
        const withdrawal = amounts[0];
        const deposit = amounts[1];
        const balance = amounts[2];

        const type = deposit > 0 ? 'CREDIT' : 'DEBIT';
        const amount = deposit > 0 ? deposit : withdrawal;

        // Keep rolling totals
        if (type === 'CREDIT') result.totalDeposits += amount;
        if (type === 'DEBIT') result.totalWithdrawals += amount;

        // Extract a reference number if present
        const refMatch = txChunk.match(/\b([A-Z0-9]{10,})\b/);
        const reference_no = refMatch ? refMatch[1] : '';

        // 6. CLEANUP: Isolate the merchant_name by stripping identified elements
        let merchantName = txChunk.substring(keyword.length);
        
        // Strip amounts
        merchantName = merchantName.replace(/(?:^|\s)(?:\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})(?=\s|$)/g, ' ');
        // Strip long alphanumeric IDs/References
        merchantName = merchantName.replace(/\b[A-Z0-9]{8,}\b/gi, ' ');
        // Strip redundant banking words
        merchantName = merchantName.replace(/\bQR Payment\b/gi, ' ');
        merchantName = merchantName.replace(/\bDuitQR P2P Transfer\b/gi, ' ');
        // Strip stray single letters often left behind by parsers
        merchantName = merchantName.replace(/\b[A-Z]\b/g, ' '); 
        
        merchantName = merchantName.replace(/\s+/g, ' ').trim();

        // Fallback to keyword if nothing is left
        if (!merchantName) merchantName = keyword;

        result.transactions.push({
          transaction_date: dateStr,
          merchant_name: merchantName,
          description: keyword,
          transaction_type: type,
          amount: amount,
          balance_after: balance,
          reference_no: reference_no,
        });
      }
    }
  }

  // Format Float issues
  result.totalWithdrawals = parseFloat(result.totalWithdrawals.toFixed(2));
  result.totalDeposits = parseFloat(result.totalDeposits.toFixed(2));

  return result;
}

export default { parseStatementPDF };