// Settings search — local, offline index over every setting row.
// Matches in BOTH English and Persian regardless of UI language, so a
// Persian-speaking user can type «تم» even while the UI is English.

type SettingsCatId=string

export interface SettingsSearchItem {
  cat: SettingsCatId
  /** row anchor (SettingsRow rowId) — scrolls to + flashes the row */
  rowId?: string
  title: { en: string; fa: string }
  keywords: { en: string[]; fa: string[] }
}

const INDEX: SettingsSearchItem[] = [
  // general
  { cat: 'general', rowId: 'profile', title: { en: 'Profile name', fa: 'نام پروفایل' }, keywords: { en: ['username', 'name', 'display'], fa: ['نام', 'نام کاربری', 'پروفایل'] } },
  { cat: 'general', rowId: 'restore-view', title: { en: 'Open where you left off', fa: 'ادامه از جای قبل' }, keywords: { en: ['startup', 'last screen', 'launch', 'open'], fa: ['شروع', 'آخرین صفحه', 'اجرای برنامه'] } },
  { cat: 'general', rowId: 'remember-playback', title: { en: 'Remember playback', fa: 'به خاطر سپردن پخش' }, keywords: { en: ['queue', 'restore', 'session', 'persist'], fa: ['صف', 'بازیابی', 'حافظه پخش'] } },
  { cat: 'general', rowId: 'remember-position', title: { en: 'Resume where you left off', fa: 'ادامه از لحظه توقف' }, keywords: { en: ['position', 'resume', 'continue', 'pause'], fa: ['ادامه', 'موقعیت', 'توقف'] } },
  { cat: 'general', rowId: 'confirm', title: { en: 'Confirmation dialogs', fa: 'دیالوگ‌های تأیید' }, keywords: { en: ['confirm', 'delete', 'danger'], fa: ['تأیید', 'حذف', 'خطر'] } },
  { cat: 'general', rowId: 'density', title: { en: 'Interface density', fa: 'تراکم رابط' }, keywords: { en: ['density', 'compact', 'spacing', 'layout'], fa: ['تراکم', 'فشرده', 'فاصله'] } },
  // playback
  { cat: 'playback', rowId: 'auto-advance', title: { en: 'Continue to the next track', fa: 'ادامه به آهنگ بعدی' }, keywords: { en: ['autoplay', 'next', 'advance', 'stop after'], fa: ['پخش خودکار', 'بعدی', 'ادامه'] } },
  { cat: 'playback', rowId: 'fade', title: { en: 'Fade between tracks', fa: 'محو بین آهنگ‌ها' }, keywords: { en: ['crossfade', 'fade', 'transition', 'smooth'], fa: ['کراس‌فید', 'محو', 'فید', 'گذر'] } },
  { cat: 'playback', rowId: 'fade-ms', title: { en: 'Fade length', fa: 'طول محو' }, keywords: { en: ['duration', 'ms', 'crossfade length'], fa: ['مدت', 'طول'] } },
  { cat: 'playback', rowId: 'normalize', title: { en: 'Volume normalization', fa: 'نرمال‌سازی بلندی صدا' }, keywords: { en: ['normalization', 'replaygain', 'loudness', 'volume'], fa: ['نرمال', 'بلندی', 'صدا'] } },
  { cat: 'playback', rowId: 'normalize-strength', title: { en: 'Normalization strength', fa: 'شدت نرمال‌سازی' }, keywords: { en: ['strength', 'compressor'], fa: ['شدت'] } },
  { cat: 'playback', rowId: 'speed', title: { en: 'Playback speed', fa: 'سرعت پخش' }, keywords: { en: ['speed', 'rate', 'tempo'], fa: ['سرعت'] } },
  { cat: 'playback', rowId: 'sleep', title: { en: 'Sleep timer', fa: 'تایمر خواب' }, keywords: { en: ['sleep', 'timer'], fa: ['خواب', 'تایمر'] } },
  { cat: 'playback', rowId: 'eq', title: { en: 'Equalizer', fa: 'اکولایزر' }, keywords: { en: ['eq', 'bass', 'treble', 'bands', 'preset'], fa: ['اکولایزر', 'باس', 'پریست'] } },
  // audio
  { cat: 'audio', rowId: 'output', title: { en: 'Output device', fa: 'دستگاه خروجی' }, keywords: { en: ['output', 'device', 'speaker', 'headphone', 'routing'], fa: ['خروجی', 'دستگاه', 'اسپیکر', 'هدفون'] } },
  { cat: 'audio', rowId: 'audio-eq', title: { en: 'Equalizer', fa: 'اکولایزر' }, keywords: { en: ['eq', 'audio', 'sound'], fa: ['اکولایزر', 'صدا'] } },
  // library
  { cat: 'library', rowId: 'scan-startup', title: { en: 'Scan on startup', fa: 'اسکن هنگام شروع' }, keywords: { en: ['scan', 'startup', 'discover', 'automatic', 'new music'], fa: ['اسکن', 'شروع', 'کشف خودکار', 'موسیقی جدید'] } },
  { cat: 'library', rowId: 'scan-focus', title: { en: 'Scan when you return', fa: 'اسکن هنگام بازگشت' }, keywords: { en: ['focus', 'scan', 'automatic'], fa: ['فوکس', 'اسکن'] } },
  { cat: 'library', rowId: 'scan-periodic', title: { en: 'Periodic scan', fa: 'اسکن دوره‌ای' }, keywords: { en: ['interval', 'periodic', 'background'], fa: ['دوره‌ای', 'پس‌زمینه'] } },
  { cat: 'library', rowId: 'detect-removed', title: { en: 'Detect removed files', fa: 'تشخیص فایل‌های حذف‌شده' }, keywords: { en: ['missing', 'removed', 'deleted files'], fa: ['حذف‌شده', 'گم‌شده', 'فایل'] } },
  { cat: 'library', rowId: 'update-metadata', title: { en: 'Update metadata automatically', fa: 'به‌روزرسانی خودکار متادیتا' }, keywords: { en: ['tags', 'metadata', 'artwork refresh'], fa: ['تگ', 'متادیتا', 'کاور'] } },
  { cat: 'library', rowId: undefined, title: { en: 'Authorized locations', fa: 'محل‌های مجاز' }, keywords: { en: ['folder', 'location', 'permission', 'add music', 'rescan', 'import'], fa: ['پوشه', 'محل', 'اجازه', 'افزودن موسیقی'] } },
  // appearance
  { cat: 'appearance', rowId: 'theme', title: { en: 'Theme', fa: 'پوسته' }, keywords: { en: ['theme', 'dark', 'light', 'system', 'mode'], fa: ['تم', 'پوسته', 'تیره', 'روشن', 'سیستم'] } },
  { cat: 'appearance', rowId: 'accent', title: { en: 'Accent color', fa: 'رنگ تأکیدی' }, keywords: { en: ['accent', 'color', 'mint', 'violet', 'cyan', 'rose', 'amber'], fa: ['رنگ', 'تأکیدی', 'نعنایی', 'بنفش'] } },
  { cat: 'appearance', rowId: 'text-scale', title: { en: 'Text size', fa: 'اندازه متن' }, keywords: { en: ['text', 'font size', 'bigger', 'scale'], fa: ['متن', 'فونت', 'بزرگ'] } },
  { cat: 'appearance', rowId: 'artwork', title: { en: 'Artwork shape', fa: 'شکل کاورها' }, keywords: { en: ['artwork', 'cover', 'circle', 'rounded'], fa: ['کاور', 'عکس آلبوم', 'دایره'] } },
  // accessibility
  { cat: 'accessibility', rowId: 'motion', title: { en: 'Motion', fa: 'حرکت' }, keywords: { en: ['motion', 'animation', 'reduced', 'accessibility'], fa: ['حرکت', 'انیمیشن', 'کاهش', 'دسترس'] } },
  { cat: 'accessibility', rowId: 'contrast', title: { en: 'Higher contrast', fa: 'کنتراست بالاتر' }, keywords: { en: ['contrast', 'readability'], fa: ['کنتراست', 'خوانا'] } },
  // language
  { cat: 'language', rowId: 'lang', title: { en: 'Language', fa: 'زبان' }, keywords: { en: ['language', 'english', 'persian', 'farsi', 'rtl'], fa: ['زبان', 'فارسی', 'انگلیسی'] } },
  { cat: 'language', rowId: 'font', title: { en: 'App font', fa: 'فونت برنامه' }, keywords: { en: ['font', 'typeface', 'nastaliq', 'vazir'], fa: ['فونت', 'نستعلیق', 'وزیرمتن'] } },
  { cat: 'language', rowId: 'persian-digits', title: { en: 'Persian numerals', fa: 'اعداد فارسی' }, keywords: { en: ['digits', 'numbers', 'persian numerals'], fa: ['اعداد', 'ارقام', 'فارسی'] } },
  // notifications
  { cat: 'notifications', rowId: 'toasts', title: { en: 'In-app notifications', fa: 'اعلان‌های درون‌برنامه‌ای' }, keywords: { en: ['toast', 'notification', 'popup'], fa: ['اعلان', 'توست'] } },
  { cat: 'notifications', rowId: 'media-session', title: { en: 'Media notifications', fa: 'اعلان‌های رسانه' }, keywords: { en: ['media session', 'lock screen', 'media keys', 'notification'], fa: ['رسانه', 'قفل صفحه', 'اعلان'] } },
  // keyboard
  { cat: 'keyboard', rowId: 'shortcuts', title: { en: 'Keyboard shortcuts', fa: 'میانبرهای کیبورد' }, keywords: { en: ['keyboard', 'shortcut', 'hotkey', 'keys'], fa: ['کیبورد', 'میانبر', 'کلید'] } },
  // privacy
  { cat: 'privacy', title: { en: 'Privacy & permissions', fa: 'حریم خصوصی و دسترسی‌ها' }, keywords: { en: ['privacy', 'permission', 'access', 'revoke', 'local', 'offline'], fa: ['حریم خصوصی', 'اجازه', 'دسترسی', 'لوکال', 'آفلاین'] } },
  // storage
  { cat: 'storage', title: { en: 'Storage usage', fa: 'فضای ذخیره' }, keywords: { en: ['storage', 'space', 'cache', 'quota'], fa: ['حافظه', 'فضا', 'کش'] } },
  { cat: 'storage', rowId: 'clear-art', title: { en: 'Clear artwork cache', fa: 'پاک‌کردن حافظه کاورها' }, keywords: { en: ['artwork', 'cache', 'clear', 'covers'], fa: ['کاور', 'کش', 'پاک'] } },
  // advanced
  { cat: 'advanced', rowId: 'repair', title: { en: 'Repair library database', fa: 'تعمیر پایگاه داده کتابخانه' }, keywords: { en: ['repair', 'database', 'fix', 'recovery'], fa: ['تعمیر', 'پایگاه داده', 'رفع'] } },
  { cat: 'advanced', rowId: 'reset-player', title: { en: 'Reset playback state', fa: 'بازنشانی وضعیت پخش' }, keywords: { en: ['reset', 'queue', 'history', 'stats'], fa: ['بازنشانی', 'صف', 'تاریخچه'] } },
  { cat: 'advanced', rowId: 'reset-all', title: { en: 'Reset all settings', fa: 'بازنشانی همه تنظیمات' }, keywords: { en: ['reset', 'defaults', 'settings'], fa: ['بازنشانی', 'پیش‌فرض', 'تنظیمات'] } },
  { cat: 'advanced', rowId: 'clear-library', title: { en: 'Clear library', fa: 'پاک‌کردن کتابخانه' }, keywords: { en: ['clear', 'library', 'remove all', 'danger'], fa: ['پاک', 'کتابخانه', 'خطر'] } },
  { cat: 'advanced', rowId: 'debug-log', title: { en: 'Diagnostic logging', fa: 'لاگ عیب‌یابی' }, keywords: { en: ['log', 'debug', 'diagnostics'], fa: ['لاگ', 'دیباگ', 'عیب‌یابی'] } },
  // about
  { cat: 'about', title: { en: 'About Luma', fa: 'درباره لومـا' }, keywords: { en: ['about', 'version', 'license', 'website'], fa: ['درباره', 'نسخه', 'لایسنس'] } },
]

/** Search settings — matches title + keywords in both languages, offline. */
export function searchSettings(query: string): SettingsSearchItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const scored: { item: SettingsSearchItem; score: number }[] = []
  for (const item of INDEX) {
    let score = 0
    for (const lang of ['en', 'fa'] as const) {
      const title = item.title[lang].toLowerCase()
      if (title === q) score = Math.max(score, 100)
      else if (title.startsWith(q)) score = Math.max(score, 80)
      else if (title.includes(q)) score = Math.max(score, 60)
      for (const kw of item.keywords[lang]) {
        const k = kw.toLowerCase()
        if (k === q) score = Math.max(score, 90)
        else if (k.startsWith(q)) score = Math.max(score, 70)
        else if (k.includes(q)) score = Math.max(score, 50)
      }
    }
    if (score > 0) scored.push({ item, score })
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 8).map((s) => s.item)
}
