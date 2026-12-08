import type { ReactNode } from 'react'
import Logo from '../Logo'

/** The sheet of the pages shown outside the layout: sign in, change password. */
export default function AuthCard({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-mission p-6 text-ink">
      <div className="flex items-center gap-2.5">
        <Logo />
        <span className="text-display tracking-[0.04em]">Tracker</span>
      </div>
      <section className="w-full max-w-sm rounded-xs border border-rule-strong bg-surface">
        <div className="flex flex-col gap-1 border-b border-rule px-6 py-4">
          <h1 className="text-display-sm">{title}</h1>
          <p className="text-small text-muted">{subtitle}</p>
        </div>
        <div className="flex flex-col gap-4 px-6 py-5">{children}</div>
      </section>
    </main>
  )
}
