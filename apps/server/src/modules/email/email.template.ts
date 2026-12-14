import { formatMoney } from '@library/shared';
import { EMAIL } from '../../config/settings.js';
import type { OrderRecord } from '../../config/models.js';

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => {
    const escaped: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return escaped[character] ?? character;
  });

const { locale, ...dateOptions } = EMAIL.format;
const dateFormat = new Intl.DateTimeFormat(locale, dateOptions);
const date = (value: Date) =>
  dateFormat.format(value) + ' ' + dateOptions.timeZone;

export function renderConfirmation(id: string, order: OrderRecord) {
  const { receipt } = EMAIL;
  const summary = [
    receipt.orderId + ': ' + id,
    receipt.rentalDate + ': ' + date(order.orderDate),
    receipt.dueDate + ': ' + date(order.dueDate),
    ...order.items.map(
      (item) =>
        item.title +
        ' | ' +
        item.format +
        ' | ' +
        receipt.quantity +
        ': ' +
        item.quantity +
        ' | ' +
        formatMoney(item.lineTotalMinor, order.currency),
    ),
    receipt.totalFee + ': ' + formatMoney(order.totalFeeMinor, order.currency),
  ];
  const { heading, greeting } = receipt;
  return {
    subject: heading + ' — ' + id,
    text: [greeting, '', ...summary].join('\n'),
    html:
      '<h1>' +
      escapeHtml(heading) +
      '</h1><p>' +
      escapeHtml(greeting) +
      '</p><ul>' +
      summary.map((line) => '<li>' + escapeHtml(line) + '</li>').join('') +
      '</ul>',
  };
}
