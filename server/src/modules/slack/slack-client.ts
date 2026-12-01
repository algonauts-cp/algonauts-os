const SLACK_API_BASE = "https://slack.com/api"
const REQUEST_TIMEOUT_MS = 8000

interface SlackApiResponse {
  ok: boolean
  error?: string
}

interface SlackAuthTestResponse extends SlackApiResponse {
  team_id?: string
  team?: string
  user_id?: string
}

interface SlackConversationsListResponse extends SlackApiResponse {
  channels?: {
    id: string
    name: string
    is_private?: boolean
    is_member?: boolean
  }[]
}

interface SlackLookupUserResponse extends SlackApiResponse {
  user?: {
    id: string
    name?: string
    profile?: {
      display_name?: string
      real_name?: string
    }
  }
}

interface SlackConversationsOpenResponse extends SlackApiResponse {
  channel?: {
    id: string
  }
}

export interface RemoteSlackChannel {
  id: string
  name: string
  isPrivate: boolean
  isMember: boolean
}

async function slackGet<T extends SlackApiResponse>(
  botToken: string,
  endpoint: string,
  params: Record<string, string> = {},
): Promise<T> {
  const url = new URL(`${SLACK_API_BASE}/${endpoint}`)
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value)
  }

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${botToken}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })

  if (!response.ok) {
    throw new Error(`Slack HTTP ${response.status} on ${endpoint}`)
  }

  return (await response.json()) as T
}

async function slackPost<T extends SlackApiResponse>(
  botToken: string,
  endpoint: string,
  body: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(`${SLACK_API_BASE}/${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${botToken}`,
      "Content-Type": "application/json; charset=utf-8",
      Accept: "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })

  if (!response.ok) {
    throw new Error(`Slack HTTP ${response.status} on ${endpoint}`)
  }

  return (await response.json()) as T
}

export async function testBotToken(botToken: string): Promise<{
  teamId: string
  teamName: string
  botUserId: string
}> {
  const res = await slackPost<SlackAuthTestResponse>(botToken, "auth.test", {})
  if (!res.ok || !res.team_id) {
    throw new Error(res.error ? `Slack error: ${res.error}` : "Invalid Slack bot token.")
  }

  return {
    teamId: res.team_id,
    teamName: res.team ?? "Slack Workspace",
    botUserId: res.user_id ?? "",
  }
}

export async function fetchWorkspaceChannels(
  botToken: string,
): Promise<RemoteSlackChannel[]> {
  const res = await slackGet<SlackConversationsListResponse>(
    botToken,
    "conversations.list",
    {
      types: "public_channel,private_channel",
      exclude_archived: "true",
      limit: "200",
    },
  )

  if (!res.ok) {
    throw new Error(
      res.error
        ? `Slack conversations.list failed: ${res.error}`
        : "Failed to fetch Slack channels.",
    )
  }

  return (res.channels ?? [])
    .map((ch) => ({
      id: ch.id,
      name: ch.name,
      isPrivate: Boolean(ch.is_private),
      isMember: Boolean(ch.is_member),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function lookupSlackUserByEmail(
  botToken: string,
  email: string,
): Promise<{ slackUserId: string; slackHandle: string | null } | null> {
  const res = await slackGet<SlackLookupUserResponse>(
    botToken,
    "users.lookupByEmail",
    { email },
  )

  if (!res.ok) {
    if (res.error === "users_not_found") {
      return null
    }
    throw new Error(
      res.error
        ? `Slack users.lookupByEmail failed: ${res.error}`
        : "Slack user lookup failed.",
    )
  }

  if (!res.user?.id) {
    return null
  }

  const handle =
    res.user.profile?.display_name?.trim() ||
    res.user.name?.trim() ||
    res.user.profile?.real_name?.trim() ||
    null

  return {
    slackUserId: res.user.id,
    slackHandle: handle,
  }
}

export async function postChannelMessage(params: {
  botToken?: string | null
  slackChannelId?: string | null
  webhookUrl?: string | null
  text: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    if (params.botToken && params.slackChannelId) {
      const res = await slackPost<SlackApiResponse>(
        params.botToken,
        "chat.postMessage",
        {
          channel: params.slackChannelId,
          text: params.text,
          mrkdwn: true,
        },
      )
      if (!res.ok) {
        return {
          ok: false,
          error: res.error ?? "chat.postMessage failed",
        }
      }
      return { ok: true }
    }

    if (params.webhookUrl) {
      const response = await fetch(params.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: params.text }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
      if (!response.ok) {
        const body = await response.text().catch(() => "")
        return {
          ok: false,
          error: `Webhook HTTP ${response.status}${body ? `: ${body}` : ""}`,
        }
      }
      return { ok: true }
    }

    return {
      ok: false,
      error: "Channel has neither a Bot Token + Channel ID nor a Webhook URL.",
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Slack request failed",
    }
  }
}

export async function sendDirectMessage(params: {
  botToken: string
  slackUserId: string
  text: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const openRes = await slackPost<SlackConversationsOpenResponse>(
      params.botToken,
      "conversations.open",
      { users: params.slackUserId },
    )
    if (!openRes.ok || !openRes.channel?.id) {
      return {
        ok: false,
        error: openRes.error ?? "Failed to open Slack DM channel",
      }
    }

    const postRes = await slackPost<SlackApiResponse>(
      params.botToken,
      "chat.postMessage",
      {
        channel: openRes.channel.id,
        text: params.text,
        mrkdwn: true,
      },
    )
    if (!postRes.ok) {
      return {
        ok: false,
        error: postRes.error ?? "chat.postMessage DM failed",
      }
    }

    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Slack DM failed",
    }
  }
}
