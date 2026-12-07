import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"

export interface RealtimeMessageEvent {
  channel: string
  type: string
  payload?: Record<string, unknown>
  ts: number
}

export function useRealtimeStream(enabled: boolean) {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") {
      return
    }

    const source = new EventSource("/api/realtime/stream", {
      withCredentials: true,
    })
    const pendingTimers = new Map<string, number>()

    const handleMessage = (event: MessageEvent<string>) => {
      let parsed: RealtimeMessageEvent | null = null
      try {
        parsed = JSON.parse(event.data) as RealtimeMessageEvent
      } catch {
        return
      }
      if (!parsed || !parsed.channel || parsed.channel === "system") {
        return
      }

      const channel = parsed.channel
      const existingTimer = pendingTimers.get(channel)
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer)
      }

      const timerId = window.setTimeout(() => {
        pendingTimers.delete(channel)
        void queryClient.invalidateQueries({ queryKey: [channel] })
        window.dispatchEvent(
          new CustomEvent("algonauts:realtime", { detail: parsed }),
        )
      }, 250)

      pendingTimers.set(channel, timerId)
    }

    source.addEventListener("message", handleMessage)

    return () => {
      source.removeEventListener("message", handleMessage)
      source.close()
      for (const timerId of pendingTimers.values()) {
        window.clearTimeout(timerId)
      }
      pendingTimers.clear()
    }
  }, [enabled, queryClient])
}
