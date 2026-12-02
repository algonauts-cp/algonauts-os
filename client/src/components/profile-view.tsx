import { useState, type FormEvent } from "react"
import { AlertCircle, CheckCircle2, Code2, ExternalLink, Lock } from "lucide-react"
import { AiAutofillBar } from "@/components/ui/ai-autofill-bar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/ui/page-header"
import {
  ApiError,
  type AuthUser,
  type MemberRecord,
  updateSelfProfile,
} from "@/lib/api"
import { formatRoleLabel } from "@/lib/roles"

export function ProfileView({
  user,
  onProfileUpdated,
}: {
  user: AuthUser
  onProfileUpdated: (member: MemberRecord) => void
}) {
  const [cfHandle, setCfHandle] = useState(user.cfHandle ?? "")
  const [leetcodeHandle, setLeetcodeHandle] = useState(user.leetcodeHandle ?? "")
  const [codechefHandle, setCodechefHandle] = useState(user.codechefHandle ?? "")
  const [githubHandle, setGithubHandle] = useState(user.githubHandle ?? "")
  const [linkedinUrl, setLinkedinUrl] = useState(user.linkedinUrl ?? "")

  const [isSaving, setIsSaving] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setIsSaving(true)
    setSavedNotice(false)
    setError(null)

    try {
      const updated = await updateSelfProfile({
        cfHandle: cfHandle.trim() || null,
        leetcodeHandle: leetcodeHandle.trim() || null,
        codechefHandle: codechefHandle.trim() || null,
        githubHandle: githubHandle.trim() || null,
        linkedinUrl: linkedinUrl.trim() || null,
      })
      onProfileUpdated(updated)
      setSavedNotice(true)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not update profile.",
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Self-Service · Identity"
        title="My Profile"
        description="Manage your Codeforces, LeetCode, CodeChef, GitHub, and LinkedIn developer handles."
        badge={
          <Badge
            variant={user.isAdmin ? "emerald" : "outline"}
            className="font-mono text-[11px]"
          >
            {formatRoleLabel(user.baseRole)}
          </Badge>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader className="border-b border-border/70 pb-4">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <Lock className="size-4 text-muted-foreground" />
              Club Record
            </CardTitle>
            <CardDescription className="text-xs">
              Managed by Club Administrators.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border/70 px-0">
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="text-muted-foreground">Name</span>
              <span className="font-medium">{user.name}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="text-muted-foreground">Email</span>
              <span className="font-mono text-xs">{user.email}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="text-muted-foreground">Base Role</span>
              <Badge variant="outline" className="font-mono">
                {formatRoleLabel(user.baseRole)}
              </Badge>
            </div>
            <div className="flex items-start justify-between gap-2 px-4 py-3 text-sm">
              <span className="text-muted-foreground">Custom Roles</span>
              <div className="flex flex-wrap justify-end gap-1">
                {user.roles.length === 0 ? (
                  <span className="font-mono text-xs text-muted-foreground">
                    None
                  </span>
                ) : (
                  user.roles.map((role) => (
                    <Badge
                      key={role.id}
                      variant="secondary"
                      className="font-mono text-[11px]"
                    >
                      {role.name}
                    </Badge>
                  ))
                )}
              </div>
            </div>
            <div className="flex items-start justify-between gap-2 px-4 py-3 text-sm">
              <span className="text-muted-foreground">Departments</span>
              <div className="flex flex-wrap justify-end gap-1">
                {user.departments.length === 0 ? (
                  <span className="font-mono text-xs text-muted-foreground">
                    None
                  </span>
                ) : (
                  user.departments.map((dept) => (
                    <Badge
                      key={dept.id}
                      variant="outline"
                      className="font-mono text-[11px]"
                    >
                      {dept.name} ·{" "}
                      {dept.role === "IN_CHARGE" ? "In-charge" : "Junior"}
                    </Badge>
                  ))
                )}
              </div>
            </div>
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="text-muted-foreground">Grad Year</span>
              <span className="font-mono text-xs">
                {user.graduationYear ?? "—"}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="text-muted-foreground">Batch</span>
              <span className="font-mono text-xs">{user.batch ?? "—"}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="border-b border-border/70 pb-4">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <Code2 className="size-4 text-muted-foreground" />
              Competitive Programming & Social Handles
            </CardTitle>
            <CardDescription className="text-xs">
              Keep your handles updated for contest leaderboards and club
              directory links.
            </CardDescription>
          </CardHeader>

          <form onSubmit={(e) => void handleSubmit(e)}>
            <CardContent className="space-y-4 py-5">
              <AiAutofillBar
                formKey="member_profile"
                getCurrentValues={() => ({
                  cfHandle,
                  leetcodeHandle,
                  codechefHandle,
                  githubHandle,
                  linkedinUrl,
                })}
                onApply={(fields) => {
                  if (typeof fields.cfHandle === "string") setCfHandle(fields.cfHandle)
                  if (typeof fields.leetcodeHandle === "string")
                    setLeetcodeHandle(fields.leetcodeHandle)
                  if (typeof fields.codechefHandle === "string")
                    setCodechefHandle(fields.codechefHandle)
                  if (typeof fields.githubHandle === "string")
                    setGithubHandle(fields.githubHandle)
                  if (typeof fields.linkedinUrl === "string")
                    setLinkedinUrl(fields.linkedinUrl)
                  setSavedNotice(false)
                }}
                placeholder="Paste your profile links or bio (e.g. cf.com/profile/handle, github.com/user, linkedin.com/in/...)"
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="self-cf">Codeforces Handle</Label>
                    {cfHandle.trim() && (
                      <a
                        href={`https://codeforces.com/profile/${encodeURIComponent(cfHandle.trim())}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        <span>Verify</span>
                        <ExternalLink className="size-3" />
                      </a>
                    )}
                  </div>
                  <Input
                    id="self-cf"
                    value={cfHandle}
                    onChange={(e) => {
                      setCfHandle(e.target.value)
                      setSavedNotice(false)
                    }}
                    placeholder="handle"
                    className="font-mono text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="self-lc">LeetCode Handle</Label>
                  <Input
                    id="self-lc"
                    value={leetcodeHandle}
                    onChange={(e) => {
                      setLeetcodeHandle(e.target.value)
                      setSavedNotice(false)
                    }}
                    placeholder="handle"
                    className="font-mono text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="self-cc">CodeChef Handle</Label>
                  <Input
                    id="self-cc"
                    value={codechefHandle}
                    onChange={(e) => {
                      setCodechefHandle(e.target.value)
                      setSavedNotice(false)
                    }}
                    placeholder="handle"
                    className="font-mono text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="self-gh">GitHub Username</Label>
                  <Input
                    id="self-gh"
                    value={githubHandle}
                    onChange={(e) => {
                      setGithubHandle(e.target.value)
                      setSavedNotice(false)
                    }}
                    placeholder="username"
                    className="font-mono text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="self-li">LinkedIn URL</Label>
                <Input
                  id="self-li"
                  type="url"
                  value={linkedinUrl}
                  onChange={(e) => {
                    setLinkedinUrl(e.target.value)
                    setSavedNotice(false)
                  }}
                  placeholder="https://www.linkedin.com/in/your-profile"
                  className="font-mono text-xs"
                />
              </div>

              {savedNotice && (
                <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 p-2.5 text-xs">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <span>Handles updated.</span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
            </CardContent>

            <CardFooter className="justify-end border-t border-border/70 py-3">
              <Button type="submit" disabled={isSaving}>
                {isSaving ? "Saving..." : "Save Handles"}
              </Button>
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  )
}
