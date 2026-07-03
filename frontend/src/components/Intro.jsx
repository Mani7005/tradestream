import React, { useEffect, useState } from "react";

export default function Intro({ onComplete }) {
  const [exit, setExit] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setExit(true), 2600);
    const t2 = setTimeout(() => onComplete(), 3300);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [onComplete]);

  return (
    <div className={`intro-overlay ${exit ? "exit" : ""}`}>

      <div className="intro-grid"></div>

      <div className="glow glow1"></div>
      <div className="glow glow2"></div>

      <svg
        className="market-bg"
        viewBox="0 0 1600 900"
        preserveAspectRatio="none"
      >
        <path
          d="
          M0 620
          L120 590
          L210 605
          L310 480
          L390 520
          L510 370
          L620 420
          L760 310
          L910 350
          L1040 220
          L1160 260
          L1310 180
          L1450 250
          L1600 170
          "
        />
      </svg>

      <div className="particle p1"></div>
      <div className="particle p2"></div>
      <div className="particle p3"></div>
      <div className="particle p4"></div>
      <div className="particle p5"></div>

      <div className="intro-content">

        <div className="logo-box">
          TS
        </div>

        <h1 className="intro-title">
          TradeStreamX
        </h1>

        <p className="intro-subtitle">
          Distributed Stock Exchange Simulator
        </p>

        <div className="intro-line"></div>

      </div>

    </div>
  );
}