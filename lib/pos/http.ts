import { NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { ApiAuthError } from '@/lib/pos/session'

export class BadRequestError extends Error {}

export function jsonError(error: unknown) {
  if (error instanceof ApiAuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  if (error instanceof BadRequestError) {
    return NextResponse.json({ error: error.message }, { status: 400 })
  }
  if (error instanceof ZodError) {
    return NextResponse.json({ error: 'Please check the details you entered.', details: error.issues }, { status: 422 })
  }
  console.error('[pos] API error:', error)
  return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    throw new BadRequestError('Invalid request body.')
  }
}
