import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";

/**
 * One quiet entrance fade per section. Honors prefers-reduced-motion
 * directly so the landing behaves even if it is mounted outside the
 * app's MotionConfig.
 */
export function Reveal({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();

  if (reduce) {
    return <>{children}</>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
    >
      {children}
    </motion.div>
  );
}
