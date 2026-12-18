import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { errorResponse } from '@/lib/http'

export async function GET() {
  try {
    const { data, error } = await getSupabaseAdmin()
      .from('fr_states')
      .select('id, abbr, name, country, status, status_label, total_markets, counts')
      .order('name')

    if (error) throw new Error(error.message)
    return NextResponse.json(data ?? [])
  } catch (err) {
    return errorResponse(err, 'states', 'Failed to load states')
  }
}
