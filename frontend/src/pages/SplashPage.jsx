import React, { useEffect, useRef, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import "./SplashPage.css";

/* ─────────────────────────────────────────
   Canvas: Particle Field + Grid + Lines
───────────────────────────────────────── */
function ParticleCanvas({ mousePos }) {
  const canvasRef = useRef(null);
  const stateRef  = useRef({ particles: [], lines: [], raf: null });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let W, H;

    function resize() {
      W = canvas.width  = canvas.offsetWidth;
      H = canvas.height = canvas.offsetHeight;
    }
    resize();
    window.addEventListener("resize", resize);

    /* init particles */
    const N = 70;
    const COLORS = ["#D6B14A", "#16C784", "#EA3943", "#3B82F6", "#D6B14A", "#D6B14A"];
    stateRef.current.particles = Array.from({ length: N }, () => ({
      x:    Math.random() * W,
      y:    Math.random() * H,
      vx:   (Math.random() - 0.5) * 0.35,
      vy:   (Math.random() - 0.5) * 0.35,
      r:    0.8 + Math.random() * 1.8,
      alpha: 0.15 + Math.random() * 0.55,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      pulse: Math.random() * Math.PI * 2,
      pulseSpeed: 0.008 + Math.random() * 0.012,
    }));

    /* init data-flow lines: vertical streaks */
    stateRef.current.lines = Array.from({ length: 12 }, () => ({
      x:    Math.random() * W,
      y:    -Math.random() * H,
      speed: 0.4 + Math.random() * 0.9,
      len:  30 + Math.random() * 80,
      alpha: 0.04 + Math.random() * 0.1,
      color: Math.random() > 0.6 ? "#D6B14A" : Math.random() > 0.5 ? "#16C784" : "#3B82F6",
    }));

    function draw() {
      ctx.clearRect(0, 0, W, H);

      /* grid */
      const GS = 64;
      ctx.beginPath();
      for (let x = 0; x < W; x += GS) {
        ctx.moveTo(x, 0); ctx.lineTo(x, H);
      }
      for (let y = 0; y < H; y += GS) {
        ctx.moveTo(0, y); ctx.lineTo(W, y);
      }
      ctx.strokeStyle = "rgba(214,177,74,0.045)";
      ctx.lineWidth = 0.5;
      ctx.stroke();

      /* data flow lines */
      stateRef.current.lines.forEach(l => {
        l.y += l.speed;
        if (l.y > H + l.len) { l.y = -l.len; l.x = Math.random() * W; }
        const grad = ctx.createLinearGradient(l.x, l.y - l.len, l.x, l.y);
        grad.addColorStop(0, "transparent");
        grad.addColorStop(1, l.color.replace(")", `,${l.alpha})`).replace("rgb", "rgba").replace("#", "rgba(").replace(/^rgba\(([a-f0-9]{2})([a-f0-9]{2})([a-f0-9]{2})/, (_, r, g, b) =>
          `rgba(${parseInt(r,16)},${parseInt(g,16)},${parseInt(b,16)}`));
        /* simpler: just use fixed rgba */
        ctx.beginPath();
        ctx.strokeStyle = l.color + Math.round(l.alpha * 255).toString(16).padStart(2, "0");
        ctx.lineWidth = 1;
        ctx.moveTo(l.x, l.y - l.len);
        ctx.lineTo(l.x, l.y);
        ctx.stroke();
      });

      /* particles */
      const mx = (mousePos.current?.x ?? 0.5) * W;
      const my = (mousePos.current?.y ?? 0.5) * H;

      stateRef.current.particles.forEach(p => {
        p.pulse += p.pulseSpeed;
        const r = p.r * (1 + Math.sin(p.pulse) * 0.3);
        const a = p.alpha * (0.7 + Math.sin(p.pulse) * 0.3);

        /* subtle mouse attraction */
        const dx = mx - p.x, dy = my - p.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 180) {
          p.vx += (dx / dist) * 0.002;
          p.vy += (dy / dist) * 0.002;
        }

        p.x += p.vx; p.y += p.vy;
        p.vx *= 0.99; p.vy *= 0.99;
        if (p.x < 0) p.x = W; if (p.x > W) p.x = 0;
        if (p.y < 0) p.y = H; if (p.y > H) p.y = 0;

        /* draw with glow */
        const hex = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.5, 0, Math.PI * 2);
        ctx.fillStyle = hex + "18";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = hex + Math.round(a * 255).toString(16).padStart(2, "0");
        ctx.fill();
      });

      stateRef.current.raf = requestAnimationFrame(draw);
    }
    draw();

    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(stateRef.current.raf);
    };
  }, []);

  return <canvas ref={canvasRef} className="sp-canvas" />;
}

