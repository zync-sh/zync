import { Component, type ErrorInfo, type ReactNode } from 'react';

import { isFailedLazyImport } from './errorBoundaryRetry';
import { Button } from './ui/Button.js';

interface Props {
    children: ReactNode;
    /** Reset this subtree instead of reloading the whole window. */
    isolate?: boolean;
}

interface State {
    hasError: boolean;
    error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
    public state: State = {
        hasError: false,
        error: null,
    };

    public static getDerivedStateFromError(error: Error): State {
        return { hasError: true, error };
    }

    public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
        console.error('Uncaught error:', error, errorInfo);
    }

    private reset = () => {
        this.setState({ hasError: false, error: null });
    };

    public render() {
        if (this.state.hasError) {
            const showStack = import.meta.env.DEV;
            return (
                <div className="p-4 m-4 bg-app-danger/10 border border-control-danger rounded text-control-danger">
                    <h2 className="text-lg font-bold mb-2">Something went wrong</h2>
                    <p className="text-sm text-control-danger mb-2">
                        {this.state.error?.message || 'An unexpected error occurred.'}
                    </p>
                    {showStack && (
                        <pre className="text-xs overflow-auto p-2 bg-black/50 rounded">
                            {this.state.error?.stack}
                        </pre>
                    )}
                    <Button
                        size="custom"
                        variant="ghost"
                        className="mt-4 px-4 py-2 bg-app-danger/10 hover:bg-app-danger/15 rounded text-control-danger"
                        onClick={() => {
                            if (this.props.isolate && !isFailedLazyImport(this.state.error)) {
                                this.reset();
                                return;
                            }
                            window.location.reload();
                        }}
                    >
                        {this.props.isolate && !isFailedLazyImport(this.state.error)
                            ? 'Try again'
                            : 'Reload App'}
                    </Button>
                </div>
            );
        }

        return this.props.children;
    }
}
