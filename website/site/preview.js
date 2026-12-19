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
  const clock = (n) =>
    Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0')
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
    panel.classList.toggle('playing', !track.paused)
    button.setAttribute(
      'aria-label',
      track.paused ? 'پخش نمونهٔ Afterglow' : 'مکث نمونهٔ Afterglow',
    )
  }
  async function listen() {
    error.textContent = ''
    try {
      await track.play()
    } catch (e) {
      if (e.name !== 'AbortError')
        error.textContent = 'پخش نمونه ممکن نشد. دوباره امتحان کن.'
      show()
    }
  }
  button.addEventListener('click', () =>
    track.paused ? listen() : track.pause(),
  )
  seek.addEventListener('input', () => {
    track.currentTime = +seek.value
    if (track.readyState === 0) listen()
  })
  for (const name of [
    'loadedmetadata',
    'timeupdate',
    'playing',
    'pause',
    'ended',
  ])
    track.addEventListener(name, show)
  window.addEventListener('pagehide', () => track.pause())
})()
