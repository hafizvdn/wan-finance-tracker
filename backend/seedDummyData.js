import { initializeDatabase, getDb, saveToDisk } from './database.js';

const staff = [
  { employee_id: 'WAN-004', name: 'Ahmad Firdaus Bin Abdullah', position: 'Designer', department: 'Creative', base_salary: 2500, bank_name: 'Maybank', status: 'ACTIVE' },
  { employee_id: 'WAN-005', name: 'Nurul Ain Binti Ismail', position: 'Admin', department: 'Operations', base_salary: 1800, bank_name: 'CIMB', status: 'ACTIVE' },
  { employee_id: 'WAN-006', name: 'Mohd Faiz Bin Razali', position: 'Technician', department: 'Production', base_salary: 2200, bank_name: 'Bank Islam', status: 'ACTIVE' },
  { employee_id: 'WAN-007', name: 'Siti Hajar Binti Kamal', position: 'Sales Executive', department: 'Sales', base_salary: 2000, bank_name: 'Maybank', status: 'ACTIVE' },
  { employee_id: 'WAN-008', name: 'Rizwan Bin Othman', position: 'Driver', department: 'Operations', base_salary: 1600, bank_name: 'Bank Rakyat', status: 'ACTIVE' },
];

function isWorkingDay(dateString) {
  const day = new Date(dateString).getDay();
  return day !== 5;
}

function getDayWeight(dateString) {
  const day = new Date(dateString).getDay();
  if (day === 5) return 0;
  if (day === 6) return 0.5;
  return 1;
}

function randomStatus() {
  const rand = Math.random() * 100;
  if (rand < 90) return 'PRESENT';
  if (rand < 95) return 'ABSENT';
  if (rand < 98) return 'HALF_DAY';
  return 'ON_LEAVE';
}

function randomLeaveType() {
  return Math.random() < 0.5 ? 'AL' : 'MC';
}

