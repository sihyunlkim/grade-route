/** Small presentational pieces shared by every screen (Figma redesign, 2026-12-06). */

/** An OMR bubble: filled = done/ready, empty = needs a person. */
export function Bubble({ filled, tone = "navy", size = 10 }: { filled: boolean; tone?: "navy" | "warn" | "muted"; size?: number }) {
  const color = tone === "warn" ? "var(--pen)" : tone === "muted" ? "var(--muted)" : "var(--navy)";
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden="true" style={{ flex: "none" }}>
      <circle cx="5" cy="5" r="4.25" fill={filled ? color : "none"} stroke={color} strokeWidth="1.5" />
    </svg>
  );
}

export function Status({ kind, children }: { kind: "ready" | "review" | "muted"; children: React.ReactNode }) {
  return (
    <span className={`status ${kind === "review" ? "status-review" : kind === "muted" ? "status-muted" : ""}`}>
      <Bubble filled={kind !== "review"} tone={kind === "review" ? "warn" : kind === "muted" ? "muted" : "navy"} />
      {children}
    </span>
  );
}

export function PageHead(props: { step: string; stage: string; title: string; lead: string; action?: React.ReactNode }) {
  return (
    <header className="page-head">
      <div className="page-head-text">
        <span className="eyebrow">
          <span className="mono">{props.step}</span>
          {`  /  ${props.stage}`}
        </span>
        <h1 className="page-title">{props.title}</h1>
        <p className="page-lead">{props.lead}</p>
      </div>
      {props.action}
    </header>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)}>
      {checked ? "켜짐" : "꺼짐"}
      <span className="switch-track" />
    </button>
  );
}

/** GradeRoute mark: a 2x2 grid of OMR bubbles. */
export function LogoMark() {
  return (
    <svg width="19" height="19" viewBox="0 0 19 19" aria-hidden="true">
      {[4.5, 14.5].flatMap((y) =>
        [4.5, 14.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.6" fill="none" stroke="#fff" strokeWidth="1.6" />),
      )}
    </svg>
  );
}

export function FileIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" style={{ flex: "none" }}>
      <path d="M4 1.75h6.5L14 5.25v11H4z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M10.5 1.75v3.5H14M6.5 9h5M6.5 12h5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function LockIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 17 17" aria-hidden="true" style={{ flex: "none" }}>
      <rect x="3.5" y="7.5" width="10" height="7" rx="1" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.75 7.5V5.25a2.75 2.75 0 0 1 5.5 0V7.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

/** Number with a leading zero, as on the summary cards ("09"). */
export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}
