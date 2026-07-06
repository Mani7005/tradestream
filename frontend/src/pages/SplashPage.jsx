import React, {
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
} from "react";
import { useNavigate } from "react-router-dom";
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from "framer-motion";
import "./SplashPage.css";

/* ─── Constants ─────────────────────────────────────────────── */
const GOLD   = "#D6B14A";
const GREEN  = "#16C784";
const RED    = "#EA3943";
const BLUE   = "#3B82F6";
const BG     = "#07090C";

const TICKERS = [
  { sym: "NVDA", base: 134.65, dir:  1 },
  { sym: "AAPL", base: 227.82, dir:  1 },
  { sym: "TSLA", base: 248.50, dir: -1 },
  { sym: "MSFT", base: 441.13, dir:  1 },
];

const CANDLE_DATA = [
  { o:36,h:54,l:30,c:50,up:true  }, { o:50,h:62,l:44,c:58,up:true  },
  { o:58,h:62,l:42,c:44,up:false }, { o:44,h:52,l:38,c:49,up:true  },
  { o:49,h:66,l:45,c:63,up:true  }, { o:63,h:68,l:50,c:52,up:false },
  { o:52,h:58,l:47,c:56,up:true  }, { o:56,h:72,l:52,c:70,up:true  },
  { o:70,h:75,l:59,c:61,up:false }, { o:61,h:70,l:57,c:68,up:true  },
  { o:68,h:82,l:64,c:79,up:true  }, { o:79,h:84,l:67,c:70,up:false },
  { o:70,h:78,l:65,c:75,up:true  }, { o:75,h:88,l:71,c:85,up:true  },
  { o:85,h:90,l:74,c:77,up:false },
];

const ASKS_STATIC = [
  { p: "134.82", q: "210" },
  { p: "134.78", q: "580" },
  { p: "134.75", q: "1,240" },
  { p: "134.71", q: "320" },
];
const BIDS_STATIC = [
  { p: "134.67", q: "890" },
  { p: "134.64", q: "440" },
  { p: "134.60", q: "1,120" },
  { p: "134.55", q: "260" },
];
const ASK_WIDTHS = [22, 50, 100, 32];
const BID_WIDTHS = [78, 40, 96, 25];

