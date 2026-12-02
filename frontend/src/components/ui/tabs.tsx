import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"
import { useId } from "react"
import { useLocation, useSearchParams } from "react-router-dom"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: TabsPrimitive.Root.Props) {
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const pageKey = location.pathname.replace(/[^a-zA-Z0-9_-]/g, "_")
  const tabParam = `tab_${pageKey}_${reactId}`
  // Keep the explicitly excluded operational pages unchanged.
  const excludedPaths = ["/workforce", "/intake", "/loads", "/commercial"]
  const shouldPersist = !excludedPaths.some(
    (path) => location.pathname === path || location.pathname.startsWith(`${path}/`)
  )
  const savedValue = shouldPersist ? searchParams.get(tabParam) : null
  const selectedValue = props.value !== undefined ? props.value : (savedValue ?? props.defaultValue)

  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn(
        "group/tabs flex gap-2 data-horizontal:flex-col",
        className
      )}
      {...props}
      value={selectedValue}
      onValueChange={(nextValue, eventDetails) => {
        props.onValueChange?.(nextValue, eventDetails)
        if (shouldPersist && props.value === undefined) {
          setSearchParams((current) => {
            const next = new URLSearchParams(current)
            next.set(tabParam, String(nextValue))
            return next
          }, { replace: true })
        }
      }}
    />
  )
}

const tabsListVariants = cva(
  "group/tabs-list flex w-full flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-white p-2 text-muted-foreground shadow-sm group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col data-[variant=line]:rounded-xl",
  {
    variants: {
      variant: {
        default: "bg-white",
        line: "bg-white",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function TabsList({
  className,
  variant = "default",
  ...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  )
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "relative inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-medium whitespace-nowrap text-stone-600 shadow-sm transition-all hover:bg-stone-50 hover:text-stone-900 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-active:border-blue-600 data-active:bg-blue-600 data-active:text-white data-active:shadow-sm [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("flex-1 text-sm outline-none", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }
