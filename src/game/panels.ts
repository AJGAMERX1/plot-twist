import './panels.css'
import {
  achievements,
  level,
  loot,
  profile as pr,
  required,
  save,
  skins,
  themes,
  trails,
} from './profile'
import { icon } from './icons'

const titles = {
  settings: 'Settings',
  profile: 'Player profile',
  locker: 'Locker',
  theme: 'Battlefield theme',
}
type Kind = keyof typeof titles
type Slider = 'effects' | 'music' | 'scale'

function switchRow(key: 'muted' | 'reduce', name: string) {
  return `<label class="pref-row"><span>${name}</span>
    <input type="checkbox" name="${key}" role="switch" ${pr[key] ? 'checked' : ''}></label>`
}

function slider(key: Slider, title: string) {
  const value = key === 'scale' ? pr.scale : Math.round(100 * pr[key])
  const bounds = key === 'scale' ? 'min="90" max="130" step="5"' : 'min="0" max="100"'
  return `<div class="pref-slider">
    <label for="pref-${key}">${title}</label>
    <input type="range" id="pref-${key}" name="${key}" ${bounds} value="${value}" aria-valuetext="${value}%">
    <output for="pref-${key}">${value}%</output></div>`
}

function settings() {
  return `<section>
    <h3>${icon('Volume2', 20)} Audio</h3>
    ${switchRow('muted', 'Mute all sounds')}
    ${slider('effects', 'Sound effects')}
    ${slider('music', 'Music')}
  </section>
  <section>
    <h3>${icon('Settings', 20)} Display</h3>
    ${switchRow('reduce', 'Reduce motion')}
    ${slider('scale', 'Text size')}
    <label class="pref-row">Theme
      <select name="theme">${themes.map((s, i) => `<option value="${i}" ${pr.theme === i ? 'selected' : ''}>${s}</option>`).join('')}</select>
    </label>
  </section>`
}

function xpBar() {
  const xp = Math.max(0, Number(pr.xp) || 0)
  return `<div class="xp-panel">
    <b>Level ${level()}</b>
    <progress aria-label="XP toward level ${level() + 1}" max="100" value="${xp % 100}"></progress>
    <span>${xp % 100} / 100 XP</span>
  </div>`
}

function profile() {
  const marks = ['Target', 'TrendingUp', 'Wind', 'Zap', 'Flag', 'CalendarDays']
  return `<form class="profile-name">
    <div class="portrait"><img src="./blue.png" style="filter:${skins[pr.equipment[0]]}" alt=""></div>
    <div><label for="pref-name">Name</label>
    <input id="pref-name" maxlength="18" autocomplete="off" autocapitalize="words" spellcheck="false"></div>
    <button type="submit" class="icon primary" aria-label="Save name" title="Save name">${icon('Check')}</button>
  </form>
  ${xpBar()}
  <section>
    <h3>${icon('Trophy', 20)} Achievements <span>${achievements.filter((_, i) => pr.badges.includes(i)).length} / ${achievements.length}</span></h3>
    <ul class="badge-list">${achievements
      .map(([name, description], i) => {
        const earned = pr.badges.includes(i)
        return `<li class="${earned ? 'won' : ''}">
        <span>${icon(marks[i], 20)}</span>
        <div><b>${name}</b><p>${description}</p></div>
        <span role="img" aria-label="${earned ? 'Unlocked' : 'Locked'}">${icon(earned ? 'Check' : 'Lock', 17)}</span>
      </li>`
      })
      .join('')}</ul>
  </section>`
}

const check = '<span class="chosen">' + icon('Check', 14) + '</span>'

function theme() {
  return `<div class="paper-options" role="group" aria-label="Battlefield theme">${themes
    .map(
      (name, i) =>
        `<button type="button" data-choice="${i}" aria-pressed="${pr.theme === i}">
      <span class="paper-sample" aria-hidden="true">
        <svg viewBox="0 0 168 96">
          <path d="M0 48H168M84 0V96" stroke="var(--axis)" stroke-width="1.5"/>
          <path d="M12 72C51 72 37 21 78 21S108 63 156 63" stroke="var(--trace)" stroke-linecap="round" fill="none" stroke-width="4"/>
          <circle cx="78" cy="21" r="5.8" fill="#ffcf32" stroke="#172841" stroke-width="2"/>
        </svg>
      </span>
      <span>${name}</span>${check}
    </button>`,
    )
    .join('')}</div>`
}

