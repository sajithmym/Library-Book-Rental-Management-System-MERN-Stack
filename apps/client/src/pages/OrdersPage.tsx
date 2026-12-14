import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';
import { EMAIL_STATUS, formatMoney, LIMITS } from '@library/shared';
import type { OrderDto, EmailStatus } from '@library/shared';
import { api, pageApi } from '../api/http';
import { Container } from '../components/layout/Container';
import { Button } from '../components/ui/Button';
import { ButtonLink } from '../components/ui/ButtonLink';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState, Loading, Notice } from '../components/ui/Feedback';
import { Pagination } from '../components/ui/Pagination';
import { keys } from '../config/query-keys';
import { routes } from '../config/routes';
import { useSession } from '../features/auth/session';

const dateFormat = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});
const date = (value: string) => dateFormat.format(new Date(value)) + ' UTC';

export function OrdersPage() {
  const { data: user } = useSession();
  const [params, setParams] = useSearchParams();
  const rawPage = Number(params.get('page') ?? '1');
  const page =
    Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= LIMITS.page
      ? rawPage
      : 1;
  const query = useQuery({
    queryKey: [...keys.orders(user?.id ?? ''), 'list', page],
    enabled: Boolean(user),
    meta: { userId: user?.id },
    queryFn: ({ signal }) => pageApi<OrderDto>('/orders?page=' + page, signal),
  });
  return (
    <Container className="space-y-5 py-8">
      <h1 className="font-heading text-section">My rentals</h1>
      {query.isPending && <Loading>Loading your rentals…</Loading>}
      {query.isError && (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      )}
      {query.data && !query.data.data.length && (
        <EmptyState
          title="No rentals on this page"
          description="Confirmed rentals appear in your history."
          action={
            <ButtonLink variant="secondary" to={routes.catalog}>
              Browse books
            </ButtonLink>
          }
        />
      )}
      {query.data && (
        <>
          <ul className="space-y-3">
            {query.data.data.map((order) => (
              <li
                key={order.id}
                className="rounded-panel border border-line bg-surface p-4"
              >
                <Link
                  className="font-semibold text-brand underline"
                  to={routes.order(order.id)}
                >
                  Rental {order.id.slice(-8)}
                </Link>
                <p className="mt-1 text-sm text-muted">
                  Ordered {date(order.orderDate)} · Due {date(order.dueDate)}
                </p>
                <p>{formatMoney(order.totalFeeMinor, order.currency)}</p>
              </li>
            ))}
          </ul>
          <Pagination
            meta={query.data.meta}
            onPage={(next) => setParams({ page: String(next) })}
          />
        </>
      )}
    </Container>
  );
}

const emailMessage = {
  [EMAIL_STATUS.pending]: 'Your confirmation email is being sent.',
  [EMAIL_STATUS.processing]: 'Your confirmation email is being sent.',
  [EMAIL_STATUS.sent]: 'Confirmation email sent.',
  [EMAIL_STATUS.failed]:
    'Your rental is confirmed, but we could not send the email. The details are available below.',
} satisfies Record<EmailStatus, string>;

export function OrderPage() {
  const { data: user } = useSession();
  const { orderId = '' } = useParams();
  const [started] = useState(Date.now);
  const query = useQuery({
    queryKey: keys.order(user?.id ?? '', orderId),
    enabled: Boolean(user),
    meta: { userId: user?.id },
    queryFn: ({ signal }) =>
      api<OrderDto>('/orders/' + encodeURIComponent(orderId), { signal }),
    refetchInterval: (current) => {
      const status = current.state.data?.emailStatus;
      return Date.now() - started < 60_000 &&
        (status === EMAIL_STATUS.pending || status === EMAIL_STATUS.processing)
        ? 2500
        : false;
    },
  });
  const order = query.data;
  return (
    <Container className="space-y-5 py-8">
      <Link className="text-brand underline" to={routes.orders}>
        Back to my rentals
      </Link>
      {query.isPending && <Loading>Loading your rental…</Loading>}
      {query.isError && (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      )}
      {order && (
        <article className="space-y-5">
          <h1 className="font-heading text-section">Rental confirmed</h1>
          <Notice>{emailMessage[order.emailStatus]}</Notice>
          <dl className="grid gap-4 rounded-panel border border-line bg-surface p-5 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-muted">Order ID</dt>
              <dd className="break-all">{order.id}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Rental date</dt>
              <dd>{date(order.orderDate)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Due date</dt>
              <dd>{date(order.dueDate)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Total fee</dt>
              <dd>{formatMoney(order.totalFeeMinor, order.currency)}</dd>
            </div>
          </dl>
          <ul className="divide-y divide-line">
            {order.items.map((item) => (
              <li
                key={item.bookId + ':' + item.format}
                className="flex flex-wrap justify-between gap-2 py-3"
              >
                <span>
                  {item.title} · {item.format} × {item.quantity}
                </span>
                <span>{formatMoney(item.lineTotalMinor, order.currency)}</span>
              </li>
            ))}
          </ul>
          {(order.emailStatus === EMAIL_STATUS.pending ||
            order.emailStatus === EMAIL_STATUS.processing) && (
            <Button
              variant="secondary"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              Refresh email status
            </Button>
          )}
        </article>
      )}
    </Container>
  );
}
