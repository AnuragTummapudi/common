import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.08em] transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default: "border-transparent bg-[#131313] text-white",
        secondary: "border-black/[0.08] bg-[#f4f4f3] text-[#131313]/80",
        destructive: "border-[#b83b3b]/25 bg-[#f7e9e9] text-[#b83b3b]",
        outline: "border-black/15 bg-white text-[#131313]/75",
        success: "border-[#1f7a4c]/25 bg-[#e6f2eb] text-[#1f7a4c]",
        warning: "border-[#b5771b]/25 bg-[#f5efe2] text-[#8c5a12]",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
