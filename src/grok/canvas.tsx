// Local stand-in for the sandbox "grok/canvas" module.
// The trainer imports only this module. Hooks are React's. Persistence is the
// browser localStorage the page probes itself. Clipboard writes go through
// navigator.clipboard, then a textarea fallback if that is blocked.
import React, { useEffect as useEffectHook, useState as useStateHook } from "react";

export const useState = React.useState;
export const useEffect = React.useEffect;
export const useRef = React.useRef;

type Theme = {
  text: { accent: string; onPrimary: string; primary: string; secondary: string };
  border: { default: string };
  surface: string;
};

const lightTheme: Theme = {
  text: { accent: "#c2410c", onPrimary: "#ffffff", primary: "#1c1917", secondary: "#78716c" },
  border: { default: "#d6d3d1" },
  surface: "#ffffff",
};

const darkTheme: Theme = {
  text: { accent: "#fb923c", onPrimary: "#1c1917", primary: "#fafaf9", secondary: "#a8a29e" },
  border: { default: "#44403c" },
  surface: "#292524",
};

function systemDark(): boolean {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

export function useGrokTheme(): Theme {
  const [dark, setDark] = useStateHook(systemDark);
  useEffectHook(() => {
    let mq: MediaQueryList;
    try {
      mq = window.matchMedia("(prefers-color-scheme: dark)");
    } catch {
      return;
    }
    const apply = (): void => setDark(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  return dark ? darkTheme : lightTheme;
}

/** Rewrite sandbox card urls (asset:cNN.jpg) onto this site's base path. */
export function resolveAsset(src: string): string {
  if (src.startsWith("asset:")) {
    const base = import.meta.env.BASE_URL || "/";
    return base + src.slice("asset:".length);
  }
  return src;
}

function copyWithTextarea(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "0";
      ta.style.left = "0";
      ta.style.width = "1px";
      ta.style.height = "1px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (ok) resolve();
      else reject(new Error("clipboard copy failed"));
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

/** Make navigator.clipboard.writeText succeed, falling back to a textarea. */
export function installClipboard(): void {
  if (typeof navigator === "undefined") return;
  const original = navigator.clipboard && typeof navigator.clipboard.writeText === "function"
    ? navigator.clipboard.writeText.bind(navigator.clipboard)
    : null;
  const writeText = (text: string): Promise<void> => {
    if (!original) return copyWithTextarea(text);
    return original(text).catch(() => copyWithTextarea(text));
  };
  try {
    if (!navigator.clipboard) {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
      return;
    }
    navigator.clipboard.writeText = writeText;
  } catch {
    try {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    } catch {
      /* the page still shows its own report box if copying is blocked */
    }
  }
}

export function Page({
  title,
  summary,
  children,
  width,
}: {
  title?: string;
  summary?: string;
  children?: React.ReactNode;
  width?: string;
}) {
  const theme = useGrokTheme();
  return (
    <div
      style={{
        maxWidth: width === "wide" ? 1080 : 760,
        margin: "0 auto",
        padding: "16px 12px 64px",
        display: "flex",
        flexDirection: "column",
        gap: 16,
        color: theme.text.primary,
      }}
    >
      {title || summary ? (
        <header style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {title ? (
            <h1 style={{ margin: 0, fontSize: 26, lineHeight: 1.2, fontWeight: 700 }}>{title}</h1>
          ) : null}
          {summary ? (
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45, color: theme.text.secondary }}>{summary}</p>
          ) : null}
        </header>
      ) : null}
      {children}
    </div>
  );
}

export function Section({
  id,
  heading,
  caption,
  actions,
  collapsible,
  defaultOpen,
  children,
}: {
  id?: string;
  heading?: string;
  caption?: string;
  actions?: React.ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  children?: React.ReactNode;
}) {
  const theme = useGrokTheme();
  const head = (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
      <div style={{ minWidth: 0 }}>
        {heading ? (
          <h2 style={{ margin: 0, fontSize: 18, lineHeight: 1.3, fontWeight: 700 }}>{heading}</h2>
        ) : null}
        {caption ? (
          <p style={{ margin: "4px 0 0", fontSize: 13, lineHeight: 1.4, color: theme.text.secondary }}>{caption}</p>
        ) : null}
      </div>
      {actions}
    </div>
  );
  const body = <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{children}</div>;
  const shell: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    padding: 12,
    border: "1px solid " + theme.border.default,
    borderRadius: 12,
    background: theme.surface,
  };
  if (collapsible) {
    // Leave `open` off when defaultOpen is false so the disclosure stays uncontrolled
    // and a later render does not snap it shut.
    return (
      <section id={id} style={shell}>
        {defaultOpen ? (
          <details open>
            <summary style={{ cursor: "pointer" }}>{head}</summary>
            <div style={{ marginTop: 12 }}>{body}</div>
          </details>
        ) : (
          <details>
            <summary style={{ cursor: "pointer" }}>{head}</summary>
            <div style={{ marginTop: 12 }}>{body}</div>
          </details>
        )}
      </section>
    );
  }
  return (
    <section id={id} style={shell}>
      {head}
      {body}
    </section>
  );
}

export function Text({ children }: { children?: React.ReactNode }) {
  const theme = useGrokTheme();
  return <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: theme.text.primary }}>{children}</p>;
}