/* ─── Animated grid canvas ──────────────────────────────────── */
function GridCanvas() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let W, H, raf;
    let particles = [];
    let lines     = [];
    let t = 0;

    function resize() {
      W = canvas.width  = canvas.offsetWidth;
      H = canvas.height = canvas.offsetHeight;
      initParticles();
      initLines();
    }

    function initParticles() {
      const colors = [GOLD, GREEN, RED, BLUE, GOLD, GOLD];
      particles = Array.from({ length: 80 }, () => ({
        x:    Math.random() * W,
        y:    Math.random() * H,
        vx:   (Math.random() - 0.5) * 0.3,
        vy:   (Math.random() - 0.5) * 0.3,
        r:    0.6 + Math.random() * 2,
        a:    0.1 + Math.random() * 0.5,
        c:    colors[Math.floor(Math.random() * colors.length)],
        ph:   Math.random() * Math.PI * 2,
        ps:   0.006 + Math.random() * 0.01,
      }));
    }

    function initLines() {
      const colors = [GOLD, GREEN, BLUE, GOLD];
      lines = Array.from({ length: 16 }, () => ({
        x:    Math.random() * W,
        y:    -(30 + Math.random() * H),
        spd:  0.3 + Math.random() * 0.8,
        len:  20 + Math.random() * 90,
        a:    0.03 + Math.random() * 0.09,
        c:    colors[Math.floor(Math.random() * colors.length)],
      }));
    }

    function hexAlpha(hex, a) {
      const v = Math.round(a * 255).toString(16).padStart(2, "0");
      return hex + v;
    }

    function draw() {
      t++;
      ctx.clearRect(0, 0, W, H);

      /* grid */
      const GS = 60;
      const pulse = 0.028 + 0.012 * Math.sin(t * 0.008);
      ctx.beginPath();
      for (let x = 0; x < W; x += GS) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      for (let y = 0; y < H; y += GS) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.strokeStyle = `rgba(214,177,74,${pulse})`;
      ctx.lineWidth = 0.5;
      ctx.stroke();

      /* glowing grid nodes at intersections */
      for (let x = 0; x < W; x += GS) {
        for (let y = 0; y < H; y += GS) {
          const d = Math.sin(t * 0.012 + x * 0.01 + y * 0.008);
          if (d > 0.7) {
            ctx.beginPath();
            ctx.arc(x, y, 1.5, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(214,177,74,${(d - 0.7) * 0.8})`;
            ctx.fill();
          }
        }
      }

      /* data-flow streaks */
      for (const l of lines) {
        l.y += l.spd;
        if (l.y > H + l.len) { l.y = -l.len; l.x = Math.random() * W; }
        const grad = ctx.createLinearGradient(l.x, l.y - l.len, l.x, l.y);
        grad.addColorStop(0, "transparent");
        grad.addColorStop(1, hexAlpha(l.c, l.a));
        ctx.beginPath();
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1;
        ctx.moveTo(l.x, l.y - l.len);
        ctx.lineTo(l.x, l.y);
        ctx.stroke();
      }

      /* particles */
      for (const p of particles) {
        p.ph += p.ps;
        const r = p.r * (1 + 0.3 * Math.sin(p.ph));
        const a = p.a * (0.6 + 0.4 * Math.sin(p.ph));
        p.x += p.vx; p.y += p.vy;
        p.vx *= 0.998; p.vy *= 0.998;
        if (p.x < 0) p.x = W; if (p.x > W) p.x = 0;
        if (p.y < 0) p.y = H; if (p.y > H) p.y = 0;
        /* glow halo */
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 3, 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(p.c, 0.06);
        ctx.fill();
        /* core */
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(p.c, a);
        ctx.fill();
      }

      raf = requestAnimationFrame(draw);
    }

    resize();
    window.addEventListener("resize", resize);
    draw();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, []);

  return <canvas ref={ref} className="sp2-grid-canvas" />;
}

/* ─── Candlestick + line SVG ────────────────────────────────── */
function FinancialChart() {
  const W = 340, H = 140, pad = 8, cw = 10, cg = 7;
  const sc = v => H - pad - ((v - 20) / 76) * (H - pad * 2);

  const linePts = [32,38,35,44,50,46,55,52,60,64,58,66,62,70,74,69,78,82,77,86]
    .map((v, i, arr) => `${(i / (arr.length - 1)) * W},${sc(v)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="sp2-chart-svg" aria-hidden>
      <defs>
        <linearGradient id="areaG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor={GOLD} stopOpacity="0.2" />
          <stop offset="100%" stopColor={GOLD} stopOpacity="0"   />
        </linearGradient>
        <filter id="glow1">
          <feGaussianBlur stdDeviation="2.5" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <filter id="glow2">
          <feGaussianBlur stdDeviation="1.5" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <clipPath id="cc">
          <rect x="0" y="0" width={W} height={H}/>
        </clipPath>
      </defs>
      <g clipPath="url(#cc)">
        {/* area */}
        <polygon
          points={`0,${H} ${linePts} ${W},${H}`}
          fill="url(#areaG)"
          opacity="0.6"
        />
        {/* candles */}
        {CANDLE_DATA.map((c, i) => {
          const x  = i * (cw + cg) + cg;
          const y1 = sc(Math.max(c.o, c.c));
          const ch = Math.max(2, Math.abs(sc(c.o) - sc(c.c)));
          const col = c.up ? GREEN : RED;
          return (
            <motion.g
              key={i}
              initial={{ scaleY: 0, originY: 1 }}
              animate={{ scaleY: 1 }}
              transition={{ delay: 0.04 * i, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            >
              <line x1={x+cw/2} y1={sc(c.h)} x2={x+cw/2} y2={sc(c.l)}
                stroke={col} strokeWidth="1" opacity="0.45" filter="url(#glow2)"/>
              <rect x={x} y={y1} width={cw} height={ch}
                fill={col} opacity="0.55" rx="1.5" filter="url(#glow2)"/>
            </motion.g>
          );
        })}
        {/* line */}
        <motion.polyline
          points={linePts}
          fill="none"
          stroke={GOLD}
          strokeWidth="1.8"
          strokeLinecap="round"
          filter="url(#glow1)"
          initial={{ opacity: 0, strokeDashoffset: 1400 }}
          animate={{ opacity: 1, strokeDashoffset: 0 }}
          transition={{ duration: 2, delay: 0.3, ease: "easeInOut" }}
          strokeDasharray="1400"
        />
      </g>
    </svg>
  );
}

/* ─── Sparkline SVG ──────────────────────────────────────────── */
function Spark({ data, up }) {
  const min = Math.min(...data), max = Math.max(...data), range = max - min || 1;
  const pts = data.map((v, i) =>
    `${(i / (data.length - 1)) * 60},${18 - ((v - min) / range) * 14}`
  ).join(" ");
  return (
    <svg viewBox="0 0 60 20" className="sp2-spark" preserveAspectRatio="none" aria-hidden>
      <polyline points={pts} fill="none"
        stroke={up ? GREEN : RED} strokeWidth="1.5"
        strokeLinecap="round" strokeLinejoin="round" opacity="0.8"/>
    </svg>
  );
}

/* ─── Animated ticker card ───────────────────────────────────── */
const SPARK_BASE = {
  NVDA: [8,10,9,12,14,11,15,14,16,18],
  AAPL: [12,11,13,14,12,15,14,16,15,17],
  TSLA: [16,14,15,13,14,12,13,11,12,10],
  MSFT: [9,10,11,10,12,11,13,12,14,15],
};

function TickerCard({ sym, base, dir, delay }) {
  const [price, setPrice] = useState(base);
  const [pct,   setPct  ] = useState(dir > 0 ? 2.18 : -0.87);
  const [spark, setSpark] = useState(SPARK_BASE[sym] || [10,10,10,10,10,10,10,10,10,10]);
  const up = dir > 0;

  useEffect(() => {
    const interval = setInterval(() => {
      setPrice(p => {
        const next = p + (Math.random() - 0.46) * 0.3 * dir;
        const clamped = Math.max(base * 0.95, Math.min(base * 1.05, next));
        const change = ((clamped - base) / base) * 100;
        setPct(parseFloat(change.toFixed(2)));
        setSpark(s => [...s.slice(1), clamped]);
        return parseFloat(clamped.toFixed(2));
      });
    }, 1800 + Math.random() * 1200);
    return () => clearInterval(interval);
  }, []);

  return (
    <motion.div
      className="sp2-ticker-card"
      initial={{ opacity: 0, y: 12, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay, duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      whileHover={{ y: -3, borderColor: "rgba(214,177,74,0.3)", boxShadow: "0 4px 30px rgba(214,177,74,0.12)" }}
    >
      <div className="sp2-tc-row">
        <span className="sp2-tc-sym">{sym}</span>
        <span className={`sp2-tc-chg ${up ? "sp2-up" : "sp2-dn"}`}>
          {up ? "+" : ""}{pct.toFixed(2)}%
        </span>
      </div>
      <div className="sp2-tc-price">${price.toFixed(2)}</div>
      <Spark data={spark} up={up} />
    </motion.div>
  );
}

/* ─── Order book panel ───────────────────────────────────────── */
function OrderBookPanel() {
  const [bids, setBids] = useState(BIDS_STATIC);
  const [asks, setAsks] = useState(ASKS_STATIC);

  useEffect(() => {
    const iv = setInterval(() => {
      setBids(prev => prev.map(b => ({
        ...b,
        q: String(Math.max(50, parseInt(b.q.replace(/,/g, "")) + Math.round((Math.random() - 0.45) * 80))),
      })));
      setAsks(prev => prev.map(a => ({
        ...a,
        q: String(Math.max(50, parseInt(a.q.replace(/,/g, "")) + Math.round((Math.random() - 0.45) * 80))),
      })));
    }, 1200);
    return () => clearInterval(iv);
  }, []);

  const maxQ = Math.max(
    ...bids.map(b => parseInt(b.q.replace(/,/g,""))),
    ...asks.map(a => parseInt(a.q.replace(/,/g,""))),
    1
  );

  return (
    <div className="sp2-ob">
      <div className="sp2-ob-hdr">
        <span className="sp2-ob-title">Order Book · NVDA</span>
        <span className="sp2-live-chip">
          <span className="sp2-dot sp2-dot-green" />LIVE
        </span>
      </div>
      {asks.map((row, i) => {
        const qNum = parseInt(row.q.replace(/,/g,""));
        const pct  = (qNum / maxQ) * 100;
        return (
          <div className="sp2-ob-row sp2-ob-ask" key={i}>
            <motion.div
              className="sp2-ob-bar sp2-ob-bar-ask"
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.6, ease: "easeOut" }}
            />
            <span className="sp2-ob-ask-px">{row.p}</span>
            <span className="sp2-ob-qty">{row.q}</span>
          </div>
        );
      })}
      <div className="sp2-ob-mid">
        <span className="sp2-ob-spread">134.70 <em>Spread 0.04</em></span>
      </div>
      {bids.map((row, i) => {
        const qNum = parseInt(row.q.replace(/,/g,""));
        const pct  = (qNum / maxQ) * 100;
        return (
          <div className="sp2-ob-row sp2-ob-bid" key={i}>
            <motion.div
              className="sp2-ob-bar sp2-ob-bar-bid"
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.6, ease: "easeOut" }}
            />
            <span className="sp2-ob-bid-px">{row.p}</span>
            <span className="sp2-ob-qty">{row.q}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ─── Glow rings SVG ─────────────────────────────────────────── */
function GlowRings() {
  return (
    <svg className="sp2-rings-svg" viewBox="0 0 600 600" fill="none" aria-hidden>
      <defs>
        <radialGradient id="rg1" cx="50%" cy="50%" r="50%">
          <stop offset="0%"   stopColor={GOLD}  stopOpacity="0.14"/>
          <stop offset="100%" stopColor={GOLD}  stopOpacity="0"/>
        </radialGradient>
        <radialGradient id="rg2" cx="50%" cy="50%" r="50%">
          <stop offset="0%"   stopColor={GREEN} stopOpacity="0.07"/>
          <stop offset="100%" stopColor={GREEN} stopOpacity="0"/>
        </radialGradient>
      </defs>
      <motion.circle cx="300" cy="300" r="285"
        fill="url(#rg2)"
        animate={{ scale: [1, 1.04, 1], opacity: [0.6, 1, 0.6] }}
        transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
        transformOrigin="300px 300px"
      />
      <motion.circle cx="300" cy="300" r="285"
        stroke={GOLD} strokeWidth="0.4" strokeOpacity="0.12" fill="none"
        animate={{ rotate: 360 }}
        transition={{ duration: 35, repeat: Infinity, ease: "linear" }}
        transformOrigin="300px 300px"
      />
      <motion.circle cx="300" cy="300" r="215"
        stroke={GOLD} strokeWidth="0.4" strokeOpacity="0.10" strokeDasharray="4 8" fill="none"
        animate={{ rotate: -360 }}
        transition={{ duration: 22, repeat: Infinity, ease: "linear" }}
        transformOrigin="300px 300px"
      />
      <motion.circle cx="300" cy="300" r="152"
        fill="url(#rg1)"
        animate={{ scale: [1, 1.06, 1], opacity: [0.7, 1, 0.7] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut", delay: 1.5 }}
        transformOrigin="300px 300px"
      />
      <motion.circle cx="300" cy="300" r="152"
        stroke={GOLD} strokeWidth="0.6" strokeOpacity="0.2" fill="none"
        animate={{ rotate: 360 }}
        transition={{ duration: 14, repeat: Infinity, ease: "linear" }}
        transformOrigin="300px 300px"
      />
      <motion.circle cx="300" cy="300" r="90"
        stroke={GREEN} strokeWidth="0.4" strokeOpacity="0.18" fill="none"
        animate={{ scale: [1, 1.05, 1] }}
        transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
        transformOrigin="300px 300px"
      />
    </svg>
  );
}

/* ─── Order-flow upward particles ────────────────────────────── */
function FlowParticles() {
  const pts = useMemo(() =>
    Array.from({ length: 24 }, (_, i) => ({
      x:   5 + (i / 23) * 90,
      dur: 2.5 + Math.random() * 4,
      del: Math.random() * 6,
      col: i % 3 === 0 ? GOLD : i % 3 === 1 ? GREEN : RED,
      r:   1 + Math.random() * 2,
    })), []
  );

  return (
    <div className="sp2-flow-wrap" aria-hidden>
      {pts.map((p, i) => (
        <motion.div
          key={i}
          className="sp2-flow-dot"
          style={{
            left: `${p.x}%`,
            width:  p.r * 2,
            height: p.r * 2,
            background: p.col,
            boxShadow: `0 0 ${p.r * 4}px ${p.col}`,
          }}
          animate={{ y: [0, -600], opacity: [0, 0.8, 0.5, 0] }}
          transition={{
            duration: p.dur,
            delay: p.del,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          initial={{ y: 0, opacity: 0 }}
        />
      ))}
    </div>
  );
}

/* ─── Mouse parallax hook ────────────────────────────────────── */
function useParallax() {
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 60, damping: 20, mass: 0.8 });
  const sy = useSpring(my, { stiffness: 60, damping: 20, mass: 0.8 });

  useEffect(() => {
    const onMove = e => {
      mx.set((e.clientX / window.innerWidth  - 0.5) * 2);
      my.set((e.clientY / window.innerHeight - 0.5) * 2);
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, []);

  return { sx, sy };
}

/* ─── Ambient glow blobs ─────────────────────────────────────── */
function GlowBlobs({ sx, sy }) {
  const goldX = useTransform(sx, v => v * 28);
  const goldY = useTransform(sy, v => v * 18);
  const greenX = useTransform(sx, v => v * -20);
  const greenY = useTransform(sy, v => v * 14);
  const blueX = useTransform(sx, v => v * 14);
  const blueY = useTransform(sy, v => v * -22);
  const redX = useTransform(sx, v => v * -16);
  const redY = useTransform(sy, v => v * -12);

  return (
    <div className="sp2-glows" aria-hidden>
      <motion.div className="sp2-glow sp2-glow-gold"
        style={{ x: goldX, y: goldY }}
        animate={{ opacity: [0.7, 1, 0.7], scale: [1, 1.1, 1] }}
        transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div className="sp2-glow sp2-glow-green"
        style={{ x: greenX, y: greenY }}
        animate={{ opacity: [0.7, 1, 0.7], scale: [1, 1.08, 1] }}
        transition={{ duration: 11, repeat: Infinity, ease: "easeInOut", delay: 2 }}
      />
      <motion.div className="sp2-glow sp2-glow-blue"
        style={{ x: blueX, y: blueY }}
        animate={{ opacity: [0.6, 1, 0.6], scale: [1, 1.07, 1] }}
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut", delay: 1 }}
      />
      <motion.div className="sp2-glow sp2-glow-red"
        style={{ x: redX, y: redY }}
        animate={{ opacity: [0.5, 0.9, 0.5], scale: [1, 1.06, 1] }}
        transition={{ duration: 7, repeat: Infinity, ease: "easeInOut", delay: 3 }}
      />
    </div>
  );
}

/* ─── Scroll indicator ───────────────────────────────────────── */
function ScrollCue() {
  return (
    <motion.div
      className="sp2-scroll-cue"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 2.2, duration: 0.8 }}
    >
      <div className="sp2-mouse">
        <motion.div
          className="sp2-wheel"
          animate={{ y: [0, 8, 0], opacity: [1, 0, 1] }}
          transition={{ duration: 1.9, repeat: Infinity, ease: "easeInOut" }}
        />
      </div>
    </motion.div>
  );
}

/* ─── Main SplashPage ────────────────────────────────────────── */
export default function SplashPage() {
  const navigate  = useNavigate();
  const demoRef   = useRef(null);
  const { sx, sy } = useParallax();

  const copyX = useTransform(sx, v => v * 14);
  const copyY = useTransform(sy, v => v * 8);
  const visX  = useTransform(sx, v => v * -20);
  const visY  = useTransform(sy, v => v * -13);

  const goLogin = useCallback(() => navigate("/login"), [navigate]);
  const goDemo  = useCallback(() =>
    demoRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
  , []);

  /* stagger config */
  const container = {
    hidden: {},
    show: { transition: { staggerChildren: 0.1 } },
  };
  const item = {
    hidden: { opacity: 0, y: 20 },
    show:   { opacity: 1, y: 0, transition: { duration: 0.7, ease: [0.16, 1, 0.3, 1] } },
  };

  return (
    <div className="sp2-root" data-testid="splash">
      {/* ── Layered background ── */}
      <GridCanvas />
      <GlowBlobs sx={sx} sy={sy} />
      <div className="sp2-vignette" aria-hidden />

      {/* ── Navbar ── */}
      <motion.nav
        className="sp2-nav"
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      >
        <div className="sp2-brand">
          <motion.div
            className="sp2-brand-mark"
            animate={{ boxShadow: [
              "0 0 0 1px rgba(214,177,74,0.3), 0 0 20px rgba(214,177,74,0.3)",
              "0 0 0 1px rgba(214,177,74,0.5), 0 0 40px rgba(214,177,74,0.5)",
              "0 0 0 1px rgba(214,177,74,0.3), 0 0 20px rgba(214,177,74,0.3)",
            ]}}
            transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
          >TS</motion.div>
          <span className="sp2-brand-name">TradeStream<em>X</em></span>
        </div>
        <motion.button
          className="sp2-nav-btn"
          onClick={goLogin}
          whileHover={{ scale: 1.03, y: -1 }}
          whileTap={{ scale: 0.97 }}
        >
          Sign In
        </motion.button>
      </motion.nav>

      {/* ── Main layout ── */}
      <div className="sp2-layout">

        {/* ── LEFT: Copy ── */}
        <motion.div
          className="sp2-copy"
          variants={container}
          initial="hidden"
          animate="show"
          style={{ x: copyX, y: copyY }}
        >
          <motion.div className="sp2-eyebrow" variants={item}>
            <span className="sp2-dot sp2-dot-green" />
            Live Exchange Infrastructure
          </motion.div>

          <motion.h1 className="sp2-title" variants={item}>
            TradeStream<em>X</em>
          </motion.h1>

          <motion.p className="sp2-sub" variants={item}>
            Distributed Stock Exchange Simulator
          </motion.p>

          <motion.p className="sp2-tech" variants={item}>
            Real-Time Market Data&thinsp;·&thinsp;Kafka&thinsp;·&thinsp;Redis&thinsp;·&thinsp;PostgreSQL&thinsp;·&thinsp;WebSockets
          </motion.p>

          <motion.div className="sp2-actions" variants={item}>
            <motion.button
              className="sp2-cta"
              onClick={goLogin}
              whileHover={{ scale: 1.04, y: -2 }}
              whileTap={{ scale: 0.97 }}
            >
              <span className="sp2-cta-shimmer" />
              Launch Trading Platform
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
                <path d="M2 7h10M7 2l5 5-5 5"
                  stroke="currentColor" strokeWidth="1.7"
                  strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </motion.button>

            <motion.button
              className="sp2-ghost"
              onClick={goDemo}
              whileHover={{ scale: 1.03, y: -1 }}
              whileTap={{ scale: 0.97 }}
            >
              View Live Demo
            </motion.button>
          </motion.div>

          <motion.div className="sp2-kpis" variants={item}>
            {[
              { v: "Price-Time", l: "Priority Matching" },
              { v: "Sub-MS",     l: "Order Latency"     },
              { v: "$100K",      l: "Starting Capital"  },
            ].map((k, i) => (
              <React.Fragment key={k.v}>
                {i > 0 && <div className="sp2-kpi-sep" />}
                <div className="sp2-kpi">
                  <span className="sp2-kpi-val">{k.v}</span>
                  <span className="sp2-kpi-lbl">{k.l}</span>
                </div>
              </React.Fragment>
            ))}
          </motion.div>
        </motion.div>

        {/* ── RIGHT: Financial visualization ── */}
        <motion.div
          ref={demoRef}
          className="sp2-visual"
          style={{ x: visX, y: visY }}
          initial={{ opacity: 0, x: 40 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.9, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* glow rings behind everything */}
          <div className="sp2-rings-wrap" aria-hidden>
            <GlowRings />
          </div>

          {/* order flow particles */}
          <FlowParticles />

          {/* candlestick + line chart */}
          <motion.div
            className="sp2-glass sp2-chart-card"
            animate={{ y: [0, -8, 0] }}
            transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
          >
            <div className="sp2-chart-hdr">
              <div className="sp2-chart-meta">
                <span className="sp2-chart-sym">NVDA</span>
                <span className="sp2-chart-price">$134.65</span>
                <span className="sp2-chart-chg sp2-up">+2.18%</span>
              </div>
              <span className="sp2-live-chip">
                <span className="sp2-dot sp2-dot-green" />LIVE
              </span>
            </div>
            <FinancialChart />
            <div className="sp2-chart-xaxis">
              <span>09:30</span><span>10:30</span><span>11:30</span><span>12:30</span>
            </div>
          </motion.div>

          {/* ticker grid */}
          <div className="sp2-ticker-grid">
            {TICKERS.map((t, i) => (
              <TickerCard key={t.sym} {...t} delay={0.55 + i * 0.1} />
            ))}
          </div>

          {/* order book */}
          <motion.div
            className="sp2-glass sp2-ob-card"
            animate={{ y: [0, -6, 0] }}
            transition={{ duration: 9, repeat: Infinity, ease: "easeInOut", delay: 1.5 }}
          >
            <OrderBookPanel />
          </motion.div>
        </motion.div>
      </div>

      <ScrollCue />
    </div>
  );
}
