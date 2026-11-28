import Link from "next/link";
import {
  Activity,
  AudioLines,
  Clock3,
  FileText,
  Fingerprint,
  Languages,
  Mic,
  Play,
  ShieldCheck,
} from "lucide-react";
import VoiceIllustration from "@/components/VoiceIllustration";
import Brand from "@/components/Brand";

export default function Landing() {
  return (
    <main className="landing">
      <header className="site-header">
        <div className="site-width topbar">
          <Brand />
          <nav aria-label="Main navigation">
            <a href="#how">How it works</a>
            <a href="#privacy">Privacy</a>
            <Link className="button ink compact" href="/app">
              Launch app
            </Link>
          </nav>
        </div>
      </header>
      <div className="site-width">
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="mini-wave">
                <AudioLines size={17} />
              </span>{" "}
              Voice-first health companion
            </div>
            <h1>
              Your voice.
              <br />
              Your health<span className="plum-dot">.</span>
            </h1>
            <p>
              A 30-second voice check-in to track how you feel between doctor
              visits. Speak naturally, in your own language.
            </p>
            <div className="hero-actions">
              <Link className="button ink" href="/app">
                <Mic size={20} />
                Launch app
              </Link>
              <Link className="button outline" href="/app?demo=1">
                <Play size={17} />
                Try 14-day demo
              </Link>
            </div>
          </div>
          <div className="instrument">
            <div className="instrument-head">
              <span>
                <i /> Voice capture
              </span>
              <AudioLines size={20} />
            </div>
            <VoiceIllustration />
            <div className="instrument-foot">
              <span>Input waveform</span>
              <span>16 kHz / mono</span>
            </div>
          </div>
        </section>
        <div className="fact-strip">
          <span>
            <Clock3 />
            30-second check-in
          </span>
          <span>
            <Languages />7 interface languages
          </span>
          <span>
            <ShieldCheck />
            Zero audio retention
          </span>
        </div>
        <section className="streams" id="how">
          <div className="section-tag">
            <i /> How it works
          </div>
          <h2>One check-in, two signals.</h2>
          <div className="stream-grid">
            <article className="stream-card lilac">
              <div className="stream-top">
                <span className="symbol">
                  <FileText />
                </span>
                <span>Stream A</span>
              </div>
              <h3>What you say</h3>
              <p>
                Wispr Flow captures your words, including mixed languages and
                medicine names. Review your symptoms, dates and medications
                before sharing.
              </p>
            </article>
            <article className="stream-card lime">
              <div className="stream-top">
                <span className="symbol">
                  <Activity />
                </span>
                <span>Stream B</span>
              </div>
              <h3>How you sound</h3>
              <p>
                A steady “ahhh” measures changes in your voice. Three healthy
                check-ins establish a personal baseline for the days ahead.
              </p>
            </article>
          </div>
        </section>
        <section className="privacy-section" id="privacy">
          <Fingerprint size={38} />
          <div>
            <h2>Your voice stays yours.</h2>
            <p>
              Recordings are processed in memory and discarded. You choose when
              to share your summary and can erase your history at any time.
              Dhun’s consent and deletion controls are designed around India’s
              DPDP Act, 2023.
            </p>
            <strong>Early-warning tracker only—not a medical diagnosis.</strong>
          </div>
        </section>
        <footer>
          <Brand />
          <Link href="/app?demo=1">Explore the demo</Link>
        </footer>
      </div>
    </main>
  );
}
