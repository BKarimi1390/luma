const $ = (s) => document.getElementById(s)
let key = ''
async function api(data) {
  try {
    const r = await fetch('/api/admin', {
      method: data ? 'PUT' : 'GET',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
      },
      body: data && JSON.stringify(data),
    })
    if (!r.ok) {
      $('status').textContent =
        r.status === 503
          ? 'مدیریت غیرفعال است. مالک سرور باید LUMA_ADMIN_KEY را تنظیم کند.'
          : r.status === 401
            ? 'کلید صحیح نیست.'
            : 'شمارهٔ نسخه و اطلاعیه را بررسی کنید.'
      return
    }
    const x = await r.json()
    $('login').hidden = true
    $('editor').hidden = false
    $('version').value = x.version
    $('notice').value = x.notice
    $('options').replaceChildren()
    for (const file of x.releases) {
      const el = document.createElement('label'),
        c = document.createElement('input')
      c.type = 'checkbox'
      c.checked = x.enabled.includes(file.id)
      c.value = file.id
      el.append(c, file.name)
      $('options').append(el)
    }
    $('status').textContent = data ? 'تغییرات ذخیره شد.' : ''
  } catch {
    $('status').textContent = 'اتصال به سرور برقرار نشد.'
  }
}
$('login').onsubmit = (e) => {
  e.preventDefault()
  key = $('key').value
  $('key').value = ''
  api()
}
$('editor').onsubmit = (e) => {
  e.preventDefault()
  api({
    version: $('version').value,
    notice: $('notice').value,
    enabled: Array.from(
      document.querySelectorAll('input:checked'),
      (x) => x.value,
    ),
  })
}
$('exit').onclick = () => {
  key = ''
  location.reload()
}
