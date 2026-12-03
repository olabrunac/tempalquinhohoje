import { useLayoutEffect, useMemo, useRef, useState } from 'react'

// Estado visual de um dia no cartão: verde (SIM), laranja (outro rolê) ou
// vermelho (NÃO / sem marcação). Casa com o que a tela pública mostra.
export type ShareState = 'yes' | 'no' | 'other'

export interface ShareEvent {
  note: string
  instagram?: string | null
}

export interface ShareWeekDay {
  day: string
  num: number
  dow: string
  state: ShareState
  viewing: boolean
  notes: string[]
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const WEEKDAYS_FULL = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']

// Mesma paleta do confete da tela principal (canvas-confetti).
const COLORS = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899']

function isoLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function fmtPtFull(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  const wd = new Date(y, m - 1, d).getDay()
  return `${WEEKDAYS_FULL[wd]}, ${d} de ${MONTHS[m - 1]} de ${y}`
}

// Monta a semana (domingo→sábado) que contém o dia compartilhado. Dias sem
// marcação aparecem como "no" (mesmo default da tela principal). O dia central
// usa o estado/notas que estão na tela (rascunho); os outros vêm do salvo.
export function buildWeek(
  centerDay: string,
  centerState: ShareState,
  centerNotes: string[],
  stateOf: (day: string) => ShareState,
  notesOf: (day: string) => string[],
): ShareWeekDay[] {
  const [y, m, d] = centerDay.split('-').map(Number)
  const center = new Date(y, m - 1, d)
  const sunday = new Date(y, m - 1, d - center.getDay())
  const out: ShareWeekDay[] = []
  for (let i = 0; i < 7; i++) {
    const dt = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + i)
    const key = isoLocal(dt)
    const viewing = key === centerDay
    out.push({
      day: key,
      num: dt.getDate(),
      dow: WEEKDAYS[dt.getDay()],
      state: viewing ? centerState : stateOf(key),
      viewing,
      notes: viewing ? centerNotes : notesOf(key),
    })
  }
  return out
}

// "Calendário da semana: 12 a 18 de outubro" (ou, virando o mês, com os dois meses).
export function fmtWeekRange(week: ShareWeekDay[]): string {
  const [, m1, d1] = week[0].day.split('-').map(Number)
  const [, m2, d2] = week[week.length - 1].day.split('-').map(Number)
  const core = m1 === m2 ? `${d1} a ${d2} de ${MONTHS[m1 - 1]}` : `${d1} de ${MONTHS[m1 - 1]} a ${d2} de ${MONTHS[m2 - 1]}`
  return `Calendário da semana: ${core}`
}

function Confetti() {
  const pieces = useMemo(() => {
    let seed = 7
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
    return Array.from({ length: 90 }, () => ({
      color: COLORS[Math.floor(rnd() * COLORS.length)],
      x: rnd() * 100,
      y: rnd() * 100,
      w: 6 + rnd() * 6,
      h: 11 + rnd() * 9,
      r: Math.round(rnd() * 360),
      o: 0.5 + rnd() * 0.3,
    }))
  }, [])

  return (
    <div className="sc-confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <i
          key={i}
          style={{
            left: `${p.x.toFixed(2)}%`,
            top: `${p.y.toFixed(2)}%`,
            width: `${p.w.toFixed(1)}px`,
            height: `${p.h.toFixed(1)}px`,
            background: p.color,
            transform: `rotate(${p.r}deg)`,
            opacity: p.o.toFixed(2),
          }}
        />
      ))}
    </div>
  )
}

interface ShareCardProps {
  variant: 'feed' | 'story'
  day: string
  state: ShareState
  events: ShareEvent[]
  week: ShareWeekDay[]
}

// Ajuste da nota do cartão do dia. A base começa no tamanho do CSS (16px no feed,
// 16,8px no stories) e desce até caber com um respiro mínimo acima da listinha
// da semana. Depois, cada evento pode encolher até 13% — só quando isso elimina
// uma linha, evitando a sobra órfã de uma palavra/pontuação.
const DAY_NOTE_GAP_MIN = 10
const DAY_NOTE_BASE_MIN = 12
const DAY_NOTE_SHRINK_MAX = 0.13

