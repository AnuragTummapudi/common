import Hero from "@/components/landing/Hero";
import HowItWorksRail from "@/components/landing/HowItWorksRail";
import ProductBento from "@/components/landing/ProductBento";
import LandingFooter from "@/components/landing/LandingFooter";
import { Reveal } from "@/components/landing/Reveal";
import "../landing.css";

export default function Landing() {
  return (
    <div className="l-page">
      <Reveal>
        <Hero />
      </Reveal>

      <Reveal>
        <HowItWorksRail />
      </Reveal>

      <Reveal>
        <ProductBento />
      </Reveal>

      <section className="l-strip" aria-label="Common in one line">
        <div className="l-wrap l-strip-inner">
          <svg width="64" height="10" viewBox="0 0 64 10" aria-hidden="true">
            <circle cx="5" cy="5" r="3.5" fill="none" stroke="#9aa0f7" strokeWidth="1" />
            <circle cx="32" cy="5" r="3.5" fill="none" stroke="#9aa0f7" strokeWidth="1" />
            <circle cx="59" cy="5" r="3.5" fill="none" stroke="#9aa0f7" strokeWidth="1" />
          </svg>
          <p>Three agents. One pot. Every payment over x402.</p>
        </div>
      </section>

      <Reveal>
        <LandingFooter />
      </Reveal>
    </div>
  );
}
