import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@heroui/react';
import { Typography } from '@spookydecs/ui';

interface Props {
  /** Changing this value (e.g. location.pathname) clears a caught error. */
  resetKey?: string;
  children: ReactNode;
}

interface State {
  error: Error | null;
  resetKey?: string;
}

/** Route-level boundary (#764): a page render exception shows a fallback instead of unmounting the app. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey !== state.resetKey) return { error: null, resetKey: props.resetKey };
    return null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ideas] page render failed', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" className="flex flex-col items-center justify-center gap-3 py-20 text-center">
        <Typography type="h5" className="text-foreground">This page could not be displayed</Typography>
        <Typography type="body-sm" className="text-default-500">{error.message}</Typography>
        <div className="mt-2 flex gap-2">
          <Button as="a" href="/" color="primary" variant="flat">Back to Ideas</Button>
          <Button variant="light" onPress={() => window.location.reload()}>Reload</Button>
        </div>
      </div>
    );
  }
}
