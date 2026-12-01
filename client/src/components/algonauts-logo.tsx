import { cn } from "cn"

type AlgonautsLogoSize = "xs" | "sm" | "md" | "lg"
type AlgonautsLogoVariant = "tile" | "mark"

const TILE_SIZE_CLASSES: Record<AlgonautsLogoSize, string> = {
  xs: "size-6 rounded-[6px] p-1",
  sm: "size-7 rounded-md p-1.5",
  md: "size-9 rounded-lg p-2",
  lg: "size-12 rounded-xl p-2.5",
}

const MARK_SIZE_CLASSES: Record<AlgonautsLogoSize, string> = {
  xs: "size-4",
  sm: "size-5",
  md: "size-7",
  lg: "size-10",
}

export function AlgonautsLogo({
  size = "sm",
  variant = "tile",
  className,
}: {
  size?: AlgonautsLogoSize
  variant?: AlgonautsLogoVariant
  className?: string
}) {
  if (variant === "mark") {
    return (
      <img
        src="/algonauts-logo.png"
        alt="Algonauts logo"
        draggable={false}
        className={cn(
          "shrink-0 select-none object-contain invert dark:invert-0",
          MARK_SIZE_CLASSES[size],
          className,
        )}
      />
    )
  }

  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center border border-black/15 bg-[#09090b] shadow-xs dark:border-white/[0.14]",
        TILE_SIZE_CLASSES[size],
        className,
      )}
    >
      <img
        src="/algonauts-logo.png"
        alt="Algonauts"
        draggable={false}
        className="h-full w-full select-none object-contain"
      />
    </div>
  )
}
