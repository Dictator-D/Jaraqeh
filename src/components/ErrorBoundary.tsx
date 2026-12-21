import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  onRetry?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Granular Error Boundary (ARCH-FAULT-BOUNDARIES)
 * Isolates Canvas game failures, HTML5 sandbox snippets, and modal sheets
 * with a sleek smoked-obsidian recovery UI and 1-tap retry.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Contained gracefully within the boundary without crashing the shell
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false });
    this.props.onRetry?.();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center p-5">
          <div className="glass-static flex w-full max-w-[280px] flex-col items-center rounded-[24px] p-6 text-center">
            <div className="text-[15px] font-extrabold text-[#F5F5F7]">
              {this.props.fallbackTitle ?? 'یه لحظه متوقف شد'}
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-[#8E8E98]">
              مشکلی توی این بخش پیش اومد، ولی بقیه اپ کاملاً سالمه.
            </p>
            <button
              type="button"
              onClick={this.handleRetry}
              className="liquid-glass-bright mt-4 h-[40px] w-full rounded-full text-[13px] font-bold text-[#09090B] cursor-pointer"
            >
              تلاش مجدد
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
