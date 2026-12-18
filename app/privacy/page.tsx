import type { Metadata } from 'next'
import Link from 'next/link'
import Header from '@/components/Header'

// Written from what the code does (see docs/LEGAL-TODO.md: draft for legal review).
// The contact section renders only when NEXT_PUBLIC_CONTACT_EMAIL is set.

export const metadata: Metadata = {
  title: 'Privacy | FarmRegs',
  description: 'What FarmRegs collects, why, who processes it, and how to ask for deletion.',
}

const LAST_UPDATED = '15 December 2026'

function contactEmail(): string | null {
  const v = (process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? '').trim()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null
}

const h2 = 'font-[family-name:var(--font-heading)] text-xl font-semibold text-[var(--navy)] mt-10 mb-3'
const p = 'text-[15px] leading-relaxed text-[var(--ink)] font-[family-name:var(--font-body)] mb-3'
const li = 'text-[15px] leading-relaxed text-[var(--ink)] font-[family-name:var(--font-body)]'

export default function PrivacyPage() {
  const email = contactEmail()
  return (
    <div className="min-h-screen bg-[var(--white)]">
      <Header />
      <main className="max-w-2xl mx-auto px-6 py-12">
        <h1 className="font-[family-name:var(--font-heading)] text-3xl font-semibold text-[var(--navy)] mb-2">Privacy</h1>
        <p className="text-sm text-[var(--muted)] font-[family-name:var(--font-body)] mb-8">Last updated: {LAST_UPDATED}</p>

        <p className={p}>
          This page explains what FarmRegs keeps about you and your farm, why, and who helps us run the service.
          You can browse the regulation map, market pages and the changes feed without an account. We only keep
          personal details once you sign up.
        </p>

        <h2 className={h2}>What we collect</h2>
        <ul className="list-disc pl-5 space-y-2 mb-3">
          <li className={li}><strong>Your account:</strong> your email address, and your name if you give it or sign in with Google.</li>
          <li className={li}><strong>Your farm profile:</strong> farm name, country, state, farm type, acreage, the market you pin, your main commodity if it is set, and your plan (free or Pro).</li>
          <li className={li}><strong>Your documents list:</strong> the details you type in for each certificate or permit: name, type, issuing body, expiry date, status and notes. FarmRegs does not store the files themselves.</li>
          <li className={li}><strong>Your checklist:</strong> which checklist items you tick.</li>
          <li className={li}><strong>Alerts:</strong> the alerts we add to your dashboard when a rule or change matches your farm.</li>
          <li className={li}><strong>Questions to Fairchild:</strong> what you type in the chat. We send it, with your farm details, to OpenAI to get an answer. FarmRegs does not save the conversation.</li>
          <li className={li}><strong>Billing, if you buy Pro:</strong> your Stripe customer id, subscription status, price and renewal date. Stripe handles your card. FarmRegs never sees or stores card numbers.</li>
        </ul>
        <p className={p}>
          Sign-in uses cookies set by Supabase to keep you signed in. FarmRegs does not use advertising or analytics cookies.
        </p>

        <h2 className={h2}>Why we use it</h2>
        <ul className="list-disc pl-5 space-y-2 mb-3">
          <li className={li}>To show the rules, checklist, alerts and expiry dates that match your farm.</li>
          <li className={li}>To let Fairchild answer with your farm in mind.</li>
          <li className={li}>To send the compliance digest email when you ask for it.</li>
          <li className={li}>To run Pro billing.</li>
        </ul>

        <h2 className={h2}>Who processes it for us</h2>
        <ul className="list-disc pl-5 space-y-2 mb-3">
          <li className={li}><strong>Supabase:</strong> stores the data above and handles sign-in (email links and Google sign-in).</li>
          <li className={li}><strong>OpenAI:</strong> writes Fairchild&apos;s answers from your question and farm details, and writes the short summaries on the changes feed (those use public Federal Register text, not your data).</li>
          <li className={li}><strong>Resend:</strong> sends the compliance digest email to your address when you ask for it.</li>
          <li className={li}><strong>Stripe:</strong> takes payment for Pro.</li>
          <li className={li}><strong>Vercel:</strong> hosts the website and keeps standard request logs.</li>
          <li className={li}><strong>Google:</strong> only if you choose &quot;Sign in with Google&quot;.</li>
        </ul>

        <h2 className={h2}>What we do not do</h2>
        <p className={p}>We do not sell your data. We do not share it with advertisers.</p>

        <h2 className={h2}>Deleting your data</h2>
        <p className={p}>
          You can ask us to delete your account. We will delete your farm profile, documents list, checklist ticks,
          alerts and sign-in account. If you bought Pro, Stripe keeps its own payment records under its own privacy policy.
          {email ? ' Email us at the address below to ask.' : ' Contact FarmRegs to ask.'}
        </p>

        {email && (
          <>
            <h2 className={h2}>Contact</h2>
            <p className={p} data-testid="privacy-contact">
              Questions or deletion requests: <a href={`mailto:${email}`} className="text-[var(--ocean)] hover:underline">{email}</a>
            </p>
          </>
        )}

        <p className="mt-12 text-sm">
          <Link href="/" className="text-[var(--ocean)] hover:underline font-[family-name:var(--font-body)]">Back to the home page</Link>
        </p>
      </main>
    </div>
  )
}
