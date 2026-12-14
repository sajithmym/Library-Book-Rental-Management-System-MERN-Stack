import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import {
  LIMITS,
  meetsPasswordMinimum,
  PASSWORD_MESSAGES,
} from '@library/shared';
import type { UserDto } from '@library/shared';
import { z } from 'zod';
import { api, ApiError } from '../api/http';
import { clearPrivate } from '../app/providers';
import { Container } from '../components/layout/Container';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { ErrorState, Loading } from '../components/ui/Feedback';
import { keys } from '../config/query-keys';
import { routes, safeDestination } from '../config/routes';
import { useSession } from '../features/auth/session';
import { mergeGuestCart } from '../features/cart/cart';

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .pipe(z.email('Enter a valid email address.').max(LIMITS.email)),
  password: z
    .string()
    .min(1, PASSWORD_MESSAGES.required)
    .refine(
      (value) => new TextEncoder().encode(value).length <= LIMITS.passwordBytes,
      PASSWORD_MESSAGES.maximum,
    ),
});
const namedSchema = loginSchema.extend({
  name: z.string().trim().max(LIMITS.name).optional(),
});
type Credentials = z.input<typeof namedSchema>;

export function AuthPage({
  registerAccount = false,
}: {
  registerAccount?: boolean;
}) {
  const [params] = useSearchParams();
  const next = safeDestination(params.get('next'));
  const navigate = useNavigate();
  const client = useQueryClient();
  const session = useSession();
  const [failure, setFailure] = useState<unknown>(null);
  const [merging, setMerging] = useState(false);
  const title = registerAccount ? 'Create an account' : 'Log in';

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Credentials>({
    resolver: zodResolver(
      namedSchema.superRefine((input, context) => {
        if (registerAccount && !meetsPasswordMinimum(input.password)) {
          context.addIssue({
            code: 'custom',
            path: ['password'],
            message: PASSWORD_MESSAGES.minimum,
          });
        }
        if (registerAccount && (input.name?.length ?? 0) < 2) {
          context.addIssue({
            code: 'custom',
            path: ['name'],
            message: 'Enter your name.',
          });
        }
      }),
    ),
    defaultValues: { name: '', email: '', password: '' },
  });

  async function submit({ name, email, password }: Credentials) {
    setFailure(null);
    let authenticated = false;
    try {
      const user = await api<UserDto>(
        registerAccount ? '/auth/register' : '/auth/login',
        {
          method: 'POST',
          body: registerAccount
            ? { name, email, password }
            : { email, password },
        },
      );
      authenticated = true;
      setMerging(true);
      await clearPrivate(client);
      await client.cancelQueries({ queryKey: keys.session });
      client.setQueryData(keys.session, user);
      const merged = await mergeGuestCart();
      if (merged.cart) client.setQueryData(keys.cart(user.id), merged.cart);
      await navigate(merged.cleared ? next : routes.cart, {
        replace: true,
        ...(merged.cleared
          ? {}
          : {
              state: {
                mergeWarning:
                  'Your guest cart changed while it was being merged. Review both carts before merging again.',
              },
            }),
      });
    } catch (error) {
      if (authenticated) {
        await navigate(routes.cart, {
          replace: true,
          state: {
            mergeWarning:
              error instanceof ApiError
                ? error.message
                : 'The guest cart could not be merged. Review it and try again.',
          },
        });
        return;
      }
      setFailure(error);
      if (error instanceof ApiError) {
        for (const detail of error.details) {
          if (
            detail.field === 'name' ||
            detail.field === 'email' ||
            detail.field === 'password'
          ) {
            setError(detail.field, { type: 'server', message: detail.message });
          }
        }
      }
    } finally {
      setMerging(false);
    }
  }

  if (session.data && !merging && !isSubmitting)
    return <Navigate to={next} replace />;

  return (
    <Container className="py-10">
      <section className="mx-auto max-w-md space-y-5">
        <h1 className="font-heading text-section">{title}</h1>
        {session.isPending && <Loading>Checking your session…</Loading>}
        {session.isError && (
          <ErrorState
            error={session.error}
            retry={() => void session.refetch()}
          />
        )}
        {!session.isPending && !session.isError && (
          <form
            className="space-y-4 rounded-panel border border-line bg-surface p-5"
            noValidate
            onSubmit={handleSubmit(submit)}
          >
            {registerAccount && (
              <Input
                label="Name"
                autoComplete="name"
                {...register('name')}
                error={errors.name?.message}
              />
            )}
            <Input
              label="Email"
              type="email"
              autoComplete="email"
              {...register('email')}
              error={errors.email?.message}
            />
            <Input
              label="Password"
              type="password"
              autoComplete={
                registerAccount ? 'new-password' : 'current-password'
              }
              {...register('password')}
              hint={
                registerAccount && !errors.password
                  ? PASSWORD_MESSAGES.minimum
                  : undefined
              }
              error={errors.password?.message}
            />
            {failure != null && <ErrorState error={failure} />}
            <Button type="submit" className="w-full" isLoading={isSubmitting}>
              {merging
                ? 'Preparing your cart…'
                : isSubmitting
                  ? 'Please wait…'
                  : title}
            </Button>
          </form>
        )}
        <Link
          className="inline-flex min-h-11 items-center underline text-brand"
          to={
            (registerAccount ? routes.login : routes.register) +
            '?next=' +
            encodeURIComponent(next)
          }
        >
          {registerAccount
            ? 'Already registered? Log in'
            : 'New to the library? Create an account'}
        </Link>
      </section>
    </Container>
  );
}
