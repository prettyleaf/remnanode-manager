import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const alertVariants = cva(
  "relative w-full rounded-lg border p-4 text-sm has-[>svg]:grid has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-3 [&>svg]:row-span-2 [&>svg]:mt-0.5 [&>svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-card text-foreground [&>svg]:text-foreground",
        destructive:
          "border-destructive/50 bg-destructive/5 text-destructive dark:bg-destructive/6 dark:text-red-400 [&>svg]:text-current *:data-[slot=alert-description]:text-destructive/80 dark:*:data-[slot=alert-description]:text-red-400/80",
        warning:
          "border-yellow-500/50 bg-yellow-500/6 text-yellow-800 dark:text-yellow-400 [&>svg]:text-current *:data-[slot=alert-description]:text-yellow-800/80 dark:*:data-[slot=alert-description]:text-yellow-400/80",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

function Alert({ className, variant, ...props }: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" role="alert" className={cn(alertVariants({ variant }), className)} {...props} />
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="alert-title" className={cn("leading-tight font-medium tracking-tight", className)} {...props} />
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn("text-sm text-pretty text-muted-foreground [&_p]:leading-relaxed", className)}
      {...props}
    />
  )
}

export { Alert, AlertTitle, AlertDescription }
