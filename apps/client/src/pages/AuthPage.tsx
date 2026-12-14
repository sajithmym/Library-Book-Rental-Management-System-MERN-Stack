import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { PASSWORD_MESSAGES } from '@library/shared';
import { loginSchema, registrationSchema } from '@library/shared/validation';
import type { UserDto } from '@library/shared';
import type { z } from 'zod';
import { api, ApiError } from '../api/http';
import { Container } from '../components/layout/Container';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { ErrorState, Loading } from '../components/ui/Feedback';
import { routes, safeDestination } from '../config/routes';
import { startSession, useSession } from '../features/auth/session';

type Credentials = z.input<typeof loginSchema> & { name?: string };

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
    resolver: zodResolver(registerAccount ? registrationSchema : loginSchema),
    mode: 'onTouched',
    defaultValues: registerAccount
      ? { name: '', email: '', password: '' }
      : { email: '', password: '' },
  });

  async function submit(credentials: Credentials) {
    setFailure(null);
    let user: UserDto;
    try {
      user = await api<UserDto>(
        registerAccount ? '/auth/register' : '/auth/login',
        {
          method: 'POST',
          body: credentials,
        },
      );
    } catch (error) {
      let focused = false;
      if (error instanceof ApiError) {
        for (const { field, message } of error.details) {
          if (
            field === 'email' ||
            field === 'password' ||
            (registerAccount && field === 'name')
          ) {
            setError(
              field,
              { type: 'server', message },
              { shouldFocus: !focused },
            );
            focused = true;
          }
        }
      }
      if (!focused) setFailure(error);
      return;
    }
    setMerging(true);
    try {
      const mergeWarning = await startSession(client, user);
      await navigate(mergeWarning ? routes.cart : next, {
        replace: true,
        ...(mergeWarning ? { state: { mergeWarning } } : {}),
      });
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
            onChange={() => setFailure(null)}
            onSubmit={handleSubmit(submit)}
          >
            {registerAccount && (
              <Input
                label="Name"
                required
                autoComplete="name"
                {...register('name')}
                error={errors.name?.message}
              />
            )}
            <Input
              label="Email"
              required
              type="email"
              autoComplete="email"
              {...register('email')}
              error={errors.email?.message}
            />
            <Input
              label="Password"
              required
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
