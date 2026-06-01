export function isWorkingDay(dateString) {
  const date = new Date(dateString + 'T00:00:00Z');
  const day = date.getUTCDay();
  return day !== 5;
}

export function getDayWeight(dateString) {
  const date = new Date(dateString + 'T00:00:00Z');
  const day = date.getUTCDay();
  if (day === 5) return 0;
  if (day === 6) return 0.5;
  return 1;
}

export function countWorkingDays(monthYear) {
  const [y, m] = monthYear.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  let total = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    total += getDayWeight(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return total;
}

export function getWorkWeekDays() {
  return [
    { day: 0, name: 'Sunday', weight: 1 },
    { day: 1, name: 'Monday', weight: 1 },
    { day: 2, name: 'Tuesday', weight: 1 },
    { day: 3, name: 'Wednesday', weight: 1 },
    { day: 4, name: 'Thursday', weight: 1 },
    { day: 5, name: 'Friday', weight: 0, label: 'OFF' },
    { day: 6, name: 'Saturday', weight: 0.5, label: 'Half Day' },
  ];
}