function fitDayNote(note: HTMLElement, bottom: HTMLElement) {
  const lines = Array.from(note.querySelectorAll<HTMLElement>('.sc-line'))
  const lineCount = (el: HTMLElement) => {
    const lh = parseFloat(getComputedStyle(el).lineHeight) || 1
    return Math.max(1, Math.round(el.getBoundingClientRect().height / lh))
  }
  const gap = () => bottom.getBoundingClientRect().top - note.getBoundingClientRect().bottom

  // Reset antes de medir: o estilo inline de um ajuste anterior tem que sair,
  // senão o `fontSize` computado já viria reduzido e a base nunca voltaria.
  note.style.fontSize = ''
  lines.forEach((el) => {
    el.style.fontSize = ''
  })
  const baseMax = parseFloat(getComputedStyle(note).fontSize) || 16

  // 1) Maior base que deixa o respiro mínimo.
  let base = DAY_NOTE_BASE_MIN
  for (let fs = baseMax; fs >= DAY_NOTE_BASE_MIN; fs -= 0.25) {
    note.style.fontSize = `${fs}px`
    if (gap() >= DAY_NOTE_GAP_MIN) {
      base = fs
      break
    }
  }
  note.style.fontSize = `${base}px`

  // 2) Shrink pontual por evento: só vale a pena se eliminar uma linha.
  const maxPct = Math.round(DAY_NOTE_SHRINK_MAX * 100)
  lines.forEach((el) => {
    const baseFs = parseFloat(getComputedStyle(el).fontSize) || base
    const original = lineCount(el)
    if (original < 2) return
    for (let p = 1; p <= maxPct; p++) {
      el.style.fontSize = `${(baseFs * (1 - p / 100)).toFixed(2)}px`
      if (lineCount(el) < original) return
    }
    el.style.fontSize = ''
  })
}