export function Button({
  label,
  onClick,
  disabled,
  variant,
  icon,
}: {
  label?: string;
  onClick?: () => void;
  disabled?: boolean;
  variant?: string;
  icon?: string;
}) {
  const theme = useGrokTheme();
  const primary = variant === "primary";
  const quiet = variant === "quiet";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: quiet ? "6px 10px" : "8px 12px",
        borderRadius: 8,
        border: primary ? "1px solid " + theme.text.accent : "1px solid " + (quiet ? "transparent" : theme.border.default),
        background: primary ? theme.text.accent : "transparent",
        color: primary ? theme.text.onPrimary : theme.text.primary,
        fontWeight: 600,
        fontSize: 14,
        lineHeight: 1.3,
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.45 : 1,
        maxWidth: "100%",
        textAlign: "left",
        whiteSpace: "normal",
      }}
    >
      {icon === "refresh" ? "\u21bb " : ""}
      {label}
    </button>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const theme = useGrokTheme();
  return (
    <div
      role="group"
      style={{
        display: "inline-flex",
        flexWrap: "wrap",
        gap: 2,
        padding: 2,
        border: "1px solid " + theme.border.default,
        borderRadius: 10,
        maxWidth: "100%",
      }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            style={{
              padding: "6px 10px",
              borderRadius: 8,
              border: "none",
              background: on ? theme.text.accent : "transparent",
              color: on ? theme.text.onPrimary : theme.text.primary,
              fontWeight: 600,
              fontSize: 14,
              cursor: "pointer",
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Select({
  label,
  value,
  onChange,
  options,
}: {
  label?: string;
  value?: string;
  onChange?: (value: string) => void;
  options?: { value: string; label: string }[];
}) {
  const theme = useGrokTheme();
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
      {label}
      <select
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        style={{
          padding: "8px 10px",
          borderRadius: 8,
          border: "1px solid " + theme.border.default,
          background: "Canvas",
          color: "inherit",
          fontSize: 14,
        }}
      >
        {(options || []).map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Image({
  src,
  alt,
  width,
  ratio,
}: {
  src: string;
  alt?: string;
  width?: number;
  ratio?: string;
}) {
  const parts = (ratio || "1/1").split("/").map((n) => Number(n));
  const w = parts[0] || 1;
  const h = parts[1] || 1;
  const height = width ? Math.round((width * h) / w) : undefined;
  return (
    <img
      src={resolveAsset(src)}
      alt={alt || ""}
      width={width}
      height={height}
      draggable={false}
      style={{
        width: width ? width : "100%",
        height,
        display: "block",
        borderRadius: 6,
        objectFit: "cover",
        background: "#111",
      }}
    />
  );
}

export function Table({ columns, rows }: { columns: string[]; rows: string[][] }) {
  const theme = useGrokTheme();
  return (
    <div style={{ overflowX: "auto", maxWidth: "100%" }}>
      <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th
                key={i}
                style={{
                  textAlign: "left",
                  padding: "6px 8px",
                  borderBottom: "1px solid " + theme.border.default,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                }}
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td
                  key={j}
                  style={{
                    padding: "6px 8px",
                    borderBottom: "1px solid " + theme.border.default,
                    verticalAlign: "top",
                  }}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LineChart({
  points,
  ceiling,
  floor,
  labels,
}: {
  points: { label: string; value: number }[];
  ceiling?: number;
  floor?: number;
  labels?: string[];
}) {
  const theme = useGrokTheme();
  const hi = ceiling ?? 100;
  const lo = floor ?? 0;
  const span = hi - lo || 1;
  const w = 640;
  const h = 160;
  const pad = 16;
  const coords = points.map((p, i) => {
    const x = points.length <= 1 ? w / 2 : pad + (i * (w - pad * 2)) / (points.length - 1);
    const y = pad + (1 - (p.value - lo) / span) * (h - pad * 2);
    return { x, y, p };
  });
  const d = coords.map((c, i) => (i === 0 ? "M" : "L") + c.x.toFixed(1) + " " + c.y.toFixed(1)).join(" ");
  return (
    <div style={{ width: "100%" }}>
      {labels && labels[0] ? (
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{labels[0]}</div>
      ) : null}
      <svg viewBox={"0 0 " + w + " " + h} width="100%" height="160" role="img" aria-label={labels?.[0] || "chart"}>
        <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke={theme.border.default} />
        {d ? <path d={d} fill="none" stroke={theme.text.accent} strokeWidth="2.5" /> : null}
        {coords.map((c, i) => (
          <circle key={i} cx={c.x} cy={c.y} r="3" fill={theme.text.accent}>
            <title>{c.p.label + ": " + c.p.value}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}

export function Bars({ bars }: { bars: { label: string; value: number; display?: string }[] }) {
  const theme = useGrokTheme();
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {bars.map((b, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 2fr) auto", gap: 8, alignItems: "center" }}>
          <div style={{ fontSize: 13, overflow: "hidden", textOverflow: "ellipsis" }}>{b.label}</div>
          <div style={{ height: 10, borderRadius: 5, background: "color-mix(in srgb, " + theme.text.accent + " 18%, transparent)" }}>
            <div style={{ width: (100 * b.value) / max + "%", height: "100%", borderRadius: 5, background: theme.text.accent }} />
          </div>
          <div style={{ fontSize: 13, fontVariantNumeric: "tabular-nums" }}>{b.display ?? String(b.value)}</div>
        </div>
      ))}
    </div>
  );
}

export function Callout({
  children,
  lead,
  tone,
}: {
  children?: React.ReactNode;
  lead?: React.ReactNode;
  tone?: string;
}) {
  const theme = useGrokTheme();
  const warn = tone === "warning";
  const danger = tone === "danger";
  const accent = danger ? "#b91c1c" : warn ? "#b45309" : theme.text.accent;
  return (
    <div
      style={{
        border: "1px solid " + accent,
        borderRadius: 10,
        padding: "10px 12px",
        background: "color-mix(in srgb, " + accent + " 10%, transparent)",
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}
    >
      {lead ? <div style={{ fontWeight: 700, color: theme.text.primary }}>{lead}</div> : null}
      <div style={{ fontSize: 14, lineHeight: 1.5, color: theme.text.primary }}>{children}</div>
    </div>
  );
}

export function Status({ children, tone }: { children?: React.ReactNode; tone?: string }) {
  const map: { [k: string]: { bg: string; fg: string } } = {
    success: { bg: "#dcfce7", fg: "#166534" },
    warning: { bg: "#ffedd5", fg: "#9a3412" },
    danger: { bg: "#fee2e2", fg: "#991b1b" },
    neutral: { bg: "#f5f5f4", fg: "#44403c" },
  };
  const c = map[tone || "neutral"] || map.neutral;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "2px 8px",
        borderRadius: 999,
        background: c.bg,
        color: c.fg,
        fontSize: 13,
        fontWeight: 700,
        lineHeight: "18px",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

export function Input({
  label,
  value,
  onChange,
}: {
  label?: string;
  value?: string;
  onChange?: (value: string) => void;
}) {
  const theme = useGrokTheme();
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, width: "100%" }}>
      {label ? <span style={{ fontSize: 13, color: theme.text.secondary }}>{label}</span> : null}
      <input
        value={value ?? ""}
        onChange={(e) => onChange?.(e.target.value)}
        style={{
          width: "100%",
          padding: "8px 10px",
          borderRadius: 8,
          border: "1px solid " + theme.border.default,
          background: "Canvas",
          color: theme.text.primary,
          fontSize: 14,
        }}
      />
    </label>
  );
}