/* ─────────────────────────────────────────
   SVG: Animated Candlestick + Line Chart
───────────────────────────────────────── */
const CANDLE_DATA = [
  {o:36,h:54,l:30,c:50,up:true}, {o:50,h:62,l:44,c:58,up:true},
  {o:58,h:62,l:42,c:44,up:false},{o:44,h:52,l:38,c:49,up:true},
  {o:49,h:66,l:45,c:63,up:true}, {o:63,h:68,l:50,c:52,up:false},
  {o:52,h:58,l:47,c:56,up:true}, {o:56,h:72,l:52,c:70,up:true},
  {o:70,h:75,l:59,c:61,up:false},{o:61,h:70,l:57,c:68,up:true},
  {o:68,h:82,l:64,c:79,up:true}, {o:79,h:84,l:67,c:70,up:false},
  {o:70,h:78,l:65,c:75,up:true}, {o:75,h:88,l:71,c:85,up:true},
  {o:85,h:90,l:74,c:77,up:false},
];
const LINE_DATA = [32,38,35,44,50,46,55,52,60,64,58,66,62,70,74,69,78,82,77,86];

function FinancialChart() {
  const W = 340, H = 150, pad = 10, cw = 11, cg = 8;
  const sc = v => H - pad - ((v - 20) / 70) * (H - pad * 2);

  const linePts = LINE_DATA.map((v, i) =>
    `${(i / (LINE_DATA.length - 1)) * W},${sc(v)}`
  ).join(" ");
  const areaBase = `0,${H} ${linePts} ${W},${H}`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="sp-chart-svg" aria-hidden>
      <defs>
        <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor="#D6B14A" stopOpacity="0.18"/>
          <stop offset="100%" stopColor="#D6B14A" stopOpacity="0"/>
        </linearGradient>
        <filter id="lineGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.5" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <filter id="candleGlow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.5" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <clipPath id="chartClip">
          <rect x="0" y="0" width={W} height={H}/>
        </clipPath>
      </defs>

      <g clipPath="url(#chartClip)">
        {/* area under line */}
        <polygon points={areaBase} fill="url(#areaFill)" opacity="0.7"/>

        {/* candles */}
        {CANDLE_DATA.map((c, i) => {
          const x  = i * (cw + cg) + cg;
          const y1 = sc(Math.max(c.o, c.c));
          const y2 = sc(Math.min(c.o, c.c));
          const ch = Math.max(2, y2 - y1);
          const col = c.up ? "#16C784" : "#EA3943";
          return (
            <g key={i} style={{ animation: `sp-candle-in 0.5s ${0.05 * i}s both` }}>
              <line x1={x+cw/2} y1={sc(c.h)} x2={x+cw/2} y2={sc(c.l)}
                stroke={col} strokeWidth="1" opacity="0.45"/>
              <rect x={x} y={y1} width={cw} height={ch}
                fill={col} opacity="0.5" rx="1" filter="url(#candleGlow)"/>
            </g>
          );
        })}

        {/* line chart on top */}
        <polyline points={linePts} fill="none" stroke="#D6B14A"
          strokeWidth="1.8" strokeLinecap="round"
          filter="url(#lineGlow)"
          style={{ animation: "sp-draw 1.8s 0.3s both" }}
          strokeDasharray="1400" strokeDashoffset="1400"/>
      </g>
    </svg>
  );
}