// Cartão para compartilhar. Renderizado on/off-screen e exportado como PNG
// (html-to-image) no ShareModal. Roda em dev/preview; não vai pro site público.
export default function ShareCard({ variant, day, state, events, week }: ShareCardProps) {
  const noteRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const notes = events.map((e) => e.note.trim()).filter(Boolean)
  const bigLabel = state === 'yes' ? 'SIM' : 'NÃO'

  // Só remede quando o conteúdo muda de verdade — o ShareModal recria o array a
  // cada render e remedir sem necessidade faria o texto "piscar" de tamanho.
  const signature = `${variant}|${day}|${state}|${notes.join('\u0001')}`

  useLayoutEffect(() => {
    const note = noteRef.current
    const bottom = bottomRef.current
    if (!note || !bottom) return
    fitDayNote(note, bottom)
  }, [signature])

  return (
    <div className={`sc-card sc-${variant}`}>
      {state === 'yes' && <Confetti />}
      <div className="sc-top">
        <span className="sc-date">{fmtPtFull(day)}</span>
      </div>
      <div className="sc-content">
        <div className={`sc-big sc-${state}`}>{bigLabel}</div>
        {notes.length > 0 && (
          <div className="sc-note" ref={noteRef}>
            <div className="sc-note-backdrop" aria-hidden="true" />
            {notes.map((note, i) => (
              <span key={i} className="sc-line">
                {note}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="sc-bottom" ref={bottomRef}>
        <div className="sc-week">
          {week.map((d) => (
            <div key={d.day} className={`sc-day sc-${d.state}${d.viewing ? ' sc-viewing' : ''}`}>
              <span className="sc-dow">{d.dow}</span>
              <span className="sc-num">{d.num}</span>
            </div>
          ))}
        </div>
        <div className="sc-footer">tempalquinhohoje.com · @tempalquinhohoje</div>
      </div>
    </div>
  )
}

interface ShareWeekCardProps {
  week: ShareWeekDay[]
}

// Limites da escala tipográfica do cartão da semana. Semana quase vazia cresce
// até preencher o espaço; semana lotada de texto encolhe pra não cortar nada. O
// valor sai de uma medição real do DOM (o cartão tem tamanho fixo).
// O piso 0.5 só existe pra semana absurda (5 eventos em todos os dias da
// semana): abaixo de 0.85 a letra já é bem pequena, mas é melhor miúda do que
// vazando pra cima do rodapé. Semana normal nunca chega perto disso.
const WEEK_SCALE_MIN = 0.5
const WEEK_SCALE_MAX = 1.45

// Até quanto uma nota pode encolher pra caber numa linha só. Resolve o caso
// chato: nota que passa da largura por pouco e vira 2 linhas com uma sobra
// perdida embaixo (o "30)" do dia 17, o "multiuso)" do dia 19). 13% é o teto
// seguro — acima disso a nota começa a destoar das vizinhas, e aí é melhor ela
// quebrar de verdade (enchendo a linha) do que virar letra miúda.
const WEEK_NOTE_SHRINK_MAX = 0.13

// Maior escala que ainda cabe na área da lista, medindo o DOM de verdade (o
// cartão tem tamanho fixo). Deixa o `--wkscale` do cartão já no valor final —
// todos os tamanhos do CSS saem dele.
function fitWeekScale(card: HTMLElement, list: HTMLElement): number {
  const notas = Array.from(list.querySelectorAll<HTMLElement>('.sc-wnote'))
  const rows = Array.from(list.children) as HTMLElement[]

  const linhas = (nota: HTMLElement) => {
    const lh = parseFloat(getComputedStyle(nota).lineHeight) || 1
    return Math.round(nota.getBoundingClientRect().height / lh)
  }
  const totalLinhas = () => notas.reduce((sum, nota) => sum + linhas(nota), 0)
  const usado = () => rows.reduce((sum, row) => sum + row.getBoundingClientRect().height, 0)

  // Cada candidata é medida "crua": sem encolhimento nenhum nas notas.
  const aplicar = (escala: number) => {
    card.style.setProperty('--wkscale', String(escala))
    notas.forEach((nota) => nota.style.removeProperty('--notefs'))
  }

  // Linhas ocupadas no tamanho "de sempre" (escala 1): é o teto que o cartão não
  // pode passar. Serve pra travar o crescimento — nota curta (título de um
  // evento) não pode virar 2 linhas só porque a semana está vazia.
  aplicar(1)
  const baseLinhas = totalLinhas()

  let lo = WEEK_SCALE_MIN
  let hi = WEEK_SCALE_MAX
  for (let i = 0; i < 9; i++) {
    const meio = (lo + hi) / 2
    aplicar(meio)
    if (usado() <= list.clientHeight + 0.5 && totalLinhas() <= baseLinhas) lo = meio
    else hi = meio
  }
  aplicar(lo)
  return lo
}

// Nota que passaria da largura por até 13% ganha um encolhimento pra caber numa
// linha só, em vez de sobrar uma segunda linha com uma palavra perdida (o "30)"
// do dia 17, o "multiuso)" do dia 19). Acima disso a nota começa a destoar das
// vizinhas e é melhor ela quebrar de verdade, enchendo a linha.
// Roda na escala final e escreve `--notefs` direto no elemento: se o valor
// viesse do estado do React, o reset pra medir brigaria com o style que o React
// reaplica no render seguinte, e o encolhimento sumia sem aviso (a nota voltava
// pra 2 linhas).
function shrinkWeekNotes(list: HTMLElement) {
  const notas = Array.from(list.querySelectorAll<HTMLElement>('.sc-wnote'))
  const linhas = (nota: HTMLElement) => {
    const lh = parseFloat(getComputedStyle(nota).lineHeight) || 1
    return Math.round(nota.getBoundingClientRect().height / lh)
  }

  notas.forEach((nota) => {
    nota.style.removeProperty('--notefs')
    const disponivel = nota.parentElement?.getBoundingClientRect().width ?? 0
    if (!disponivel || linhas(nota) < 2) return

    // largura se a nota fosse uma linha só
    const antes = nota.style.cssText
    nota.style.whiteSpace = 'nowrap'
    nota.style.width = 'max-content'
    const natural = nota.getBoundingClientRect().width
    nota.style.cssText = antes
    if (!natural) return

    const precisa = disponivel / natural
    if (precisa >= 1 || precisa < 1 - WEEK_NOTE_SHRINK_MAX) return
    nota.style.setProperty('--notefs', String(precisa * 0.99))
  })
}

// Cartão da semana (feed): lista vertical dos dias, cada um com seu quadrado
// colorido e a(s) nota(s) do dia ao lado. Mesmo fundo preto e tipografia do card
// do dia. Renderizado on/off-screen e exportado como PNG no ShareModal.
export function ShareWeekCard({ week }: ShareWeekCardProps) {
  const cardRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)

  // Assinatura do conteúdo: só remede quando a semana (ou as notas) mudar de
  // verdade — o ShareModal recria o array a cada render.
  const signature = week.map((d) => `${d.day}|${d.state}|${d.notes.join('\u0001')}`).join('\u0002')

  useLayoutEffect(() => {
    const card = cardRef.current
    const list = listRef.current
    if (!card || !list) return
    setScale(fitWeekScale(card, list))
    shrinkWeekNotes(list)
  }, [signature])

  return (
    <div
      ref={cardRef}
      className="sc-card sc-feed sc-weekcard"
      style={{ '--wkscale': scale } as React.CSSProperties}
    >
      <div className="sc-top">
        <span className="sc-date">{fmtWeekRange(week)}</span>
      </div>
      <div className="sc-week-list" ref={listRef}>
        {week.map((d, i) => {
          const hasContent = d.state !== 'no' && d.notes.length > 0
          const prev = i > 0 ? week[i - 1] : null
          const prevContent = prev ? prev.state !== 'no' && prev.notes.length > 0 : false
          const showDivider = i > 0 && hasContent && prevContent
          return (
            <div key={d.day} className={`sc-wrow${showDivider ? ' sc-divider' : ''}`}>
              <div className={`sc-wsq sc-${d.state}${hasContent ? '' : ' sc-empty'}`}>
                <span className="sc-dow">{d.dow}</span>
                <span className="sc-num">{d.num}</span>
              </div>
              {hasContent && (
                <div className="sc-wnotes">
                  {d.notes.map((n, i) => (
                    <span key={i} className="sc-wnote" data-nota={`${d.day}-${i}`}>
                      {n}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <div className="sc-footer">tempalquinhohoje.com · @tempalquinhohoje</div>
    </div>
  )
}
