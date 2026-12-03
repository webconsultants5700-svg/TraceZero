/**
 * Findings list.
 *
 * Each finding carries the engine's own reason and remediation, plus a source
 * tag so the user can see whether it came from an API, a questionnaire answer
 * or a local calculation. Nothing is summarised by a model.
 */
import { useState } from 'react'
import { AlertTriangle, CheckCircle2, ChevronDown, Lightbulb } from 'lucide-react'
import { Badge, Button, Card } from '../ui'
import { cn } from '../../lib/cn'
import { SEVERITY_LABEL, SEVERITY_TONE } from '../../lib/dashboard'
import { plural } from '../../lib/format'
import type { Finding } from '../../types'

const SOURCE_LABEL: Record<Finding['source'], string> = {
  audit: 'Audit answer',
  'password-api': 'Pwned Passwords',
  'footprint-api': 'Platform API',
  local: 'Local estimate',
}

const VISIBLE = 4

export function FindingsPanel({
  findings,
  coverage,
  hasData,
}: {
  findings: Finding[]
  coverage: number
  hasData: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const visible = expanded ? findings : findings.slice(0, VISIBLE)
  const hidden = findings.length - visible.length

  return (
    <Card className="flex flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-edge/50 px-5 py-4">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-txt-faint" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-txt">Findings</h2>
        </div>
        <span className="text-2xs font-semibold text-txt-faint tnum">
          {plural(findings.length, 'issue')}
        </span>
      </div>

      {findings.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <CheckCircle2 className="mx-auto h-6 w-6 text-risk-low" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-txt">
            {hasData ? 'Nothing flagged in the measured areas' : 'No findings to show'}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-pretty text-2xs leading-relaxed text-txt-faint">
            {!hasData
              ? 'Nothing has been assessed, so this is an absence of evidence — not a clean result. Run a check to generate findings.'
              : coverage < 1
                ? `This covers ${Math.round(coverage * 100)}% of the model. The remaining areas were not measured and are not represented by this result.`
                : 'All five areas were measured and no issue crossed the reporting threshold.'}
          </p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-edge/40">
            {visible.map((finding) => (
              <li key={finding.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={SEVERITY_TONE[finding.severity]}>
                    {SEVERITY_LABEL[finding.severity]}
                  </Badge>
                  <span className="text-2xs font-medium uppercase tracking-[0.08em] text-txt-faint">
                    {SOURCE_LABEL[finding.source]}
                  </span>
                </div>
                <p className="mt-2 text-sm font-medium leading-snug text-txt">{finding.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-txt-soft">{finding.detail}</p>
                <div className="mt-2.5 flex gap-2 rounded-lg border border-edge/50 bg-code/40 p-2.5">
                  <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300/80" aria-hidden="true" />
                  <p className="text-2xs leading-relaxed text-txt-faint">{finding.recommendation}</p>
                </div>
              </li>
            ))}
          </ul>

          {findings.length > VISIBLE ? (
            <div className="border-t border-edge/50 p-3">
              <Button
                variant="ghost"
                size="sm"
                fullWidth
                onClick={() => setExpanded((value) => !value)}
                aria-expanded={expanded}
              >
                {expanded ? 'Show fewer' : `Show ${hidden} more`}
                <ChevronDown
                  className={cn('h-3.5 w-3.5 transition-transform duration-200', expanded && 'rotate-180')}
                  aria-hidden="true"
                />
              </Button>
            </div>
          ) : null}
        </>
      )}
    </Card>
  )
}
