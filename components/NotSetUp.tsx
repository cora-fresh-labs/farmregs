import Link from 'next/link'

/**
 * Shown when the server answers 503 not_configured. It never names env vars:
 * the server log has those for the owner.
 */
export default function NotSetUp({ what = 'This part of FarmRegs' }: { what?: string }) {
  return (
    <div className="max-w-md mx-auto text-center py-16 px-6" data-testid="not-set-up">
      <h2 className="font-[family-name:var(--font-heading)] text-xl font-semibold text-[var(--navy)] mb-2">
        {what} is not set up yet
      </h2>
      <p className="text-sm text-[var(--slate)] font-[family-name:var(--font-body)] mb-6">
        We are getting it ready. Please check back soon.
      </p>
      <Link href="/" className="text-sm text-[var(--ocean)] hover:underline font-[family-name:var(--font-body)]">
        Back to the home page
      </Link>
    </div>
  )
}
