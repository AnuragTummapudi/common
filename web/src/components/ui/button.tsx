import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "border border-black/20 bg-[#484848] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_3px_10px_rgba(0,0,0,0.1)] hover:-translate-y-px hover:bg-[#242426]",
        destructive:
          "border border-[#b83b3b]/30 bg-[#b83b3b] text-white shadow-sm hover:bg-[#9c2f2f]",
        outline:
          "border border-black/25 bg-white text-[#131313] hover:-translate-y-px hover:border-[#131313] hover:bg-[#f6f6f5]",
        secondary:
          "border border-black/10 bg-[#f4f4f3] text-[#131313] hover:bg-[#e8e8e6]",
        ghost:
          "border border-transparent text-[#131313]/75 hover:bg-black/5 hover:text-[#131313]",
        link: "text-[#131313] underline decoration-black/30 underline-offset-4 hover:decoration-black",
      },
      size: {
        default: "h-9 px-5 py-2",
        sm: "h-8 px-3.5 text-[10px]",
        lg: "h-10 px-6",
        icon: "h-8 w-8 px-0",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