/* ─────────────────────────────────────────
   Live Stock Ticker Cards
───────────────────────────────────────── */
const TICKERS = [
  { sym:"NVDA", price:"134.65", chg:"+2.18%", up:true  },
  { sym:"AAPL", price:"227.82", chg:"+1.42%", up:true  },
  { sym:"TSLA", price:"248.50", chg:"-0.87%", up:false },
  { sym:"MSFT", price:"441.13", chg:"+0.63%", up:true  },
];

/* deterministic sparkline points per ticker */
const SPARKS = {
  NVDA: [8,10,9,12,14,11,15,14,16,18],
  AAPL: [12,11,13,14,12,15,14,16,15,17],
  TSLA: [16,14,15,13,14,12,13,11,12,10],
  MSFT: [9,10,11,10,12,11,13,12,14,15],
};

function TickerCard({ sym, price, chg, up, delay }) {
  const pts = SPARKS[sym].map((v,i) =>
    `${i * 6.6},${18 - v}`
  ).join(" ");
  return (
    <div className="sp-ticker-card" style={{ "--d": delay }}>
      <div className="sp-tc-row">
        <span className="sp-tc-sym">{sym}</span>
        <span className={`sp-tc-chg ${up ? "sp-up" : "sp-dn"}`}>{chg}</span>
      </div>
      <div className="sp-tc-price">${price}</div>
      <svg viewBox="0 0 60 20" className="sp-tc-spark" preserveAspectRatio="none" aria-hidden>
        <polyline points={pts} fill="none"
          stroke={up ? "#16C784" : "#EA3943"}
          strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.75"/>
      </svg>
    </div>
  );
}

/* ─────────────────────────────────────────
   Order Book Mini
───────────────────────────────────────── */
const ASKS = [["134.82","210"],["134.78","580"],["134.75","1,240"],["134.71","320"]];
const BIDS = [["134.67","890"],["134.64","440"],["134.60","1,120"],["134.55","260"]];
const ASK_W = [22, 50, 100, 32];
const BID_W = [78, 40, 96, 25];

function OrderBook() {
  return (
    <div className="sp-ob">
      <div className="sp-ob-hdr">
        <span className="sp-ob-title">Order Book · NVDA</span>
        <span className="sp-ob-badge">
          <span className="sp-pulse-dot sp-dot-green"/>LIVE
        </span>
      </div>
      {ASKS.map(([p,q],i) => (
        <div className="sp-ob-row sp-ob-ask" key={i}>
          <div className="sp-ob-bar" style={{width:`${ASK_W[i]}%`,background:"#EA3943"}}/>
          <span className="sp-ob-ask-px">{p}</span>
          <span className="sp-ob-qty">{q}</span>
        </div>
      ))}
      <div className="sp-ob-mid">
        <span className="sp-ob-spread">134.70 <em>Spread 0.04</em></span>
      </div>
      {BIDS.map(([p,q],i) => (
        <div className="sp-ob-row sp-ob-bid" key={i}>
          <div className="sp-ob-bar" style={{width:`${BID_W[i]}%`,background:"#16C784"}}/>
          <span className="sp-ob-bid-px">{p}</span>
          <span className="sp-ob-qty">{q}</span>
        </div>
      ))}
    </div>
  );
}

/* ─────────────────────────────────────────
   Glow Rings SVG
───────────────────────────────────────── */
function GlowRings() {
  return (
    <svg className="sp-rings" viewBox="0 0 600 600" fill="none" aria-hidden>
      <defs>
        <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#D6B14A" stopOpacity="0.12"/>
          <stop offset="100%" stopColor="#D6B14A" stopOpacity="0"/>
        </radialGradient>
        <radialGradient id="outerGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#16C784" stopOpacity="0.06"/>
          <stop offset="100%" stopColor="#16C784" stopOpacity="0"/>
        </radialGradient>
      </defs>
      <circle cx="300" cy="300" r="290" fill="url(#outerGlow)" className="sp-ring-breathe"/>
      <circle cx="300" cy="300" r="290" stroke="#D6B14A" strokeWidth="0.4" strokeOpacity="0.12"
        fill="none" className="sp-ring-slow"/>
      <circle cx="300" cy="300" r="220" stroke="#D6B14A" strokeWidth="0.4" strokeOpacity="0.10"
        fill="none" className="sp-ring-med" strokeDasharray="4 8"/>
      <circle cx="300" cy="300" r="158" fill="url(#coreGlow)" className="sp-ring-breathe-2"/>
      <circle cx="300" cy="300" r="158" stroke="#D6B14A" strokeWidth="0.5" strokeOpacity="0.18"
        fill="none" className="sp-ring-fast"/>
      <circle cx="300" cy="300" r="96"  stroke="#16C784" strokeWidth="0.4" strokeOpacity="0.15"
        fill="none" className="sp-ring-breathe"/>
    </svg>
  );
}

