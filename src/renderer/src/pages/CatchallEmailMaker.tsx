import { useRef, useState } from 'react'
import { ToolLayout, ResultPanel, Button, Icons, Stat } from '../components/ToolShell'
import { Card } from '../components/Card'
import { shortOutputPath } from '../lib/paths'
import { generateCatchallEmails } from '../lib/catchallEmails'

type Props = { onBack: () => void; onSetStatus: (msg: string) => void; active?: boolean }

const LABEL = 'text-[11px] font-semibold uppercase tracking-[0.08em] text-text-secondary'
const INPUT =
  'h-10 w-full rounded-lg border border-border bg-surface-2 px-3 font-mono text-[14px] text-text-primary outline-none transition focus:border-accent disabled:opacity-50'

// Lines shown in the result box. Longer lists are still copied and saved whole.
const PREVIEW_LINES = 100_000

function toInt(v: string): number {
  const n = Math.trunc(Number(v))
  return Number.isNaN(n) ? 0 : n
}

export function CatchallEmailMakerPage({ onBack, onSetStatus, active }: Props) {
  const [domain, setDomain] = useState('')
  const [count, setCount] = useState(100)
  const [result, setResult] = useState<string[]>([])
  const [ran, setRan] = useState(false)
  const [savedTo, setSavedTo] = useState<string | null>(null)
  // Addresses built so far in the current run, null when no run is going.
  const [progress, setProgress] = useState<number | null>(null)
  const [failed, setFailed] = useState('')
  const stop = useRef(false)
  const busy = progress !== null

  async function handleGenerate() {
    if (busy) return
    stop.current = false
    setSavedTo(null)
    setFailed('')
    // Drop the previous list first, so two full lists are never held at once.
    setResult([])
    setProgress(0)
    try {
      setResult(
        await generateCatchallEmails(domain, count, {
          onBatch: (done) => {
            setProgress(done)
            return !stop.current
          }
        })
      )
      setRan(true)
    } catch (e) {
      // A list past the webview's collection size limit ends up here. Running
      // out of memory outright takes the webview down and no catch runs.
      setResult([])
      setRan(false)
      setFailed(`Could not build ${count.toLocaleString()} emails, try a smaller amount. (${e})`)
    } finally {
      setProgress(null)
    }
  }

  function handleClear() {
    setResult([])
    setRan(false)
    setSavedTo(null)
    setFailed('')
    onSetStatus('Ready')
  }

  return (
    <ToolLayout
      title="Catchall Email Maker"
      onBack={onBack}
      onRun={handleGenerate}
      active={active}
      running={busy}
      banner={
        busy ? (
          <Stat
            value={`${progress.toLocaleString()} of ${count.toLocaleString()}`}
            label="emails generated"
          />
        ) : failed ? (
          <span>{failed}</span>
        ) : ran && result.length > 0 ? (
          <Stat value={result.length.toLocaleString()} label="emails" />
        ) : (
          <span>Generate random name-style emails on your catchall domain.</span>
        )
      }
      actions={
        <>
          <Button onClick={handleClear} variant="ghost" disabled={busy}>
            <Icons.Trash />
            Clear
          </Button>
          {busy ? (
            <Button onClick={() => (stop.current = true)} variant="primary">
              Stop
            </Button>
          ) : (
            <Button onClick={handleGenerate} variant="primary">
              <Icons.Play />
              Generate
            </Button>
          )}
        </>
      }
    >
      <Card label="Settings">
        <div className="grid grid-cols-[2fr_1fr] gap-3 p-4">
          <label className="flex flex-col gap-2">
            <span className={LABEL}>Domain</span>
            <input
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="claude.ai"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              disabled={busy}
              className={INPUT}
            />
          </label>
          <label className="flex flex-col gap-2">
            <span className={LABEL}>Amount</span>
            <input
              type="number"
              min={1}
              value={count}
              onChange={(e) => setCount(toInt(e.target.value))}
              disabled={busy}
              className={INPUT}
            />
          </label>
        </div>
      </Card>

      <ResultPanel
        label="Result"
        results={ran && !busy ? result : null}
        emptyMessage="Nothing to generate, check the domain (like claude.ai) and that the amount is at least 1."
        initialMessage={
          busy ? 'Generating…' : 'Enter your catchall domain and an amount, then "Generate".'
        }
        taskName="catchall-emails"
        previewLimit={PREVIEW_LINES}
        savedTo={savedTo}
        onSaved={(path) => {
          setSavedTo(path)
          onSetStatus(`Saved to ${shortOutputPath(path)}`)
        }}
      />
    </ToolLayout>
  )
}
