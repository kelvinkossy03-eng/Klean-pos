import { NextResponse } from 'next/server'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { listPrintJobs, markPrintJobPrinted } from '@/lib/pos/orders'
import { requireApiStaff } from '@/lib/pos/session'

export async function GET(request: Request) {
  try {
    await requireApiStaff()
    const station = new URL(request.url).searchParams.get('station')
    const filter = station === 'kitchen' || station === 'bar' || station === 'cashier' ? station : 'all'
    const jobs = await listPrintJobs(filter)
    return NextResponse.json({ jobs })
  } catch (error) {
    return jsonError(error)
  }
}

export async function PATCH(request: Request) {
  try {
    await requireApiStaff()
    const body = (await readJson(request)) as { jobId?: unknown }
    const jobId = Number(body.jobId)
    if (!Number.isInteger(jobId) || jobId <= 0) throw new BadRequestError('Print job not found.')
    const job = await markPrintJobPrinted(jobId)
    if (!job) throw new BadRequestError('Print job not found.')
    return NextResponse.json({ job })
  } catch (error) {
    return jsonError(error)
  }
}
