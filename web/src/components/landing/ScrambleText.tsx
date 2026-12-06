import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

interface ScrambleTextProps {
  text: string;
  className?: string;
  as?: "span" | "p" | "div";
}

/**
 * Monospace // eyebrow label that decodes from scrambled glyphs on scroll-enter.
 */
export function ScrambleText({ text, className = "", as: Tag = "span" }: ScrambleTextProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [display, setDisplay] = useState(text);
  const triggeredRef = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(text);
      return;
    }

    const st = ScrollTrigger.create({
      trigger: el,
      start: "top 92%",
      once: true,
      onEnter: () => {
        if (triggeredRef.current) return;
        triggeredRef.current = true;
        const duration = 620;
        const start = performance.now();

        const step = (now: number) => {
          const progress = Math.min(1, (now - start) / duration);
          const resolvedCount = Math.floor(progress * text.length);
          let next = "";
          for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (i < resolvedCount || ch === " " || ch === "/" || ch === ".") {
              next += ch;
            } else {
              next += GLYPHS[Math.floor((now / 28 + i * 5) % GLYPHS.length)];
            }
          }
          setDisplay(next);
          if (progress < 1) {
            requestAnimationFrame(step);
          } else {
            setDisplay(text);
          }
        };
        requestAnimationFrame(step);
      },
    });

    return () => st.kill();
  }, [text]);

  return (
    <Tag ref={ref as never} className={className}>
      {display}
    </Tag>
  );
}

interface BlurRevealTextProps {
  lines: string[];
  className?: string;
  as?: "h1" | "h2" | "h3" | "p";
}

/**
 * Word-by-word blur-to-sharp upward reveal for editorial serif headings.
 */
export function BlurRevealText({ lines, className = "", as: Tag = "h2" }: BlurRevealTextProps) {
  const containerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const words = el.querySelectorAll<HTMLElement>(".cl-blur-word");
    if (!words.length) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.set(words, { opacity: 1, y: 0, filter: "blur(0px)" });
      return;
    }

    const ctx = gsap.context(() => {
      gsap.fromTo(
        words,
        { opacity: 0, y: 14, filter: "blur(12px)" },
        {
          opacity: 1,
          y: 0,
          filter: "blur(0px)",
          duration: 0.78,
          stagger: 0.045,
          ease: "power3.out",
          scrollTrigger: {
            trigger: el,
            start: "top 88%",
            once: true,
          },
        },
      );
    }, el);

    return () => ctx.revert();
  }, [lines]);

  return (
    <Tag ref={containerRef as never} className={className}>
      {lines.map((line, li) => (
        <span key={li} className="cl-blur-line">
          {line.split(" ").map((word, wi, arr) => (
            <span key={wi} className="cl-blur-word">
              {word}
              {wi < arr.length - 1 ? "\u00A0" : ""}
            </span>
          ))}
        </span>
      ))}
    </Tag>
  );
}

interface OdometerNumberProps {
  value: string;
  className?: string;
}

/**
 * Vertical slot-machine rolling digit reveal matching the "5M+" / "600K+" reference stats.
 */
export function OdometerNumber({ value, className = "" }: OdometerNumberProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const tracks = el.querySelectorAll<HTMLElement>(".cl-odo-track");
    if (!tracks.length) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      tracks.forEach((t) => {
        const idx = Number(t.dataset.target || "0");
        t.style.transform = `translateY(-${idx * 10}%)`;
      });
      return;
    }

    const ctx = gsap.context(() => {
      tracks.forEach((track, i) => {
        const idx = Number(track.dataset.target || "0");
        gsap.fromTo(
          track,
          { yPercent: 0 },
          {
            yPercent: -(idx * 10),
            duration: 1.2 + i * 0.16,
            ease: "power3.out",
            scrollTrigger: {
              trigger: el,
              start: "top 86%",
              once: true,
            },
          },
        );
      });
    }, el);

    return () => ctx.revert();
  }, [value]);

  return (
    <div ref={ref} className={`cl-odo ${className}`} aria-label={value}>
      {value.split("").map((ch, idx) => {
        const isDigit = ch >= "0" && ch <= "9";
        if (!isDigit) {
          return (
            <span key={idx} className="cl-odo-static">
              {ch}
            </span>
          );
        }
        return (
          <span key={idx} className="cl-odo-window" aria-hidden="true">
            <span className="cl-odo-track" data-target={ch}>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                <span key={d} className="cl-odo-digit">
                  {d}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </div>
  );
}
