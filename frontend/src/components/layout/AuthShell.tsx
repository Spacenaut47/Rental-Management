import type { ReactNode } from "react";
import { Building2 } from "lucide-react";
import authBackdrop from "../../assets/auth-industrial-bg.webp";

type AuthShellProps = {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
  eyebrow?: string;
  headline?: string;
  tagline?: string;
};

export default function AuthShell({
  title,
  subtitle,
  children,
  footer,
  eyebrow = "Portfolio Operations",
  headline = "Quiet precision for every property.",
  tagline = "Leases, rent collection, maintenance, and tenant access unified in one disciplined workspace.",
}: AuthShellProps) {
  return (
    <div className="relative flex min-h-screen w-full overflow-hidden bg-zinc-950 pt-14">
      <img
        src={authBackdrop}
        alt=""
        aria-hidden="true"
        decoding="async"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-70 grayscale contrast-110 select-none"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-20 [mask-image:radial-gradient(ellipse_at_center,black_35%,transparent_85%)]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-linear-to-r from-zinc-950/90 via-zinc-950/55 to-zinc-950/75"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-linear-to-t from-zinc-950/90 via-transparent to-zinc-950/40"
      />

      <div className="relative z-10 mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 items-center gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[1.15fr_minmax(0,27rem)] lg:items-stretch lg:gap-16 lg:px-12 lg:py-14">
        <div className="hidden py-4 lg:flex lg:flex-col lg:justify-between">
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-zinc-950/60 px-3 py-1 font-mono text-[11px] tracking-[0.18em] text-zinc-200 uppercase backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
            <span>{eyebrow}</span>
          </div>

          <div className="max-w-xl space-y-4">
            <p className="font-display text-4xl leading-[1.08] font-semibold tracking-tight text-white xl:text-5xl">
              {headline}
            </p>
            <p className="text-base leading-relaxed text-zinc-300">{tagline}</p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/15 pt-4 font-mono text-[11px] tracking-widest text-zinc-300 uppercase">
              <span>RBAC Access</span>
              <span>Audit Trail</span>
              <span>Real-time Ledger</span>
            </div>
          </div>
        </div>

        <div className="flex w-full items-center justify-center lg:justify-end">
          <div className="w-full max-w-md animate-scale-in rounded-2xl border border-line/80 bg-surface p-7 shadow-2xl ring-1 ring-white/15 sm:p-8">
            <div className="mb-6">
              <span className="mb-4 grid h-10 w-10 place-items-center rounded-xl bg-brand text-white shadow-sm">
                <Building2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <h1 className="page-title">{title}</h1>
              <p className="mt-1 text-sm text-muted">{subtitle}</p>
            </div>
            {children}
            {footer ? (
              <div className="mt-6 border-t border-line pt-4 text-sm text-muted">{footer}</div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
