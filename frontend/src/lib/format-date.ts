const ID_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

const wibDateTimePartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function extractWIBParts(value: Date | string | null | undefined) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const parts = wibDateTimePartsFormatter.formatToParts(date);
  let day = '';
  let monthNum = 0;
  let year = '';
  let hour = '';
  let minute = '';

  for (const part of parts) {
    switch (part.type) {
      case 'day':
        day = String(Number(part.value));
        break;
      case 'month':
        monthNum = Number(part.value);
        break;
      case 'year':
        year = part.value;
        break;
      case 'hour':
        hour = part.value === '24' ? '00' : part.value.padStart(2, '0');
        break;
      case 'minute':
        minute = part.value.padStart(2, '0');
        break;
    }
  }

  const month = ID_MONTHS_SHORT[monthNum - 1];
  if (!day || !month || !year || !hour || !minute) return null;

  return { day, month, year, hour, minute };
}

/** Format waktu standar WIB tanpa detik: "24 Des 2026, 13.59" */
export function formatDateTimeWIB(value: Date | string | null | undefined, fallback = '—'): string {
  const p = extractWIBParts(value);
  if (!p) return fallback;
  return `${p.day} ${p.month} ${p.year}, ${p.hour}.${p.minute}`;
}

/** Format waktu pengamatan standar: "Pengamatan : 24 Des 2026, 13.59" */
export function formatObservationTime(value: Date | string | null | undefined, fallback = '—'): string {
  return `Pengamatan : ${formatDateTimeWIB(value, fallback)}`;
}

/** Format tanggal saja WIB: "24 Des 2026" */
export function formatDateWIB(value: Date | string | null | undefined, fallback = '—'): string {
  const p = extractWIBParts(value);
  if (!p) return fallback;
  return `${p.day} ${p.month} ${p.year}`;
}
