import { useEffect, useRef, useState } from "react"
import { useTheme } from "@/hooks/use-theme"

interface GoogleCredentialResponse {
  credential?: string
}

interface GoogleIdConfiguration {
  client_id: string
  callback: (response: GoogleCredentialResponse) => void
  auto_select?: boolean
  cancel_on_tap_outside?: boolean
}

interface GoogleButtonOptions {
  type?: "standard" | "icon"
  theme?: "outline" | "filled_blue" | "filled_black"
  size?: "large" | "medium" | "small"
  text?: "signin_with" | "signup_with" | "continue_with" | "signin"
  shape?: "rectangular" | "pill" | "circle" | "square"
  width?: number
}

interface GoogleAccountsApi {
  id: {
    initialize: (config: GoogleIdConfiguration) => void
    renderButton: (parent: HTMLElement, options: GoogleButtonOptions) => void
  }
}

declare global {
  interface Window {
    google?: {
      accounts?: GoogleAccountsApi
    }
  }
}

const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client"

let gisLoaderPromise: Promise<void> | null = null

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser environment required"))
  }

  if (window.google?.accounts?.id) {
    return Promise.resolve()
  }

  if (gisLoaderPromise) {
    return gisLoaderPromise
  }

  gisLoaderPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_SRC}"]`,
    )
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true })
      existing.addEventListener(
        "error",
        () => reject(new Error("Failed to load Google Sign-In script")),
        { once: true },
      )
      return
    }

    const script = document.createElement("script")
    script.src = GIS_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => {
      gisLoaderPromise = null
      reject(new Error("Failed to load Google Sign-In script"))
    }
    document.head.appendChild(script)
  })

  return gisLoaderPromise
}

export function GoogleSignInButton({
  clientId,
  disabled = false,
  onCredential,
  onLoadError,
}: {
  clientId: string
  disabled?: boolean
  onCredential: (idToken: string) => void
  onLoadError: (message: string) => void
}) {
  const { theme } = useTheme()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const onCredentialRef = useRef(onCredential)
  const onLoadErrorRef = useRef(onLoadError)
  const [scriptReady, setScriptReady] = useState(() =>
    Boolean(typeof window !== "undefined" && window.google?.accounts?.id),
  )

  useEffect(() => {
    onCredentialRef.current = onCredential
    onLoadErrorRef.current = onLoadError
  }, [onCredential, onLoadError])

  useEffect(() => {
    let active = true

    loadGoogleIdentityScript()
      .then(() => {
        if (!active || !containerRef.current || !window.google?.accounts?.id) {
          return
        }

        setScriptReady(true)
        containerRef.current.innerHTML = ""
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response.credential) {
              onCredentialRef.current(response.credential)
            } else {
              onLoadErrorRef.current("Google did not return an identity token.")
            }
          },
          auto_select: false,
          cancel_on_tap_outside: true,
        })

        window.google.accounts.id.renderButton(containerRef.current, {
          type: "standard",
          theme: theme === "dark" ? "filled_black" : "outline",
          size: "large",
          text: "signin_with",
          shape: "rectangular",
          width: 320,
        })
      })
      .catch((error) => {
        if (active) {
          onLoadErrorRef.current(
            error instanceof Error
              ? error.message
              : "Could not initialize Google Sign-In.",
          )
        }
      })

    return () => {
      active = false
    }
  }, [clientId, theme])

  return (
    <div className="relative flex min-h-11 items-center justify-center">
      {!scriptReady && (
        <div className="h-10 w-80 animate-pulse rounded-md border border-border bg-muted" />
      )}
      <div
        ref={containerRef}
        className={
          disabled ? "pointer-events-none opacity-60" : "flex justify-center"
        }
      />
    </div>
  )
}
