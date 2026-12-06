import { useEffect, useRef, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

interface SliceRevealProps {
  children: ReactNode;
  className?: string;
}

/**
 * Recreates the signature 3-band horizontal shutter reveal seen on the platform showcase,
 * two-up painting bento cards, and testimonial portrait in the reference video.
 */
export default function SliceReveal({ children, className = "" }: SliceRevealProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const bands = el.querySelectorAll<HTMLElement>(".cl-slice-band");
    if (!bands.length) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        bands,
        { scaleY: 1 },
        {
          scaleY: 0,
          duration: 0.72,
          stagger: 0.08,
          ease: "power3.inOut",
          scrollTrigger: {
            trigger: el,
            start: "top 86%",
            once: true,
          },
        },
      );
    }, el);

    return () => ctx.revert();
  }, []);

  return (
    <div ref={rootRef} className={`cl-slice-wrap ${className}`}>
      {children}
      <div className="cl-slice-overlay" aria-hidden="true">
        <span className="cl-slice-band" />
        <span className="cl-slice-band" />
        <span className="cl-slice-band" />
      </div>
    </div>
  );
}
