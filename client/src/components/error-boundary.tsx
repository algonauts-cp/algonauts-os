import { Component, type ErrorInfo, type ReactNode } from "react"
import { AlertTriangle, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"

interface ErrorBoundaryProps {
  children: ReactNode
  fallbackTitle?: string
  onReset?: () => void
  compact?: boolean
}

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: "",
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Unexpected rendering error.",
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[Algonauts UI ErrorBoundary]", error, info.componentStack)
  }

  handleReset = () => {
    this.setState({ hasError: false, message: "" })
    this.props.onReset?.()
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div
        role="alert"
        className={
          this.props.compact
            ? "rounded-xl border border-destructive/35 bg-card p-6 text-center space-y-3"
            : "min-h-[60vh] flex items-center justify-center px-6"
        }
      >
        <div className="mx-auto max-w-md rounded-xl border border-destructive/35 bg-card p-6 text-center space-y-3 shadow-sm">
          <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="size-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              {this.props.fallbackTitle ?? "This section encountered an error"}
            </p>
            <p className="font-mono text-xs text-muted-foreground break-words">
              {this.state.message}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs"
              onClick={this.handleReset}
            >
              <RefreshCw className="size-3.5" />
              <span>Retry View</span>
            </Button>
            <Button
              type="button"
              size="sm"
              className="text-xs"
              onClick={() => window.location.reload()}
            >
              Reload App
            </Button>
          </div>
        </div>
      </div>
    )
  }
}
