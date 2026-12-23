import { NextResponse } from 'next/server'
import { getCatalog } from '@/lib/pos/admin'
import { jsonError } from '@/lib/pos/http'
import { requireApiStaff } from '@/lib/pos/session'

export async function GET() {
  try {
    await requireApiStaff()
    const catalog = await getCatalog()
    return NextResponse.json({ catalog, now: new Date().toISOString() })
  } catch (error) {
    return jsonError(error)
  }
}
