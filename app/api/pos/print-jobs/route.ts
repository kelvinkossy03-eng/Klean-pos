import { NextResponse } from 'next/server'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { listPrintJobs, markPrintJobPrinted } from '@/lib/pos/orders'
import { ApiAuthError, requireApiStaff } from '@/lib/pos/session'
import { MANAGEMENT_ROLES } from '@/lib/pos/types'

export async function GET(request: Request) {
  try {
    const { context } = await requireApiStaff()
    const station = new URL(request.url).searchParams.get('station')
    const requested = station === 'kitchen' || station === 'bar' || station === 'cashier' ? station : 'all'
    let filter: 'kitchen' | 'bar' | 'cashier' | 'all' = requested
    if (!MANAGEMENT_ROLES.includes(context.actualRole)) {
      const ownStation = context.actualRole === 'kitchen' ? 'kitchen'
        : context.actualRole === 'bar' ? 'bar'
        : context.actualRole === 'cashier' ? 'cashier'
        : null
      if (!ownStation) throw new ApiAuthError('Your role cannot access printer queues.', 403)
      if (requested !== 'all' && requested !== ownStation) {
        throw new ApiAuthError('You cannot access another station’s printer queue.', 403)
      }
      filter = ownStation
    }
    const jobs = await listPrintJobs(filter)
    return NextResponse.json({ jobs })
  } catch (error) {
    return jsonError(error)
  }
}

export async function PATCH(request: Request) {
  try {
    const { context } = await requireApiStaff()
    const body = (await readJson(request)) as { jobId?: unknown }
    const jobId = Number(body.jobId)
    if (!Number.isInteger(jobId) || jobId <= 0) throw new BadRequestError('Print job not found.')
    const job = await markPrintJobPrinted(jobId, context.actualRole)
    if (!job) throw new BadRequestError('Print job not found.')
    return NextResponse.json({ job })
  } catch (error) {
    return jsonError(error)
  }
}
