import {
  ORDER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  type PosOrder,
  type PosOrderTicket,
  type PosSettings,
  type PrintPayload,
} from '@/lib/pos/types'

function baseHeader(settings: PosSettings) {
  return {
    restaurantName: settings.restaurant.name,
    branch: settings.restaurant.branch,
    address: `${settings.restaurant.address}, ${settings.restaurant.city}`,
    phone: settings.restaurant.phone,
  }
}

export function buildReceiptPayload(order: PosOrder, settings: PosSettings): PrintPayload {
  return {
    ...baseHeader(settings),
    orderNumber: order.orderNumber,
    stationLabel: 'RECEIPT',
    orderTypeLabel: ORDER_TYPE_LABELS[order.orderType],
    tableLabel: order.tableLabel,
    guestName: order.guestName,
    staffName: settings.receipts.showStaffName ? order.staffName : null,
    createdAt: order.createdAt,
    items: order.items.map((item) => ({
      quantity: item.quantity,
      name: item.name,
      options: item.options.map((option) => option.optionName),
      notes: item.notes,
    })),
    subtotalNaira: order.subtotalNaira,
    discountNaira: order.discountNaira,
    vatNaira: settings.receipts.showVatLine ? order.vatNaira : 0,
    serviceChargeNaira: order.serviceChargeNaira,
    tipNaira: order.tipNaira,
    totalNaira: order.totalNaira,
    paymentMethod: order.paymentMethod ? PAYMENT_METHOD_LABELS[order.paymentMethod] : null,
    paymentStatus: order.paymentStatus,
    amountPaidNaira: order.amountPaidNaira,
    changeNaira: order.changeNaira,
    footer: settings.restaurant.receiptFooter,
  }
}

export function buildKotPayload(order: PosOrder, ticket: PosOrderTicket, settings: PosSettings): PrintPayload {
  const stationLabel = ticket.station === 'kitchen' ? 'KITCHEN' : 'BAR'
  return {
    ...baseHeader(settings),
    orderNumber: order.orderNumber,
    stationLabel,
    orderTypeLabel: ORDER_TYPE_LABELS[order.orderType],
    tableLabel: order.tableLabel,
    guestName: order.guestName,
    staffName: order.staffName,
    createdAt: order.createdAt,
    ticketNumber: ticket.ticketNumber,
    items: order.items
      .filter((item) => item.station === ticket.station)
      .map((item) => ({
        quantity: item.quantity,
        name: item.name,
        options: item.options.map((option) => option.optionName),
        notes: item.notes,
      })),
    footer: settings.restaurant.kotFooter,
  }
}
