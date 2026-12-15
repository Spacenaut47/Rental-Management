import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import Button from "./Button";

type Props = { children: ReactNode };
type State = { failed: boolean };

/**
 * Last line of defence for render errors and failed lazy chunks. Without it a
 * single crash leaves a blank white page.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Logged through console so the client log forwarder reports it.
    console.error("Unhandled UI error:", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <main className="mx-auto max-w-xl p-8 text-center">
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="mt-2 text-sm text-muted">
          The page hit an unexpected error. Reloading usually fixes it.
        </p>
        <div className="mt-4 flex justify-center gap-3">
          <Button type="button" onClick={() => window.location.reload()}>
            Reload page
          </Button>
          <Button type="button" variant="secondary" onClick={() => window.location.assign("/")}>
            Go to home
          </Button>
        </div>
      </main>
    );
  }
}