function burst(index: number) {
  const colors = ['#0486ee', '#f44230', '#8d45e9', '#079578', '#be5312', '#d52681', '#53710c', '#505673']
  return Array.from({ length: 18 }, (_, i) => {
    const radius = 5 + ((i * 7) % 19)
    const x = 40 + 1.4 * radius * Math.cos(i * 2.4),
      y = 25 + radius * Math.sin(i * 2.4)
    const color = ['#173355', '#088aea', '#088aea', '#ffc322'][i % 4]
    if (index === 2)
      return `<rect x="${x}" y="${y}" width="8" height="3.8" transform="rotate(${i * 38} ${x} ${y})" fill="${colors[i % 8]}"/>`
    if (index === 1)
      return `<path d="M-4 0H4M0-4V4" stroke="${color}" stroke-width="2.8" stroke-linecap="round" transform="translate(${x} ${y}) rotate(${i * 32})"/>`
    return `<circle cx="${x}" cy="${y}" r="${1.2 + (i % 4)}" fill="${index === 3 ? '#ffdc13' : color}"/>`
  }).join('')
}

function sample(group: number, i: number) {
  if (!group) return `<img src="./blue.png" style="filter:${skins[i]}" alt="">`
  const color = trails[i] || '#0486ee'
  const ink = `<path d="M7 39Q21 37 28 25T49 17T73 12" stroke="${color}" stroke-width="5" stroke-linecap="round" fill="none"/>
    <circle cx="73" cy="12" r="5" fill="white" stroke="${color}" stroke-width="3"/>`
  return `<svg aria-hidden="true" viewBox="0 0 80 50" style="--glow:${group === 1 ? color : '#ffa000'}">${group === 1 ? ink : burst(i)}</svg>`
}

function locker() {
  return (
    xpBar() +
    loot
      .map(
        (options, group) => `
    <section class="gear">
      <h3>${['Soldier', 'Ink trail', 'Explosion'][group]}</h3>
      <div role="group" aria-label="${['Soldier skin', 'Ink trail', 'Explosion style'][group]}" data-group="${group}">
        ${options
          .map((name, i) => {
            const need = required[group][i]
            const locked = level() < need
            return `<button type="button" data-choice="${i}" aria-pressed="${pr.equipment[group] === i}" ${locked ? 'disabled' : ''}>
            ${sample(group, i)}
            <span>${name}</span>
            ${locked ? `<small aria-label="Unlocks at level ${need}">${icon('Lock', 12)} Lv ${need}</small>` : check}
          </button>`
          })
          .join('')}
      </div>
    </section>`,
      )
      .join('')
  )
}

export function panel(kind: Kind, dialog: HTMLDialogElement, refresh: () => void): void {
  const content = { profile, settings, theme, locker }[kind]
  dialog.className = 'personal'
  dialog.innerHTML = `<header>
    <h2>${titles[kind]}</h2>
    <button type="button" class="icon" data-do="dismiss" aria-label="Close">${icon('X')}</button>
  </header>${content()}`

  function update() {
    save()
    refresh()
  }
  if (kind === 'settings') {
    const mute = dialog.querySelector<HTMLInputElement>('input[name=muted]')!
    const reduce = dialog.querySelector<HTMLInputElement>('input[name=reduce]')!
    const select = dialog.querySelector('select')!
    const audio = dialog.querySelectorAll<HTMLInputElement>('input[type=range]:not([name=scale])')
    const syncMute = () =>
      audio.forEach((el) => {
        el.disabled = mute.checked
      })
    syncMute()
    mute.addEventListener('change', () => {
      pr.muted = mute.checked
      syncMute()
      update()
    })
    reduce.addEventListener('change', () => {
      pr.reduce = reduce.checked
      update()
    })
    select.addEventListener('change', () => {
      pr.theme = Number(select.value)
      update()
    })
    dialog.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((el) => {
      el.addEventListener('input', () => {
        const key = el.name as Slider
        pr[key] = key === 'scale' ? el.valueAsNumber : el.valueAsNumber / 100
        el.setAttribute('aria-valuetext', el.value + '%')
        el.nextElementSibling!.textContent = el.value + '%'
        update()
      })
    })
  }
  if (kind === 'profile') {
    const form = dialog.querySelector('form')!
    const input = form.querySelector('input')!
    input.value = pr.name
    function commit() {
      input.value = input.value.replace(/[<>]/g, '').trim() || pr.name
      if (input.value === pr.name) return
      pr.name = input.value
      update()
    }
    input.addEventListener('change', commit)
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      commit()
      input.blur()
    })
  }
  dialog.querySelectorAll<HTMLButtonElement>('button[data-choice]').forEach((button) => {
    button.addEventListener('click', () => {
      const group = button.parentElement!
      const value = Number(button.dataset.choice)
      if (kind === 'locker') pr.equipment[Number(group.dataset.group)] = value
      else pr.theme = value
      group
        .querySelectorAll('button')
        .forEach((b) => b.setAttribute('aria-pressed', String(b === button)))
      update()
    })
  })
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
