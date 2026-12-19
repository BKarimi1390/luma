;(() => {
  const panel = document.querySelector('.audition')
  const track = document.querySelector('#sample')
  const button = document.querySelector('#samplePlay')
  const time = document.querySelector('#sampleTime')
  const seek = panel.querySelector('input')
  const error = document.querySelector('#sampleError')
  const bars = panel.querySelectorAll('i')
  const lines = panel.querySelector('svg g')
  for (let i = 0; i < 38; i++) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute(
      'd',
      `M-80 ${225 + i * 4} C 130 ${25 + i * 11} 195 ${155 - i * 4} 356 ${285 - i * 5} S 570 ${810 - i * 9} 990 ${215 + i * 3}`,
    )
    lines.append(path)
  }
  const stage = panel.querySelector('.stage')
  panel
    .querySelector('.vinyl')
    .addEventListener('animationend', () => panel.classList.add('unpacked'), {
      once: true,
    })
  panel.addEventListener(
    'pointerenter',
    () => panel.classList.add('unpacked'),
    { once: true },
  )
  const cover = panel.querySelector('.pressing')
  const sound = panel.querySelector('#sound')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const clock = (n) =>
    Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0')
  let wanted = !reduced.matches,
    over = false,
    blocked = false,
    visible = true
  let request = 0
  function active() {
    return wanted && !over && visible && !document.hidden
  }
  function show() {
    const total = Number.isFinite(track.duration) ? track.duration : 121
    const elapsed = track.currentTime || 0
    seek.max = String(total)
    seek.value = String(elapsed)
    time.textContent = clock(elapsed) + ' / ' + clock(total)
    seek.setAttribute('aria-valuetext', time.textContent)
    bars.forEach((bar, i) =>
      bar.classList.toggle('heard', i < (elapsed / total) * bars.length),
    )
    const running = active() && (!track.paused || blocked)
    panel.classList.toggle('playing', running)
    panel.classList.toggle('blocked', blocked)
    panel.classList.toggle('ejected', over || !wanted)
    panel.classList.toggle('muted', track.muted || blocked)
    sound.setAttribute(
      'aria-label',
      track.muted || blocked ? 'فعال کردن صدا' : 'قطع صدا',
    )
    sound.title = sound.getAttribute('aria-label')
    const action = running && !blocked ? 'مکث' : 'پخش'
    button.setAttribute('aria-label', action + ' نمونهٔ Afterglow')
    cover.setAttribute('aria-label', (running ? 'مکث' : 'پخش') + ' صفحهٔ موسیقی')
  }
  async function sync() {
    const id = ++request
    error.textContent = ''
    if (!active()) {
      track.pause()
      show()
      return
    }
    show()
    try {
      await track.play()
      if (id === request) blocked = false
    } catch (e) {
      if (id !== request || e.name === 'AbortError') return
      if (e.name === 'NotAllowedError' && !track.muted) {
        track.muted = true
        return sync()
      }
      blocked = e.name === 'NotAllowedError'
      if (!blocked) {
        wanted = false
        error.textContent = 'پخش نمونه ممکن نشد. دوباره امتحان کن.'
      }
    }
    if (id === request) show()
  }
  function toggle(event) {
    wanted = (blocked && event.currentTarget === button) || !active()
    if (wanted) {
      if (blocked) track.muted = false
      blocked = false
      over = false
    }
    sync()
  }
  stage.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return
    over = true
    sync()
  })
  stage.addEventListener('pointerleave', () => {
    if (!over) return
    over = false
    sync()
  })
  button.addEventListener('click', toggle)
  cover.addEventListener('click', toggle)
  sound.addEventListener('click', () => {
    track.muted = !(track.muted || blocked)
    blocked = false
    if (!track.muted) {
      wanted = true
      over = false
    }
    sync()
  })
  seek.addEventListener('input', () => {
    track.currentTime = +seek.value
    if (blocked) {
      track.muted = false
      blocked = false
      sync()
    }
    show()
  })
  for (const name of [
    'loadedmetadata',
    'timeupdate',
    'playing',
    'pause',
    'volumechange',
  ])
    track.addEventListener(name, show)
  document.addEventListener('visibilitychange', sync)
  window.addEventListener('pagehide', () => {
    ++request
    track.pause()
  })
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) sync()
  })
  reduced.addEventListener('change', () => {
    if (reduced.matches) {
      wanted = false
      sync()
    }
  })
  if (track.volume === 1) track.volume = 0.32
  sync()

  bars.forEach((bar, i) => {
    bar.style.setProperty('--delay', -i * 0.081 + 's')
    bar.style.setProperty('--duration', 0.64 + ((i * 7) % 11) * 0.043 + 's')
  })
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      if (visible === entry.isIntersecting) return
      visible = entry.isIntersecting
      panel.classList.toggle('offscreen', !visible)
      sync()
    }).observe(panel)
    const reveal = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) {
            const node = entry.target
            node.classList.add('arrive')
            reveal.unobserve(node)
          }
      },
      { rootMargin: '0px 0px 35px' },
    )
    document
      .querySelectorAll(
        '.showcase,main h2,main article,#faq details,#about p,#about b,footer',
      )
      .forEach((el) => reveal.observe(el))
  }
  let frame = 0
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || reduced.matches) return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      const r = stage.getBoundingClientRect()
      const x = (e.clientX - r.left) / r.width - 0.5
      const y = (e.clientY - r.top) / r.height - 0.5
      cover.style.setProperty('--rx', -y * 12 + 'deg')
      cover.style.setProperty('--ry', x * 14 + 'deg')
      cover.style.setProperty('--glint', x * 115 + '%')
    })
  })
  stage.addEventListener('pointerleave', () => {
    cancelAnimationFrame(frame)
    for (const key of ['--rx', '--ry', '--glint'])
      cover.style.removeProperty(key)
  })
  const gallery = document.querySelector('.showcase')
  let pending = false
  function parallax() {
    if (pending) return
    pending = true
    requestAnimationFrame(() => {
      pending = false
      const rect = gallery.getBoundingClientRect()
      if (rect.top > innerHeight || rect.bottom < 0 || reduced.matches) return
      const t = Math.max(
        -1,
        Math.min(
          1,
          (rect.top + rect.height / 2 - innerHeight / 2) / innerHeight,
        ),
      )
      gallery.style.setProperty('--lift', t * 9 + '%')
      gallery.style.setProperty('--tilt', Math.max(0, t) * 8 + 'deg')
    })
  }
  addEventListener('scroll', parallax, { passive: true })
  addEventListener('resize', parallax)
  parallax()
})()
