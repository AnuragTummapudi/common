import HeroSection from "@/components/landing/HeroSection";
import PlatformShowcase from "@/components/landing/PlatformShowcase";
import FeatureBento from "@/components/landing/FeatureBento";
import ProtocolServices from "@/components/landing/ProtocolServices";
import NumbersSection from "@/components/landing/NumbersSection";
import ProtocolVoices from "@/components/landing/ProtocolVoices";
import GetStartedSection from "@/components/landing/GetStartedSection";
import DarkFooter from "@/components/landing/DarkFooter";
import "../landing.css";

export default function Landing() {
  return (
    <div className="cl-page">
      <HeroSection />
      <PlatformShowcase />
      <FeatureBento />
      <ProtocolServices />
      <NumbersSection />
      <ProtocolVoices />
      <GetStartedSection />
      <DarkFooter />
    </div>
  );
}