async function seedData() {
  try {
    console.log('🌱 Starting data seeding...\n');

    const db = await initializeDatabase();
    const syncDb = getDb();

    let staffCount = 0;
    let attendanceCount = 0;
    let advancesCount = 0;
    let payrollCount = 0;

    // ===== SEED STAFF =====
    console.log('📋 Seeding staff...');
    for (const s of staff) {
      const existing = syncDb.prepare('SELECT id FROM staff WHERE employee_id = ?').get(s.employee_id);
      if (!existing) {
        syncDb.prepare(`
          INSERT INTO staff (employee_id, name, position, department, base_salary, bank_name, status)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(s.employee_id, s.name, s.position, s.department, s.base_salary, s.bank_name, s.status);
        staffCount++;
      }
    }
    console.log(`✅ Seeded ${staffCount} staff members\n`);

    // Get all staff for attendance seeding
    const allStaff = syncDb.prepare('SELECT id, name, base_salary FROM staff WHERE status = "ACTIVE"').all();

    // ===== SEED ATTENDANCE =====
    console.log('📅 Seeding attendance records...');
    const months = ['2026-04', '2026-05', '2026-06'];

    for (const month of months) {
      const [year, monthNum] = month.split('-').map(Number);
      const daysInMonth = new Date(year, monthNum, 0).getDate();

      for (let day = 1; day <= daysInMonth; day++) {
        const dateStr = `${month}-${String(day).padStart(2, '0')}`;
        const dayOfWeek = new Date(dateStr).getDay();

        // Skip Friday (off day)
        if (dayOfWeek === 5) continue;

        for (const member of allStaff) {
          const existing = syncDb.prepare(
            'SELECT id FROM attendance_records WHERE staff_id = ? AND date = ?'
          ).get(member.id, dateStr);

          if (!existing) {
            const status = randomStatus();
            const leaveType = status === 'ON_LEAVE' ? randomLeaveType() : null;

            syncDb.prepare(`
              INSERT INTO attendance_records (staff_id, date, status, leave_type, created_by)
              VALUES (?, ?, ?, ?, 'admin')
            `).run(member.id, dateStr, status, leaveType);

            attendanceCount++;

            // Track leave balance if ON_LEAVE
            if (status === 'ON_LEAVE' && leaveType) {
              const balanceExists = syncDb.prepare(
                'SELECT id FROM leave_balance WHERE staff_id = ? AND year = ? AND leave_type = ?'
              ).get(member.id, year, leaveType);

              if (!balanceExists) {
                syncDb.prepare(`
                  INSERT INTO leave_balance (staff_id, year, leave_type, allocated, used)
                  VALUES (?, ?, ?, 14, 1)
                `).run(member.id, year, leaveType);
              } else {
                syncDb.prepare(
                  'UPDATE leave_balance SET used = used + 1 WHERE staff_id = ? AND year = ? AND leave_type = ?'
                ).run(member.id, year, leaveType);
              }
            }
          }
        }
      }
    }
    console.log(`✅ Seeded ${attendanceCount} attendance records\n`);

    // ===== SEED ADVANCES =====
    console.log('💰 Seeding salary advances...');
    const advanceMonths = ['2026-05', '2026-06'];
    const randomStaff = allStaff.sort(() => Math.random() - 0.5).slice(0, 3);

    for (const s of randomStaff) {
      for (const month of advanceMonths) {
        const existing = syncDb.prepare(
          'SELECT id FROM salary_advances WHERE staff_id = ? AND date_requested LIKE ?'
        ).get(s.id, `${month}%`);

        if (!existing) {
          const amount = Math.floor(Math.random() * 5 + 1) * 100; // RM100-500
          const dateRequested = `${month}-${String(Math.floor(Math.random() * 28) + 1).padStart(2, '0')}`;
          const status = month === '2026-05' ? 'DEDUCTED' : 'GIVEN';

          syncDb.prepare(`
            INSERT INTO salary_advances (staff_id, amount, date_requested, status)
            VALUES (?, ?, ?, ?)
          `).run(s.id, amount, dateRequested, status);

          advancesCount++;
        }
      }
    }
    console.log(`✅ Seeded ${advancesCount} salary advances\n`);

    // ===== SEED PAYROLL =====
    console.log('📊 Seeding payroll records...');
    const payrollMonths = [
      { month: '2026-04', status: 'PAID' },
      { month: '2026-05', status: 'CALCULATED' },
    ];

    for (const pm of payrollMonths) {
      for (const s of allStaff) {
        const existing = syncDb.prepare(
          'SELECT id FROM payroll_records WHERE staff_id = ? AND month_year = ?'
        ).get(s.id, pm.month);

        if (!existing) {
          const [year, monthNum] = pm.month.split('-').map(Number);
          const daysInMonth = new Date(year, monthNum, 0).getDate();

          // Calculate working days and absences for the month
          let totalWorkingDays = 0;
          let absenceDays = 0;
          let halfDays = 0;

          for (let day = 1; day <= daysInMonth; day++) {
            const dateStr = `${pm.month}-${String(day).padStart(2, '0')}`;
            const dayOfWeek = new Date(dateStr).getDay();
            if (dayOfWeek === 5) continue;

            const weight = getDayWeight(dateStr);
            totalWorkingDays += weight;

            const record = syncDb.prepare(
              'SELECT status FROM attendance_records WHERE staff_id = ? AND date = ?'
            ).get(s.id, dateStr);

            if (record) {
              if (record.status === 'ABSENT') absenceDays += weight;
              if (record.status === 'HALF_DAY') halfDays += weight;
            }
          }

          const dailyRate = s.base_salary / 22;
          const absenceDeduction = absenceDays * dailyRate;
          const halfDayDeduction = halfDays * (dailyRate / 2);

          // Get advances for this month
          const advances = syncDb.prepare(
            'SELECT COALESCE(SUM(amount), 0) as total FROM salary_advances WHERE staff_id = ? AND status = "GIVEN" AND date_requested <= ?'
          ).get(s.id, `${pm.month}-31`);
          const advancesDeduction = advances?.total || 0;

          const grossSalary = s.base_salary;
          const totalDeductions = absenceDeduction + halfDayDeduction + advancesDeduction;
          const netSalary = Math.round((grossSalary - totalDeductions) * 100) / 100;

          syncDb.prepare(`
            INSERT INTO payroll_records (
              staff_id, month_year, base_salary, absence_days, absence_deduction,
              half_day_count, half_day_deduction, advances_deduction,
              gross_salary, total_deductions, net_salary, status, calculated_by, calculated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'system', CURRENT_TIMESTAMP)
          `).run(
            s.id, pm.month, s.base_salary, absenceDays, Math.round(absenceDeduction * 100) / 100,
            halfDays, Math.round(halfDayDeduction * 100) / 100, advancesDeduction,
            grossSalary, Math.round(totalDeductions * 100) / 100, netSalary, pm.status
          );

          payrollCount++;
        }
      }
    }
    console.log(`✅ Seeded ${payrollCount} payroll records\n`);

    // Save to disk
    saveToDisk();

    // ===== SUMMARY =====
    console.log('═══════════════════════════════════════');
    console.log('✨ SEEDING COMPLETE! ✨');
    console.log('═══════════════════════════════════════');
    console.log(`📊 Summary:`);
    console.log(`  • Staff: ${staffCount} added`);
    console.log(`  • Attendance: ${attendanceCount} records`);
    console.log(`  • Advances: ${advancesCount} records`);
    console.log(`  • Payroll: ${payrollCount} records`);
    console.log('═══════════════════════════════════════\n');
    console.log('Ready to test! 🚀');

  } catch (err) {
    console.error('❌ Seeding failed:', err.message);
    console.error(err.stack);
    process.exit(1);
  }
}

seedData();
