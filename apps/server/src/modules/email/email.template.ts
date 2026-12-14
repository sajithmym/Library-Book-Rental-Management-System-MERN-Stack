import { formatMoney } from '@library/shared';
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

const dateFormat = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});
const date = (value: Date) => dateFormat.format(value) + ' UTC';

export function renderConfirmation(id: string, order: OrderRecord) {
  const summary = [
    'Order ID: ' + id,
    'Rental date: ' + date(order.orderDate),
    'Due date: ' + date(order.dueDate),
    ...order.items.map(
      (item) =>
        item.title +
        ' | ' +
        item.format +
        ' | Quantity: ' +
        item.quantity +
        ' | ' +
        formatMoney(item.lineTotalMinor, order.currency),
    ),
    'Total fee: ' + formatMoney(order.totalFeeMinor, order.currency),
  ];
  const greeting = 'Thank you for renting from the library.';
  return {
    subject: 'Rental confirmation — ' + id,
    text: [greeting, '', ...summary].join('\n'),
    html:
      '<h1>Rental confirmation</h1><p>' +
      greeting +
      '</p><ul>' +
      summary.map((line) => '<li>' + escapeHtml(line) + '</li>').join('') +
      '</ul>',
  };
}
