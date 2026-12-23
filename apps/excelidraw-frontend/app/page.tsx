import "./landing.css";
import Navbar from "@/components/landing/Navbar";
import HeroBoard from "@/components/landing/HeroBoard";
import WhiteboardSection from "@/components/landing/WhiteboardSection";
import InterviewTimeline from "@/components/landing/InterviewTimeline";
import PracticeTracks from "@/components/landing/PracticeTracks";
import Footer from "@/components/landing/Footer";

export default function LandingPage() {
  return (
    <div className="qd">
      <Navbar />
      <main>
        <HeroBoard />
        <WhiteboardSection />
        <InterviewTimeline />
        <PracticeTracks />
      </main>
      <Footer />
    </div>
  );
}
