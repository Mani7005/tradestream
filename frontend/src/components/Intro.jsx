import React, { useEffect, useState } from "react";

const LETTERS = "TRADESTREAM".split("");

export default function Intro({ onComplete }) {
  const [exit, setExit] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setExit(true), 2000);
    const t2 = setTimeout(() => onComplete(), 2600);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [onComplete]);

  return (
    <div className={`intro-overlay${exit ? " exit" : ""}`}>
      <div className="intro-rule" />
      <div className="intro-monogram">TS</div>
      <div className="intro-wordmark">
        {LETTERS.map((l, i) => (
          <span
            key={i}
            className="intro-letter"
            style={{ animationDelay: `${0.6 + i * 0.055}s` }}
          >
            {l}
          </span>
        ))}
      </div>
      <div className="intro-sub">Real-time matching engine</div>
    </div>
  );
}
