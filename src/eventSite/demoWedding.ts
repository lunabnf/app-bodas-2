export const demoWeddingTime = "18:00";

function thirdSaturdayOfJuly(year: number): number {
  const firstWeekday = new Date(year, 6, 1).getDay();
  return 1 + ((6 - firstWeekday + 7) % 7) + 14;
}

/** Fecha de la boda de ejemplo: el próximo tercer sábado de julio, para que nunca aparezca pasada. */
export function getDemoWeddingDate(now = new Date()): string {
  const thisYear = now.getFullYear();
  const isPast = new Date(thisYear, 6, thirdSaturdayOfJuly(thisYear) + 1) <= now;
  const year = isPast ? thisYear + 1 : thisYear;
  return `${year}-07-${thirdSaturdayOfJuly(year)}`;
}
