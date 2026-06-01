export function isWorkingDay(dateString) {
  const day = new Date(dateString).getDay();
  return day !== 5;
}

export function getDayWeight(dateString) {
  const day = new Date(dateString).getDay();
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
  return [0, 1, 2, 3, 4, 5, 6];
}

export function isOffDay(dateString) {
  const day = new Date(dateString).getDay();
  return day === 5;
}

export function isHalfDay(dateString) {
  const day = new Date(dateString).getDay();
  return day === 6;
}
