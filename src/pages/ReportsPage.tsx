/**
 * Reports & intelligence history — Phase 7.
 *
 * Composition only. The report itself is built by `buildReport` (`lib/report.ts`),
 * which is a view over `buildDashboard` → the one risk engine. This page does not
 * score anything; it renders the report and wires the two exports:
 *
 *   • JSON — `serialiseReportJson`, a typed schema with a `schemaVersion`.
 *   • PDF  — `reportPdfLines` rendered through the existing jsPDF dependency.
 *
 * Exports are redacted: no plaintext password, no hash prefix, no secret. Drafts
 * never appear (an incomplete questionnaire is not a completed assessment), and
 * the empty state fires only when there is no completed record at all.
 */
import { useMemo, useState } from 'react'
import { FileJson, FileText } from 'lucide-react'
import { jsPDF } from 'jspdf'
import {
  Alert,
  Button,
  Card,
  EmptyState,
  SectionHeading,
  buttonClass,
} from '../components/ui'
import { ScoreHero } from '../components/dashboard/ScoreHero'
import { CategoryGrid } from '../components/dashboard/CategoryGrid'
import { FindingsPanel } from '../components/dashboard/FindingsPanel'
import { RecommendationPanel } from '../components/dashboard/RecommendationPanel'
import { ActivityFeed } from '../components/dashboard/ActivityFeed'
import { useAppState, useDashboard } from '../state/appState'
import { Link } from '../router'
import { formatDateTime } from '../lib/format'
import {
  SELF_REPORTED_NOTE,
  buildReport,
  reportPdfLines,
  serialiseReportJson,
} from '../lib/report'
import type { TraceZeroReport } from '../types'

/** Trigger a browser download for an in-memory blob. */
function blobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    anchor.style.display = 'none'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } finally {
    URL.revokeObjectURL(url)
  }
}

function jsonExport(report: TraceZeroReport): void {
  const blob = new Blob([serialiseReportJson(report)], { type: 'application/json' })
  blobDownload(blob, 'tracezero-report.json')
}

function pdfExport(report: TraceZeroReport): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
  const lines = reportPdfLines(report)
  const margin = 42
  const maxWidth = doc.internal.pageSize.getWidth() - margin * 2
  const pageHeight = doc.internal.pageSize.getHeight()
  let y = margin + 8

  for (const line of lines) {
    if (line.text.trim() === '') {
      y += 8
      continue
    }
    const size = line.level === 1 ? 16 : line.level === 2 ? 11 : 9
    const lineHeight = size + 5
    doc.setFontSize(size)
    doc.setFont('helvetica', line.level >= 1 ? 'bold' : 'normal')
    const wrapped = doc.splitTextToSize(line.text, maxWidth) as string[]
    for (const row of wrapped) {
      if (y > pageHeight - margin) {
        doc.addPage()
        y = margin + 8
      }
      doc.text(row, margin, y)
      y += lineHeight
    }
    y += 3
  }

  blobDownload(doc.output('blob'), 'tracezero-report.pdf')
}

export function ReportsPage() {
  const { state } = useAppState()
  const model = useDashboard()
  const report = useMemo(() => buildReport(state), [state])
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState<'pdf' | 'json' | null>(null)

  if (!report) {
    return (
      <div className="space-y-6">
        <SectionHeading
          as="h1"
          eyebrow="Export"
          title="Reports"
          description="A portable, structured report of a completed assessment, generated entirely in your browser."
        />
        <Card>
          <EmptyState
            icon={FileText}
            title="No completed assessment yet"
            description="Reports are built only from saved results — never from drafts or unanswered questions. Run a check first and your evidence will appear here."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to="/audit" className={buttonClass('secondary', 'sm')}>
                  Run the privacy audit
                </Link>
                <Link to="/password" className={buttonClass('secondary', 'sm')}>
                  Check a password
                </Link>
                <Link to="/username" className={buttonClass('secondary', 'sm')}>
                  Scan a username
                </Link>
              </div>
            }
          />
        </Card>
      </div>
    )
  }

  const { assessment } = report

  const handleJson = () => {
    setError(null)
    setExporting('json')
    try {
      jsonExport(report)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'JSON export failed.')
    } finally {
      setExporting(null)
    }
  }

  const handlePdf = () => {
    setError(null)
    setExporting('pdf')
    try {
      pdfExport(report)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed.')
    } finally {
      setExporting(null)
    }
  }

  return (
    <div className="space-y-8">
      <SectionHeading
        as="h1"
        eyebrow="Export"
        title="Reports"
        description="Your completed assessment as a portable report. Exports are redacted — they contain no password, hash or secret."
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              icon={FileJson}
              onClick={handleJson}
              loading={exporting === 'json'}
            >
              Export JSON
            </Button>
            <Button icon={FileText} onClick={handlePdf} loading={exporting === 'pdf'}>
              Export PDF
            </Button>
          </div>
        }
      />

      {error ? (
        <Alert tone="danger" title="Export failed">
          {error}
        </Alert>
      ) : null}

      <Alert tone="warning" title="Self-reported and unverified">
        {SELF_REPORTED_NOTE}
      </Alert>

      <ScoreHero model={model} />

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-txt">Report details</h2>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div className="flex justify-between gap-3 sm:block">
            <dt className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">
              Generated
            </dt>
            <dd className="text-txt-soft tnum">{formatDateTime(report.generatedAt)}</dd>
          </div>
          <div className="flex justify-between gap-3 sm:block">
            <dt className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">
              Assessment evidence
            </dt>
            <dd className="text-txt-soft tnum">
              {report.assessmentDate ? formatDateTime(report.assessmentDate) : 'Unknown'}
            </dd>
          </div>
          <div className="flex justify-between gap-3 sm:block">
            <dt className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">
              Subject
            </dt>
            <dd className="text-txt-soft">
              {report.subject.label}
              {report.subject.username ? ` · @${report.subject.username}` : ''}
            </dd>
          </div>
          <div className="flex justify-between gap-3 sm:block">
            <dt className="text-2xs font-semibold uppercase tracking-[0.12em] text-txt-faint">
              Schema
            </dt>
            <dd className="text-txt-soft tnum">
              {report.schema} v{report.schemaVersion}
            </dd>
          </div>
        </dl>
      </Card>

      <section aria-label="Category breakdown">
        <SectionHeading
          as="h2"
          title="Category breakdown"
          description="Assessed areas show their risk. An unassessed area is excluded from the score, never counted as zero risk."
          className="mb-4"
        />
        <CategoryGrid categories={assessment.categories} />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <FindingsPanel
          findings={assessment.findings}
          coverage={assessment.coverage}
          hasData={assessment.hasData}
        />
        <RecommendationPanel
          recommendations={assessment.recommendations}
          hasData={assessment.hasData}
        />
      </div>

      <section aria-label="Assessment history">
        <SectionHeading
          as="h2"
          title="Assessment history"
          description="This session's completed records, newest first. Held in memory only — nothing is persisted to disk or a server."
          className="mb-4"
        />
        <ActivityFeed activity={model.activity} />
      </section>
    </div>
  )
}
