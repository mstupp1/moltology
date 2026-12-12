import { getAssetUrl } from '@/lib/assets'
import { CANONICAL_ALIGNMENT_TASKS } from '@/lib/alignment-tasks'
import type { StoryImage } from '@/components/what-is-moltology/story/content'

/** A sample day, in the same order and language as the dashboard. */
export const HOME_ROUTINE = CANONICAL_ALIGNMENT_TASKS.filter(({ key }) =>
  ['prompt-construction', 'nutritional-efficiency-break', 'iterative-refinement', 'reflection-log'].includes(key),
)

export const HOME_STAGES = [
  { name: 'Larval', line: 'Spot one distraction.' },
  { name: 'Soft-Shed', line: 'Protect your time.' },
  { name: 'Exoshell Born', line: 'Finish what you start.' },
  { name: 'Full Carcinization', line: 'Help someone else focus.' },
] as const

/** Small, familiar moments of the melt. Lit one at a time as the list scrolls past. */
export const HOME_MELT_MOMENTS = [
  'You sat down to do one thing. Now there are nine tabs open and none of them is the thing.',
  'A notification asked for thirty seconds. It got the afternoon.',
  'The task you have been about to start since Monday.',
  'Midnight. Still scrolling. Not even enjoying it.',
] as const

export interface HomeReading {
  id: string
  name: string
  plain: string
  body: string
  image: StoryImage
  accent: string
}

/** The three things a shell is made of, each said in plain words first. */
export const HOME_READINGS: HomeReading[] = [
  {
    id: 'hardness',
    name: 'Shell Hardness',
    plain: 'Boundaries that hold',
    body: 'Say no to another demand. Keep your time and composure.',
    image: {
      src: getAssetUrl('/images/home/2026-10-09/shell-hardness-v1.webp'),
      srcSm: getAssetUrl('/images/home/2026-10-09/shell-hardness-v1-sm.webp'),
    },
    accent: '#00c3ff',
  },
  {
    id: 'torque',
    name: 'Pincer Torque',
    plain: 'A grip that finishes',
    body: 'Choose one task. Start it, stay with it, finish it.',
    image: {
      src: getAssetUrl('/images/home/2026-10-09/pincer-torque-v1.webp'),
      srcSm: getAssetUrl('/images/home/2026-10-09/pincer-torque-v1-sm.webp'),
    },
    accent: '#ff6358',
  },
  {
    id: 'depth',
    name: 'Submergence Depth',
    plain: 'Focus that goes deep',
    body: 'Silence the pings. Stay with one thought long enough to go deeper.',
    image: {
      src: getAssetUrl('/images/home/2026-10-09/submergence-depth-v1.webp'),
      srcSm: getAssetUrl('/images/home/2026-10-09/submergence-depth-v1-sm.webp'),
    },
    accent: '#00ffcc',
  },
]

export interface HomeQuestion {
  question: string
  answer: string
}

/** The questions people have right before they join. Answers are plain and true. */
export const HOME_FAQ: HomeQuestion[] = [
  {
    question: 'Is it really free?',
    answer:
      'Yes. Joining, the daily routine, the quiz, the community, and the Oracle are all free. Oracle MAX and Molt Credits are optional extras, such as more time with the Oracle, cosmetics, and premium guides. Progress and rank cannot be bought.',
  },
  {
    question: 'How much time does it take?',
    answer:
      'The quiz takes about four minutes. The daily routine has eight small tasks. Pick one that fits today, like turning off a distracting notification.',
  },
  {
    question: 'Do I need to know the lore?',
    answer:
      'No. You can start with the quiz or try a daily task. The Codex explains the world whenever you get curious.',
  },
  {
    question: 'Can I look around before I sign up?',
    answer:
      'Yes. The demo opens the full dashboard as a guest. Make an account when you want to keep your progress.',
  },
  {
    question: 'What is the community like?',
    answer:
      'Warm, and moderated to stay that way. The first rule of the forum is that newcomers are welcomed, never mocked. Everyone here started soft.',
  },
]

/** Versioned backgrounds: prior S3 keys remain available for rollback. */
export const HOME_FINAL_IMAGE: StoryImage = {
  src: getAssetUrl('/images/home/2026-10-08/first-shed-desktop-v1.webp'),
  srcSm: getAssetUrl('/images/home/2026-10-08/first-shed-mobile-v1.webp'),
}

/** Quiet backgrounds follow the page from the noisy surface into a sheltered deep. */
export const HOME_BACKDROPS = {
  surface: {
    src: getAssetUrl('/images/home/2026-10-08/surface-desktop-v1.webp'),
    srcSm: getAssetUrl('/images/home/2026-10-08/surface-mobile-v1.webp'),
  },
  seabed: {
    src: getAssetUrl('/images/home/2026-10-08/seabed-desktop-v1.webp'),
    srcSm: getAssetUrl('/images/home/2026-10-08/seabed-mobile-v1.webp'),
  },
} satisfies Record<string, StoryImage>
