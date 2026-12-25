'use client'

import type { PrintPayload } from '@/lib/pos/types'

function Naira({ amount }: { amount: number }) {
  return <>₦{Math.round(amount).toLocaleString('en-NG')}</>
}

export function PrintSheet({ payload, paperWidth }: { payload: PrintPayload; paperWidth?: 58 | 80 }) {
  const resolvedPaperWidth = paperWidth ?? payload.paperWidth ?? 80
  const isReceipt = payload.paymentStatus !== undefined || payload.totalNaira !== undefined
  return (
    <div className="print-sheet" data-paper-width={resolvedPaperWidth} aria-hidden="true">
      <div style={{ width: `calc(${resolvedPaperWidth}mm - 6mm)`, maxWidth: '100%', margin: '0 auto' }}>
        <div style={{ textAlign: 'center', fontWeight: 700, fontSize: '14px', letterSpacing: '0.04em' }}>
          {payload.restaurantName}
        </div>
        <div style={{ textAlign: 'center', fontSize: '11px' }}>
          {payload.branch} · {payload.address}
          <br />
          {payload.phone}
        </div>
        <div style={{ borderTop: '1px dashed #000', margin: '5px 0' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
          <span>{payload.stationLabel}</span>
          <span>{payload.orderNumber}</span>
        </div>
        <div style={{ fontSize: '11px', marginTop: '4px' }}>
          {payload.orderTypeLabel}
          {payload.tableLabel ? ` · Table ${payload.tableLabel}` : ''}
          {payload.guestName ? ` · ${payload.guestName}` : ''}
          {payload.ticketNumber ? ` · Ticket ${payload.ticketNumber}` : ''}
          <br />
          {payload.staffName ? `Served by ${payload.staffName} · ` : ''}
          {new Date(payload.createdAt).toLocaleString('en-NG')}
        </div>
        <div style={{ borderTop: '1px dashed #000', margin: '8px 0' }} />
        <table style={{ width: '100%', fontSize: '11px', borderCollapse: 'collapse' }}>
          <tbody>
            {payload.items.map((item, index) => (
              <tr key={`${item.name}-${index}`}>
                <td style={{ verticalAlign: 'top', padding: '2px 0', width: '26px', fontWeight: 700 }}>{item.quantity}×</td>
                <td style={{ verticalAlign: 'top', padding: '3px 0' }}>
                  <div style={{ fontWeight: 600 }}>{item.name}</div>
                  {item.plateNumber && <div style={{ fontSize: '11px', fontWeight: 700 }}>PLATE {item.plateNumber}</div>}
                  {item.options.length > 0 && <div style={{ fontSize: '11px' }}>+ {item.options.join(', ')}</div>}
                  {item.notes && <div style={{ fontSize: '11px', fontStyle: 'italic' }}>Note: {item.notes}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isReceipt && (
          <>
            <div style={{ borderTop: '1px dashed #000', margin: '8px 0' }} />
            <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
              <tbody>
                {typeof payload.subtotalNaira === 'number' && (
                  <tr>
                    <td>Subtotal</td>
                    <td style={{ textAlign: 'right' }}>
                      <Naira amount={payload.subtotalNaira} />
                    </td>
                  </tr>
                )}
                {!!payload.discountNaira && (
                  <tr>
                    <td>Discount</td>
                    <td style={{ textAlign: 'right' }}>
                      -<Naira amount={payload.discountNaira} />
                    </td>
                  </tr>
                )}
                {!!payload.vatNaira && (
                  <tr>
                    <td>VAT (included)</td>
                    <td style={{ textAlign: 'right' }}>
                      <Naira amount={payload.vatNaira} />
                    </td>
                  </tr>
                )}
                {!!payload.serviceChargeNaira && (
                  <tr>
                    <td>Service charge</td>
                    <td style={{ textAlign: 'right' }}>
                      <Naira amount={payload.serviceChargeNaira} />
                    </td>
                  </tr>
                )}
                {!!payload.tipNaira && (
                  <tr>
                    <td>Tip</td>
                    <td style={{ textAlign: 'right' }}>
                      <Naira amount={payload.tipNaira} />
                    </td>
                  </tr>
                )}
                <tr style={{ fontWeight: 700, fontSize: '13px' }}>
                  <td style={{ paddingTop: '4px' }}>Total</td>
                  <td style={{ textAlign: 'right', paddingTop: '4px' }}>
                    <Naira amount={payload.totalNaira ?? 0} />
                  </td>
                </tr>
                {typeof payload.amountPaidNaira === 'number' && (
                  <>
                    <tr>
                      <td>Paid ({payload.paymentMethod ?? payload.paymentStatus})</td>
                      <td style={{ textAlign: 'right' }}>
                        <Naira amount={payload.amountPaidNaira} />
                      </td>
                    </tr>
                    {!!payload.changeNaira && (
                      <tr>
                        <td>Change</td>
                        <td style={{ textAlign: 'right' }}>
                          <Naira amount={payload.changeNaira} />
                        </td>
                      </tr>
                    )}
                  </>
                )}
              </tbody>
            </table>
          </>
        )}
        <div style={{ borderTop: '1px dashed #000', margin: '8px 0' }} />
        <div style={{ textAlign: 'center', fontSize: '11px' }}>{payload.footer}</div>
      </div>
    </div>
  )
}
