import { useId } from "react";
import "./voice-illustration.css";

/** An illustrative recording instrument. The waveform is a static sample. */
export function VoiceIllustration({ className = "" }: { className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const grid = id + "-grid";
  const mesh = id + "-mesh";
  const panel = id + "-panel";
  const dot = id + "-dot";

  return (
    <div className={`svara-voice-figure ${className}`}>
      <svg
        viewBox="0 0 560 468"
        role="img"
        aria-label="Illustration of a lime-green studio microphone with a voice waveform display."
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id={grid}
            width="18"
            height="18"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="1" cy="1" r=".8" fill="#786394" opacity=".38" />
          </pattern>
          <pattern
            id={mesh}
            width="5.5"
            height="5.5"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(-4)"
          >
            <path
              d="M1 1h1.15"
              stroke="#383429"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M3.7 3.7h.65"
              stroke="#383429"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </pattern>
          <pattern id={dot} width="5" height="5" patternUnits="userSpaceOnUse">
            <path
              d="M1 1h.8"
              stroke="#382d40"
              strokeWidth="1.25"
              strokeLinecap="round"
            />
          </pattern>
          <pattern
            id={panel}
            width="13"
            height="10"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M13 0H0v10"
              fill="none"
              stroke="#778055"
              strokeWidth=".6"
            />
          </pattern>
        </defs>
        <rect width="560" height="468" fill="#e5dcf1" />
        <rect width="560" height="468" fill={`url(#${grid})`} />
        <g stroke="#967fa7" fill="none" strokeWidth="1" opacity=".7">
          <path d="M18 27h16m-8-8v16m500-8h16m-8-8v16M18 442h16m-8-8v16m500-8h16m-8-8v16" />
        </g>

        {/* A low cast shadow anchors the tilted microphone to its plinth. */}
        <ellipse
          cx="333"
          cy="382"
          rx="115"
          ry="16"
          transform="rotate(-6 333 382)"
          fill="#b9a6cb"
        />
        <g stroke="#352b3c" strokeLinejoin="round" strokeLinecap="round">
          <path
            d="M228 374q0-8 22-13l73-13q12-2 24 2l23 9q7 3 6 8l-1 7q0 5-12 8l-82 16q-10 2-22-2l-24-9q-7-2-7-7z"
            fill="#55475f"
            strokeWidth="3.5"
          />
          <path
            d="M230 372q0-4 17-8l75-14q12-2 23 2l24 9q7 4-2 7l-87 17q-10 2-21-2l-23-8z"
            fill="#b4a3c6"
            strokeWidth="2.5"
          />
          <path
            d="M280 389l83-16"
            fill="none"
            stroke="#8c779e"
            strokeWidth="2"
          />
          <path
            d="M273 367l-6-57 17-5 8 59q-2 6-19 3z"
            fill="#796782"
            strokeWidth="3.3"
          />
          <path d="M278 365l-6-51" stroke="#c2b2cd" strokeWidth="2.5" />
          <path
            d="M265 316l-.4-12 21-5 1.2 13q-9 6-22 4z"
            fill="#766180"
            strokeWidth="3"
          />
          <g transform="rotate(15 288 223)">
            {/* Cast metal body and two-tone perforated grille. */}
            <path
              d="M223 126q1-51 59-55 65-4 77 53l4 72q4 42-27 62l-16 26q-9 10-35 11-24 1-38-11l-10-24q-14-9-16-36z"
              fill="#806b8c"
              strokeWidth="4.2"
            />
            <path
              d="M225 124q1-48 49-54 55-6 69 41l7 92q2 35-27 53l-10 25q-9 11-31 11-21 0-34-11l-10-22q-17-12-17-38z"
              fill="#b6a4c5"
              strokeWidth="3.5"
            />
            <path
              d="M235 238q47 16 99-9m-92 21q43 12 87-9"
              fill="none"
              stroke="#574760"
              strokeWidth="2.4"
            />
            <path
              d="M243 255q35 12 74-2l-6 17q-31 10-61-1z"
              fill="#55475f"
              strokeWidth="2.4"
            />
            <path
              d="M249 259q24 7 49 3"
              fill="none"
              stroke="#d9cce4"
              strokeWidth="2"
            />
            <path
              d="M217 127q1-44 35-58 14-6 35-5 59 0 70 54l5 83q0 14-9 22-17 12-61 16-46 4-64-8-13-8-13-28z"
              fill="#847c4b"
              strokeWidth="4"
            />
            <path
              d="M216 124q2-45 36-56 12-4 26-4 52-1 65 43l8 95q1 12-9 18-19 12-58 14-42 2-59-8-10-7-11-25z"
              fill="#dcf389"
              strokeWidth="3"
            />
            <path
              d="M222 127q2-41 32-52 13-4 26-3 47 0 56 40l7 90q1 10-9 15-19 9-50 11-37 2-53-7-10-6-10-19z"
              fill={`url(#${mesh})`}
              strokeWidth="1.5"
            />
            <path
              d="M230 106q8-22 28-29"
              fill="none"
              stroke="#f2ffbd"
              strokeWidth="3"
            />
            <g fill="none" strokeWidth="7.5">
              <path d="M222 127q42 16 119-5m-119 26q46 16 122-5m-121 26q47 16 123-6m-122 27q47 16 124-6m-122 26q46 15 122-7" />
            </g>
            <g fill="none" stroke="#a8b76c" strokeWidth="1.4">
              <path d="M223 124q43 16 117-5m-117 26q46 16 120-5m-119 26q47 16 121-6m-120 27q47 16 122-6m-120 26q46 15 120-7" />
            </g>
            <path
              d="M345 114l6 88q1 13-7 20"
              fill="none"
              stroke="#4e4d37"
              strokeWidth="2"
            />
            {/* Side pivot and a real U-shaped yoke with exposed fastener. */}
            <path
              d="M223 218l4 42q3 30 33 39l22 7q25 7 50-6l16-9q20-11 20-33v-54l-10 2-1 51q-1 16-15 24l-17 9q-20 10-40 5l-20-6q-23-7-26-28l-5-43z"
              fill="#796781"
              strokeWidth="3.5"
            />
            <path
              d="M231 254q1 32 32 41l21 6q23 7 46-6l16-9"
              fill="none"
              stroke="#ccbad6"
              strokeWidth="2.3"
            />
            <ellipse
              cx="360"
              cy="213"
              rx="12"
              ry="15"
              fill="#8a7793"
              strokeWidth="3"
            />
            <ellipse
              cx="363"
              cy="211"
              rx="10"
              ry="13"
              fill="#c5b6cd"
              strokeWidth="2.5"
            />
            <path d="M360 215l5-9" fill="none" strokeWidth="2.5" />
            <ellipse
              cx="230"
              cy="218"
              rx="7"
              ry="9"
              fill="#b7a5bf"
              strokeWidth="2.6"
            />
            <path d="M228 220l4-5" fill="none" strokeWidth="1.8" />
          </g>
        </g>
        <g fill="none" stroke="#665573" strokeWidth="1.25">
          <path d="M92 94h65l43 36h13" />
          <circle cx="216" cy="130" r="3" fill="#e5dcf1" />
        </g>
        <text x="61" y="84" className="svara-figure-label">
          VOICE INPUT
        </text>

        <g transform="translate(35 354) rotate(-3 84 31)">
          <rect
            x="2"
            y="4"
            width="163"
            height="65"
            rx="7"
            fill="#b49ec4"
            stroke="#352b3c"
            strokeWidth="2"
          />
          <rect
            width="163"
            height="65"
            rx="7"
            fill="#e9e0f0"
            stroke="#352b3c"
            strokeWidth="2"
          />
          <rect x="10" y="10" width="143" height="29" rx="2.5" fill="#323534" />
          <rect
            x="10"
            y="10"
            width="143"
            height="29"
            rx="2.5"
            fill={`url(#${panel})`}
          />
          <path
            d="M13 25h11l3-2 3 6 3-13 3 19 3-18 3 11 3-6 3 4h5l3-4 3 10 3-15 3 19 3-21 3 17 3-10 3 6 3-4h5l3 2 3-8 3 13 3-16 3 21 3-18 3 11 3-9 3 6 3-2h4l3-5 3 8 3-6 3 3h12"
            fill="none"
            stroke="#defa91"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <text x="11" y="55" className="svara-figure-meter">
            16 kHz · MONO
          </text>
          <rect x="125" y="45" width="28" height="12" fill={`url(#${dot})`} />
        </g>
      </svg>
    </div>
  );
}

export default VoiceIllustration;
