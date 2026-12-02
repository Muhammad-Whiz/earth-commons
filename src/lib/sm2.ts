/**
 * SM-2 spaced repetition, Anki-flavoured variant.
 *
 * The classic SM-2 paper (Piotr Wozniak, 1990) schedules reviews from a 0-5
 * quality score; modern apps fold that into four buttons. We use the four
 * button form because it is what students can actually decide in the moment:
 *
 *   0 = again  (blank)   1 = hard   2 = good   3 = easy
 *
 * Exact rules implemented here (also stated in the Academy UI so students
 * can audit their own schedule):
 * - fail (again): repetitions reset to 0, lapses +1, ease -0.20, card returns
 *   in the same session (due in 10 minutes).
 * - hard: interval grows slowly (x1.2 after the first two steps), ease -0.15.
 * - good: classic SM-2 ladder: 1 day, then 6 days, then interval x ease.
 * - easy: like good but faster (x1.3 multiplier on top of ease), ease +0.15.
 * - ease is clamped to [1.3, 2.8] (the paper's 1.3 floor, Anki's 2.5 start).
 * Intervals are stored as whole days; a failed card stores interval 0 and a
 * concrete due timestamp 10 minutes out.
 */

export type Grade = 0 | 1 | 2 | 3

export interface CardSchedule {
 ease: number
 intervalDays: number
 repetitions: number
 lapses: number
 dueAt: Date
 lastReviewedAt: Date
}

export interface ScheduleState {
 ease: number
 intervalDays: number
 repetitions: number
 lapses: number
}

const MIN_EASE = 1.3
const MAX_EASE = 2.8
const RELEARN_DELAY_MS = 10 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

function clampEase(e: number): number {
 return Math.min(MAX_EASE, Math.max(MIN_EASE, Math.round(e * 100) / 100))
}

/**
 * Produce the next schedule state. `prev` is null for a never-reviewed card.
 * `now` is injectable so the server records one consistent review time.
 */
export function scheduleNext(
 prev: ScheduleState | null,
 grade: Grade,
 now: Date = new Date(),
): CardSchedule {
 const lastReviewedAt = now
 const reviewed = {
  ease: prev?.ease ?? 2.5,
  intervalDays: prev?.intervalDays ?? 0,
  repetitions: prev?.repetitions ?? 0,
  lapses: prev?.lapses ?? 0,
 }

 if (grade === 0) {
  // forgotten: back to the start of the ladder, relearn in the same session
  reviewed.repetitions = 0
  reviewed.lapses += 1
  reviewed.ease = clampEase(reviewed.ease - 0.2)
  reviewed.intervalDays = 0
  return { ...reviewed, dueAt: new Date(now.getTime() + RELEARN_DELAY_MS), lastReviewedAt }
 }

 const repetitions = reviewed.repetitions + 1
 let intervalDays: number
 switch (grade) {
  case 1: // hard
   reviewed.ease = clampEase(reviewed.ease - 0.15)
   intervalDays = repetitions === 1 ? 1 : repetitions === 2 ? 4 : Math.round(reviewed.intervalDays * 1.2)
   break
  case 3: // easy
   reviewed.ease = clampEase(reviewed.ease + 0.15)
   intervalDays = repetitions === 1 ? 3 : repetitions === 2 ? 8 : Math.round(reviewed.intervalDays * reviewed.ease * 1.3)
   break
  default: // good
   intervalDays = repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.round(reviewed.intervalDays * reviewed.ease)
   break
 }
 // a grown interval must always move forward at least one day
 intervalDays = Math.max(1, intervalDays)
 return {
  ...reviewed,
  repetitions,
  intervalDays,
  dueAt: new Date(now.getTime() + intervalDays * DAY_MS),
  lastReviewedAt,
 }
}

/**
 * What each grade button would do to the interval, for the hints shown on the
 * review buttons ("1d", "6d"...). Mirrors scheduleNext without touching dates.
 */
export function intervalHint(prev: ScheduleState | null, grade: Grade): string {
 const next = scheduleNext(
  prev ? { ...prev } : null,
  grade,
  new Date(0), // fixed epoch so the hint only reflects interval math
 )
 if (grade === 0) return '10m'
 const d = next.intervalDays
 return d >= 30 ? `${Math.round((d / 30) * 10) / 10}mo` : `${d}d`
}
