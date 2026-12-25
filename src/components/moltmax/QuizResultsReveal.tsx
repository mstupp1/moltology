import React from 'react'
import { AlertTriangle, Check, Copy, Download, RotateCcw, Save, Share2, Sparkles } from 'lucide-react'
import { ChromaElement, HudBadge, RollingNumber } from '@/components/ui'
import { getAssetUrl } from '@/lib/assets'
import { type MoltmaxResult, type QuizDimension } from '@/lib/moltmax-quiz'
import { QuizRadarChart } from './QuizRadarChart'

interface QuizResultsRevealProps {
  result: MoltmaxResult
  isCopied: boolean
  isGeneratingImage: boolean
  isSaved: boolean
  isAuthenticated: boolean
  onShare: () => void
  onCopy: () => void
  onDownload: () => void
  onSave: () => void
  onReset: () => void
}

// Labels match the five vectors described on the landing page
const dimensions: Array<{ key: QuizDimension; label: string; color: string }> = [
  { key: 'shellHardness', label: 'Carapace resilience', color: '#00ffcc' },
  { key: 'pincerTorque', label: 'Pincer torque', color: '#ffd700' },
  { key: 'neuralLatency', label: 'Synaptic speed', color: '#38bdf8' },
  { key: 'ecdysisDiscipline', label: 'Ecdysis shedding', color: '#c084fc' },
  { key: 'depthTolerance', label: 'Depth composure', color: '#ff7b72' },
]

const secondaryButton = 'flex min-h-[44px] items-center justify-center gap-2 rounded-control border border-line-subtle bg-surface-2 px-3 text-xs font-semibold text-ink transition-colors hover:border-line hover:bg-surface-3 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow'

