import { Component } from 'react';
import type { ReactNode } from 'react';
import { Container } from '../components/layout/Container';
import { Button } from '../components/ui/Button';
import { uiText } from '../config/ui.constants';

export class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    const { title, detail, retry } = uiText.renderError;

    return (
      <main>
        <Container className="space-y-5 py-10">
          <div role="alert">
            <h1 className="font-heading text-section text-brand">{title}</h1>
            <p className="mt-2 text-muted">{detail}</p>
          </div>
          <Button onClick={() => window.location.reload()}>{retry}</Button>
        </Container>
      </main>
    );
  }
}