/* ─────────────────────────────────────────
   Order Flow Particles (SVG)
───────────────────────────────────────── */
const FLOW_PTS = Array.from({length:20}, (_,i) => ({
  x: 8 + (i / 19) * 84,
  dur: 2.5 + Math.random() * 4,
  del: Math.random() * 5,
  col: i%3===0 ? "#D6B14A" : i%3===1 ? "#16C784" : "#EA3943",
  r: 1.2 + Math.random() * 1.8,
}));

function FlowParticles() {
  return (
    <svg className="sp-flow" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      {FLOW_PTS.map((p,i) => (
        <circle key={i} cx={`${p.x}%`} cy="100%" r={p.r}
          fill={p.col} opacity="0"
          style={{
            animation: `sp-flow-up ${p.dur}s ${p.del}s ease-in-out infinite`,
            "--ey": "-110%",
          }}
        />
      ))}
    </svg>
  );
}

/* ─────────────────────────────────────────
   Main SplashPage
───────────────────────────────────────── */
export default function SplashPage() {
  const navigate    = useNavigate();
  const mouseRaw    = useRef({ x: 0.5, y: 0.5 });
  const mouseLerp   = useRef({ x: 0.5, y: 0.5 });
  const rafRef      = useRef(null);
  const demoRef     = useRef(null);
  const [mouse, setMouse] = useState({ x: 0, y: 0 }); // normalized -1..1
  const [ready, setReady] = useState(false);

  /* mount reveal */
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 80);
    return () => clearTimeout(t);
  }, []);

  /* mouse parallax loop */
  useEffect(() => {
    const onMove = e => {
      mouseRaw.current = {
        x: e.clientX / window.innerWidth,
        y: e.clientY / window.innerHeight,
      };
    };
    window.addEventListener("mousemove", onMove, { passive: true });

    const tick = () => {
      const cur = mouseLerp.current;
      const raw = mouseRaw.current;
      const nx = cur.x + (raw.x - cur.x) * 0.055;
      const ny = cur.y + (raw.y - cur.y) * 0.055;
      if (Math.abs(nx - cur.x) > 0.0001 || Math.abs(ny - cur.y) > 0.0001) {
        mouseLerp.current = { x: nx, y: ny };
        setMouse({ x: (nx - 0.5) * 2, y: (ny - 0.5) * 2 });
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const px = mouse.x, py = mouse.y;

  const goLogin  = useCallback(() => navigate("/login"), [navigate]);
  const goDemo   = useCallback(() =>
    demoRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), []);

  return (
    <div className={`sp-root${ready ? " sp-ready" : ""}`} data-testid="splash">
      {/* ── Canvas layer: particles + grid + flow lines ── */}
      <ParticleCanvas mousePos={mouseRaw} />

      {/* ── Ambient radial glows ── */}
      <div className="sp-glows" aria-hidden>
        <div className="sp-glow sp-glow-gold"
          style={{ transform: `translate(${px*28}px,${py*18}px)` }}/>
        <div className="sp-glow sp-glow-green"
          style={{ transform: `translate(${-px*20}px,${py*16}px)` }}/>
        <div className="sp-glow sp-glow-blue"
          style={{ transform: `translate(${px*14}px,${-py*22}px)` }}/>
        <div className="sp-glow sp-glow-red"
          style={{ transform: `translate(${-px*16}px,${-py*12}px)` }}/>
      </div>

      {/* ── Vignette ── */}
      <div className="sp-vignette" aria-hidden/>

      {/* ── Navbar ── */}
      <nav className="sp-nav" style={{ "--rv": "0s" }}>
        <div className="sp-nav-brand">
          <div className="sp-brand-mark">TS</div>
          <span className="sp-brand-name">TradeStream<em>X</em></span>
        </div>
        <button className="sp-nav-btn" onClick={goLogin}>Sign In</button>
      </nav>

      {/* ── Main two-column layout ── */}
      <div className="sp-layout">

        {/* ── Left: Copy ── */}
        <div className="sp-copy"
          style={{ transform: `translate(${px*14}px,${py*8}px)` }}>

          <div className="sp-eyebrow" style={{ "--rv": "0.1s" }}>
            <span className="sp-pulse-dot sp-dot-green"/>
            Live Exchange Infrastructure
          </div>

          <h1 className="sp-title" style={{ "--rv": "0.2s" }}>
            TradeStream<em>X</em>
          </h1>

          <p className="sp-sub" style={{ "--rv": "0.3s" }}>
            Distributed Stock Exchange Simulator
          </p>

          <p className="sp-tech" style={{ "--rv": "0.38s" }}>
            Real-Time Market Data&thinsp;·&thinsp;Kafka&thinsp;·&thinsp;Redis&thinsp;·&thinsp;PostgreSQL&thinsp;·&thinsp;WebSockets
          </p>

          <div className="sp-actions" style={{ "--rv": "0.46s" }}>
            <button className="sp-cta" onClick={goLogin}>
              <span className="sp-cta-shimmer"/>
              Launch Trading Platform
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
                <path d="M2 7h10M7 2l5 5-5 5" stroke="currentColor"
                  strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
            <button className="sp-ghost" onClick={goDemo}>
              View Live Demo
            </button>
          </div>

          <div className="sp-kpis" style={{ "--rv": "0.56s" }}>
            {[
              { v: "Price-Time", l: "Priority Matching" },
              { v: "Sub-MS",     l: "Order Latency"     },
              { v: "$100K",      l: "Starting Capital"  },
            ].map((k,i) => (
              <React.Fragment key={k.v}>
                {i > 0 && <div className="sp-kpi-sep"/>}
                <div className="sp-kpi">
                  <span className="sp-kpi-val">{k.v}</span>
                  <span className="sp-kpi-lbl">{k.l}</span>
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* ── Right: Financial Visualization ── */}
        <div
          ref={demoRef}
          className="sp-visual"
          style={{ "--rv": "0.28s", transform: `translate(${-px*20}px,${-py*13}px)` }}
        >
          {/* rings behind everything */}
          <div className="sp-rings-wrap" aria-hidden>
            <GlowRings/>
          </div>

          {/* order flow upward particles */}
          <div className="sp-flow-wrap" aria-hidden>
            <FlowParticles/>
          </div>

          {/* main chart glass card */}
          <div className="sp-glass sp-chart-card sp-float">
            <div className="sp-chart-hdr">
              <div className="sp-chart-meta">
                <span className="sp-chart-sym">NVDA</span>
                <span className="sp-chart-price">$134.65</span>
                <span className="sp-chart-chg sp-up">+2.18%</span>
              </div>
              <span className="sp-live-chip">
                <span className="sp-pulse-dot sp-dot-green"/>LIVE
              </span>
            </div>
            <FinancialChart/>
            <div className="sp-chart-xaxis">
              <span>09:30</span><span>10:30</span><span>11:30</span><span>12:30</span>
            </div>
          </div>

          {/* 2×2 ticker grid */}
          <div className="sp-ticker-grid">
            {TICKERS.map((t,i) => (
              <TickerCard key={t.sym} {...t} delay={`${0.55 + i*0.1}s`}/>
            ))}
          </div>

          {/* order book glass card */}
          <div className="sp-glass sp-ob-card sp-float-b">
            <OrderBook/>
          </div>
        </div>
      </div>

      {/* ── Scroll cue ── */}
      <div className="sp-scroll-cue" style={{ "--rv": "1.1s" }} aria-hidden>
        <div className="sp-mouse-icon">
          <div className="sp-mouse-wheel"/>
        </div>
      </div>
    </div>
  );
}
