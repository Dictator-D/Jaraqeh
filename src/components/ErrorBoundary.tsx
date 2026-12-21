import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  actionLabel?: string;
  onRetry?: () => void;
  onErrorDetected?: (message: string) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Granular Error Boundary (ARCH-FAULT-BOUNDARIES)
 * Isolates Canvas game failures, editor previews, and modal sheets
 * with a sleek smoked-obsidian recovery UI and 1-tap auto-fix recovery.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'خطای غیرمنتظره در اجرای این بخش',
    };
  }

  public componentDidCatch(error: Error, _info: ErrorInfo): void {
    this.props.onErrorDetected?.(error?.message || 'خطای زمان اجرا');
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, message: '' });
    this.props.onRetry?.();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center p-5">
          <div className="glass-static flex w-full max-w-[290px] flex-col items-center rounded-[24px] p-5 text-center">
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full border border-[#FF375F]/35 bg-[#FF375F]/15 text-[16px] font-black text-[#FF375F]">
              !
            </div>
            <div className="text-[14.5px] font-extrabold text-[#F5F5F7]">
              {this.props.fallbackTitle ?? 'خطایی شناسایی شد'}
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#A1A1AA]">
              {this.state.message || 'مشکلی پیش اومد؛ با یک لمس قابل رفع و بازسازیه.'}
            </p>
            <button
              type="button"
              onClick={this.handleRetry}
              className="liquid-glass-bright mt-4 h-[40px] w-full rounded-full text-[13px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform"
            >
              {this.props.actionLabel ?? 'رفع خطا'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
