const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

export function getTodayJalaliParts(): {
  formatted: string;
  weekday: string;
  time: string;
} {
  const now = new Date();
  const formatted = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Tehran',
  }).format(now);

  const weekday = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    weekday: 'long',
    timeZone: 'Asia/Tehran',
  }).format(now);

  const time = new Intl.DateTimeFormat('fa-IR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Tehran',
  }).format(now);

  return { formatted, weekday, time };
}

export function getShortJalaliDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Tehran',
  }).format(date);
}

export function formatTehranTime(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('fa-IR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Tehran',
  }).format(date);
}

export function formatDurationPersian(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return `${toPersianDigits(mm)}:${toPersianDigits(ss)}`;
}

export function roleLabelFa(role: string): string {
  switch (role) {
    case 'admin':
      return 'مدیر مدرسه';
    case 'deputy':
      return 'معاون مدرسه';
    case 'teacher':
      return 'معلم';
    case 'student':
      return 'دانش‌آموز';
    case 'parent':
      return 'ولی دانش‌آموز';
    default:
      return 'کاربر';
  }
}

export function gradeLabelFa(grade: string): string {
  switch (grade) {
    case '7':
      return 'پایه هفتم';
    case '8':
      return 'پایه هشتم';
    case '9':
      return 'پایه نهم';
    case 'all':
      return 'همه پایه‌ها';
    default:
      return grade;
  }
}
