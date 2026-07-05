// Detects a staff salary payment from a bank statement merchant/description line.
//
// Bank lines for staff pay usually end with a keyword that tells us what kind of
// payment it is, e.g.:
//   "MOHD SOFIAN BIN CHE ABDULLAH ADV"           -> advance
//   "NAZIRAH BINTI ZAWAWI BALANCE SALARY"        -> balance salary
//   "WAN AHMAD MUSTAQIM B SALARY"                 -> salary
//
// We strip that keyword to get the person's name (used to group payments per
// staff member) and return the payment type. The user can always correct both
// on the Transactions page — this only provides the pre-filled suggestion.

// Order matters: more specific patterns first (BALANCE SALARY before SALARY).
const SUFFIXES = [
  { re: /\s+BALANCE\s+SALARY\s*$/i, type: 'BALANCE' },
  { re: /\s+BAKI\s+GAJI\s*$/i,      type: 'BALANCE' },
  { re: /\s+BALANCE\s*$/i,          type: 'BALANCE' },
  { re: /\s+ADVANCE\s*$/i,          type: 'ADVANCE' },
  { re: /\s+ADV\s*$/i,              type: 'ADVANCE' },
  { re: /\s+PENDAHULUAN(?:\s+GAJI)?\s*$/i, type: 'ADVANCE' },
  { re: /\s+SALARY\s*$/i,           type: 'SALARY'  },
  { re: /\s+GAJI\s*$/i,             type: 'SALARY'  },
];

export function detectStaffPayment(merchantName) {
  if (!merchantName) return { staff_name: '', payment_type: 'SALARY' };
  const name = String(merchantName).trim();

  for (const { re, type } of SUFFIXES) {
    if (re.test(name)) {
      return { staff_name: name.replace(re, '').trim(), payment_type: type };
    }
  }
  // Staff-related payment with no explicit keyword: assume plain salary, keep the
  // whole name as the person. (User can adjust.)
  return { staff_name: name, payment_type: 'SALARY' };
}

// The allowed payment types, shared so the API can validate.
export const PAYMENT_TYPES = ['SALARY', 'ADVANCE', 'BALANCE'];

// Works out which month's salary a payment is FOR, given its type and the date it
// was paid. This company pays salary early in the FOLLOWING month, while advances
// are taken within the same month:
//   - ADVANCE paid in March  -> salary month = March   (same month)
//   - SALARY / BALANCE in March -> salary month = February (previous month)
// Returns 'YYYY-MM' or null.
export function computeSalaryMonth(paymentType, transactionDate) {
  if (!transactionDate) return null;
  const ym = String(transactionDate).slice(0, 7); // 'YYYY-MM'
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return null;
  if (paymentType === 'ADVANCE') return ym;
  const d = new Date(y, m - 2, 1); // previous month (m is 1-based)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
