import type { ButtonHTMLAttributes, InputHTMLAttributes, PropsWithChildren, ReactNode } from "react";

import appIcon from "../assets/app-icon.png";
import { cn } from "../lib/utils";
import { isOpsHostname } from "../lib/utils";

export function AppFrame({ children }: PropsWithChildren) {
  const hostname = typeof window === "undefined" ? "" : window.location.hostname;
  const isOps = isOpsHostname(hostname);

  return (
    <div className="min-h-screen">
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute top-[-80px] right-[-70px] h-[220px] w-[220px] rounded-full bg-white/30 mix-blend-overlay blur-xl lg:blur-sm lg:mix-blend-normal" />
        <div className="absolute bottom-[120px] left-[-80px] h-[260px] w-[260px] rounded-full bg-brand-50/90 blur-xl lg:blur-sm" />
      </div>

      <header className="fixed top-0 left-0 right-0 z-50 border-b border-white/20 bg-white/40 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <a href="/" aria-label="Gal Sync home" className="flex items-center gap-3">
            <img src={appIcon} alt="Gal Sync logo" className="h-8 w-8 rounded-[8px] shadow-sm" />
            <span className="text-xl font-extrabold tracking-tight text-ink-900">Gal Sync</span>
          </a>

          <div className="flex items-center gap-3">
            <a href="/support" className="hidden text-sm font-bold text-ink-900/70 transition-colors hover:text-ink-900 md:inline-flex">
              Support
            </a>
            <span className="glass-pill rounded-full px-4 py-2 text-sm font-extrabold text-ink-900/70">
              {isOps ? "Ops Portal" : "Customer Portal"}
            </span>
          </div>
        </div>
      </header>

      <div className="px-4 pt-24 pb-8 md:px-8">{children}</div>
    </div>
  );
}

export function Panel({
  className,
  children,
}: PropsWithChildren<{
  className?: string;
}>) {
  return <section className={cn("panel rounded-[var(--radius-panel)] p-6", className)}>{children}</section>;
}

export function Surface({
  className,
  children,
}: PropsWithChildren<{
  className?: string;
}>) {
  return <section className={cn("surface rounded-3xl p-5", className)}>{children}</section>;
}

export function Heading({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="space-y-2">
        {eyebrow ? <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-brand-700/85">{eyebrow}</p> : null}
        <div className="space-y-1">
          <h1 className="text-3xl font-extrabold tracking-tight text-ink-900 md:text-4xl">{title}</h1>
          {subtitle ? <p className="max-w-2xl text-sm font-medium leading-6 text-ink-500/90">{subtitle}</p> : null}
        </div>
      </div>
      {action}
    </div>
  );
}

export function StatCard({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  tone?: "default" | "brand" | "accent";
}) {
  return (
    <Surface
      className={cn(
        "space-y-2 rounded-[24px] p-5",
        tone === "brand" && "bg-brand-50/78",
        tone === "accent" && "bg-accent-100/72",
      )}
    >
      <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-ink-500/85">{label}</p>
      <div className="text-3xl font-extrabold tracking-tight text-ink-900">{value}</div>
    </Surface>
  );
}

export function Button({
  children,
  className,
  variant = "primary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost";
}) {
  return (
    <button
      className={cn(
        "inline-flex h-12 items-center justify-center rounded-full px-6 text-sm font-extrabold transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "bg-brand-500 text-white shadow-[0_10px_20px_rgba(20,110,115,0.24)]",
        variant === "secondary" && "bg-white/72 text-ink-900 shadow-soft border border-white/55",
        variant === "ghost" && "glass-pill text-ink-900/78",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "h-12 w-full rounded-[22px] border border-white/60 bg-white/72 px-4 text-sm font-semibold text-ink-900 outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-200/60",
        props.className,
      )}
    />
  );
}

export function Label({ children }: PropsWithChildren) {
  return <label className="text-xs font-extrabold uppercase tracking-[0.18em] text-ink-500/85">{children}</label>;
}

export function Badge({
  children,
  tone = "neutral",
}: PropsWithChildren<{
  tone?: "neutral" | "success" | "warning" | "danger";
}>) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-[0.14em]",
        tone === "neutral" && "glass-pill text-ink-700",
        tone === "success" && "bg-brand-50 text-brand-700",
        tone === "warning" && "bg-accent-100 text-[color:var(--color-accent-500)]",
        tone === "danger" && "bg-[rgba(255,255,255,0.82)] text-[color:var(--color-accent-500)]",
      )}
    >
      {children}
    </span>
  );
}