export const QuizResultsReveal: React.FC<QuizResultsRevealProps> = ({
  result,
  isCopied,
  isGeneratingImage,
  isSaved,
  isAuthenticated,
  onShare,
  onCopy,
  onDownload,
  onSave,
  onReset,
}) => (
  <section className="relative mx-auto w-full max-w-7xl pb-10" aria-label="Moltmax clearance results">
    <div className="relative mb-8 text-center">
      <div className="mb-3 inline-flex items-center gap-2 text-2xs font-semibold text-cyan-glow"><Sparkles className="h-4 w-4" /> Your profile is ready</div>
      <h1 className="font-grotesk text-[2.5rem] font-semibold leading-[0.95] tracking-tight text-ink sm:text-6xl lg:text-7xl">Your shell has spoken.</h1>
      <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted sm:text-base">Here is your score, how your five traits stack up, and three small upgrades to try next.</p>
    </div>

    <div className="relative grid gap-5 sm:gap-6 lg:grid-cols-[1.05fr_0.95fr]">
      {/* Scorecard */}
      <div className="relative overflow-hidden rounded-panel border border-line-subtle bg-surface-1 hud-sheen p-5 sm:p-8">
        <div className="relative z-10 flex items-start justify-between gap-4 border-b border-line-subtle pb-4">
          <div>
            <div className="eyebrow">Your scorecard</div>
            <div className="mt-1 text-xs text-ink-muted">15 questions · 5 traits</div>
          </div>
          <HudBadge variant="emerald" className={`shrink-0 whitespace-nowrap ${result.badgeColor}`}>{result.clearance}</HudBadge>
        </div>

        <div className="relative z-10 grid items-center gap-4 py-6 sm:grid-cols-[auto_1fr] sm:gap-8 sm:py-8">
          <div className="relative mx-auto flex h-44 w-44 items-center justify-center rounded-full border border-line bg-abyss sm:h-52 sm:w-52">
            <div className="absolute inset-2 rounded-full border border-line-subtle" />
            <div className="absolute inset-7 rounded-full border border-line-subtle" />
            <ChromaElement src={getAssetUrl('/images/extracted/cyber_lobster_3d_chroma.jpg')} alt="Cyber lobster clearance emblem" glowColor="cyan" pulse={false} className="h-28 w-28 sm:h-36 sm:w-36" />
            <div className="absolute -bottom-3 whitespace-nowrap rounded-full border border-line bg-abyss px-3 py-1 text-2xs font-semibold text-cyan-glow">Carcinized {result.carcinizationPercent}%</div>
          </div>
          <div className="text-center sm:text-left">
            <div className="eyebrow">Moltmax score</div>
            <div className="mt-1 text-cyan-glow font-grotesk text-8xl font-semibold leading-none sm:text-9xl tabular-nums"><RollingNumber value={result.score} triggerOnView={false} /></div>
            <div className="eyebrow mt-2">out of 100</div>
          </div>
        </div>

        <div className="relative z-10 rounded-card border border-line-subtle bg-surface-2 p-4 text-center">
          <div className="eyebrow">Archetype and stage</div>
          <div className="mt-1 font-grotesk text-xl font-semibold tracking-tight text-cyan-glow sm:text-2xl">{result.tierName}</div>
          <div className="eyebrow mt-2 text-ink-muted">{result.stage} · {result.archetype}</div>
        </div>
        {result.isMeltRisk && <div className="relative z-10 mt-4 flex gap-3 rounded-card border border-crimson-aggro/50 bg-crimson-soft p-3 text-left"><AlertTriangle className="h-5 w-5 shrink-0 text-crimson-text" /><div><div className="eyebrow text-crimson-text">{result.meltPercentage}% recovery needed</div><p className="mt-1 text-xs leading-relaxed text-ink">Your shell is asking for rest and boundary reinforcement. Take time to recover before pushing new limits.</p></div></div>}
        {result.varianceDetected && <div className="relative z-10 mt-4 rounded-card border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-300">Your answers show a healthy balance between protective caution and decisive action.</div>}
      </div>

      {/* Trait profile */}
      <div className="rounded-panel border border-line-subtle bg-surface-1 hud-sheen p-5 sm:p-8">
        <div className="eyebrow mb-1">Five-trait profile</div>
        <h2 className="font-grotesk text-2xl font-semibold tracking-tight text-ink">The shape of your strengths</h2>
        <div className="my-4 sm:my-6"><QuizRadarChart scores={result.dimensionScores} /></div>
        <div className="space-y-3.5">
          {dimensions.map(({ key, label, color }) => (
            <div key={key}>
              <div className="eyebrow mb-1.5 flex justify-between gap-3">
                <span className="text-ink">{label}</span>
                <span className="tabular-nums" style={{ color }}>{result.dimensionScores[key]}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-3">
                <div className="h-full rounded-full transition-all duration-700" style={{ width: `${result.dimensionScores[key]}%`, backgroundColor: color }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>

    <div className="relative mt-5 grid gap-5 sm:mt-6 sm:gap-6 lg:grid-cols-[1fr_0.8fr]">
      {/* Action plan */}
      <div className="rounded-panel border border-line-subtle bg-surface-1 hud-sheen p-5 sm:p-8">
        <div className="eyebrow mb-4 flex items-center gap-2 text-amber-400"><Sparkles className="h-4 w-4" /> Your next three molts</div>
        <ol className="grid gap-3 sm:grid-cols-3">
          {result.prescription.map((item, index) => (
            <li key={item} className="flex gap-3 rounded-card border border-line-subtle bg-surface-2 p-4 sm:block">
              <div className="font-grotesk text-lg font-semibold text-cyan-glow sm:mb-2">0{index + 1}</div>
              <p className="text-sm leading-relaxed text-ink">{item}</p>
            </li>
          ))}
        </ol>
      </div>

      {/* Save and share */}
      <div className="rounded-panel border border-line-subtle bg-surface-1 hud-sheen p-5 sm:p-8">
        <div className="text-sm font-semibold text-ink">Save and share your scorecard</div>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{isAuthenticated ? 'Post your score, download the scorecard image, or save it to your profile.' : 'Post your score or download the scorecard image. Join free within 7 days and this result is saved to your new profile.'}</p>
        <div className="mt-5 space-y-2.5">
          <button type="button" onClick={onShare} className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-control bg-cyan-glow px-4 text-xs font-semibold text-abyss transition-colors hover:bg-cyan-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"><Share2 className="h-4 w-4" /> Post score to X</button>
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" onClick={onDownload} disabled={isGeneratingImage} className={secondaryButton}><Download className="h-4 w-4 text-cyan-glow" /> {isGeneratingImage ? 'Rendering' : 'Export PNG'}</button>
            <button type="button" onClick={onCopy} className={secondaryButton}>{isCopied ? <Check className="h-4 w-4 text-cyan-glow" /> : <Copy className="h-4 w-4 text-cyan-glow" />} {isCopied ? 'Copied' : 'Share link'}</button>
          </div>
          {isAuthenticated
            ? <button type="button" onClick={onSave} disabled={isSaved} className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-control border border-line bg-cyan-soft px-4 text-xs font-semibold text-cyan-glow transition-colors hover:bg-surface-3 disabled:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"><Save className="h-4 w-4" /> {isSaved ? 'Results saved to profile' : 'Save to profile'}</button>
            : <button type="button" onClick={onSave} className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-control border border-line-subtle bg-surface-2 px-3 text-xs text-ink-body transition-colors hover:border-line hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"><Save className="h-4 w-4 text-cyan-glow" /> Create a free account to save your results</button>}
        </div>
      </div>
    </div>

    <div className="relative mt-8 flex flex-col items-center gap-3">
      <button type="button" onClick={onReset} className="inline-flex min-h-[44px] items-center gap-2 rounded-control border border-line-subtle bg-surface-2 px-5 text-xs font-semibold text-ink-body transition-colors hover:border-line hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-glow"><RotateCcw className="h-4 w-4" /> Retake the quiz</button>
      <span className="eyebrow">Clearance {result.clearance} · every shell can molt</span>
    </div>
  </section>
)
