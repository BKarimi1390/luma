const notes = {
  Windows: [
    'ویندوز',
    'ویندوز ۶۴ بیتی. فایل Luma.exe را مستقیم اجرا کن. برنامه با مرورگر سیستم کار می‌کند و امضای ناشر ندارد.',
  ],
  Linux: [
    'لینوکس',
    'بستهٔ نصبی برای اوبونتو و دبیان ۶۴ بیتی روی پردازنده‌های اینتل و AMD. فایل DEB را نصب کن و از منوی برنامه‌ها Luma را باز کن.',
  ],
  Android: [
    'اندروید',
    'APK آزمایشی با امضای تست برای اندروید ۸ به بالا. WebView به‌روز لازم است. این نسخه کنار نسخهٔ ۲.۱.۱ نصب می‌شود و کتابخانهٔ جداگانه دارد.',
  ],
}
function node(parent, tag, text) {
  const el = document.createElement(tag)
  el.textContent = text
  parent.append(el)
  return el
}
const list = document.querySelector('#files')
fetch('/api/releases')
  .then((r) => r.json())
  .then((data) => {
    document.querySelector('#version').textContent = 'v' + data.version
    document.querySelector('#notice').textContent = data.notice
    list.replaceChildren()
    for (const { id, name, size, sha256 } of data.releases) {
      const box = node(list, 'article', '')
      box.className = 'release'
      const desc = node(box, 'div', '')
      node(desc, 'h3', notes[id][0])
      node(desc, 'p', notes[id][1])
      const check = node(desc, 'details', '')
      node(check, 'summary', 'SHA-256')
      node(check, 'code', sha256)
      const link = node(
        box,
        'a',
        '↓ ' +
          name.split('.').pop().toUpperCase() +
          ' · ' +
          (size / 1048576).toFixed(1) +
          ' MB',
      )
      link.className = 'button'
      link.dir = 'ltr'
      link.href = '/downloads/' + name
      link.download = name
    }
  })
  .catch(() => {
    list.textContent =
      'فهرست دانلود در دسترس نیست. لطفاً صفحه را دوباره باز کنید.'
  })
