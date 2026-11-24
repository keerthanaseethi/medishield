import type { ButtonHTMLAttributes, ReactNode } from "react";
import { X } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export function Card({
  title,
  eyebrow,
  action,
  children,
  className = "",
}: {
  title?: string;
  eyebrow?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`ms-card ${className}`}>
      {(title || action || eyebrow) && (
        <div className="ms-card-head">
          <div>
            {eyebrow && <p className="ms-eyebrow">{eyebrow}</p>}
            {title && <h2 className="ms-card-title">{title}</h2>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "high" | "medium" | "low" | "teal" | "blue";
}) {
  return <span className={`ms-badge ms-badge-${tone}`}>{children}</span>;
}

export function StatCard({
  icon: Icon,
  label,
  value,
  detail,
  accent = "#087f78",
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  detail: string;
  accent?: string;
}) {
  return (
    <div className="ms-stat">
      <div className="ms-stat-icon" style={{ color: accent, background: `${accent}15` }}>
        <Icon size={18} strokeWidth={2.2} />
      </div>
      <div className="min-w-0">
        <p className="ms-stat-label">{label}</p>
        <p className="ms-stat-value">{value}</p>
        <p className="ms-stat-detail">{detail}</p>
      </div>
    </div>
  );
}

export function Meter({
  value,
  max = 100,
  color = "#087f78",
  label,
}: {
  value: number;
  max?: number;
  color?: string;
  label?: string;
}) {
  const width = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="ms-meter-wrap">
      {label && (
        <div className="ms-meter-label">
          <span>{label}</span>
          <span>{Math.round(value)}</span>
        </div>
      )}
      <div className="ms-meter">
        <div style={{ width: `${width}%`, background: color }} />
      </div>
    </div>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  icon?: LucideIcon;
  compact?: boolean;
};

export function Button({
  variant = "secondary",
  icon: Icon,
  compact = false,
  children,
  className = "",
  ...props
}: ButtonProps) {
  return (
    <button
      className={`ms-button ms-button-${variant} ${compact ? "ms-button-compact" : ""} ${className}`}
      {...props}
    >
      {Icon && <Icon size={compact ? 14 : 16} strokeWidth={2.2} />}
      {children}
    </button>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="ms-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  children,
  width = "720px",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  children: ReactNode;
  width?: string;
}) {
  if (!open) return null;
  return (
    <div className="ms-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div
        className="ms-modal"
        style={{ maxWidth: width }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="ms-modal-head">
          <div>
            {eyebrow && <p className="ms-eyebrow">{eyebrow}</p>}
            <h2>{title}</h2>
          </div>
          <Button variant="ghost" compact onClick={onClose} aria-label="Close">
            <X />
          </Button>
        </div>
        <div className="ms-modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  detail,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  detail?: string;
}) {
  return (
    <label className="ms-toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="ms-toggle-track"><span /></span>
      <span className="min-w-0">
        <strong>{label}</strong>
        {detail && <small>{detail}</small>}
      </span>
    </label>
  );
}

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="ms-empty">
      <strong>{title}</strong>
      <span>{detail}</span>
    </div>
  );
}
