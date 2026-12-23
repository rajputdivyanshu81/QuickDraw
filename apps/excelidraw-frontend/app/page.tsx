import "./landing.css";
import Footer from "@/components/landing/Footer";
import Landing from "@/components/landing/Landing";

export default function LandingPage() {
  return (
    <div className="qd" data-grade="theme">
      <Landing />
      <Footer />
    </div>
  );
}
