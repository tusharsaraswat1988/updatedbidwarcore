export const TOURNAMENT_NAME = "Bidwar Premier League";

export type SimulatorScreen = "led" | "obs" | "team";

export interface DemoTeam {
  id: string;
  code: string;
  name: string;
  shortName: string;
  city: string;
  color: string;
  purse: number;
  initialPurse: number;
  maxBid: number;
  playersCount: number;
  logoSvg: string;
}

export interface PlayerSpecifications {
  matches: number;
  runs?: number;
  wickets?: number;
  strikeRate?: number;
  economy?: number;
  speciality: string;
}

export interface DemoPlayer {
  id: string;
  serialNo: number;
  name: string;
  role: string;
  city: string;
  age: string;
  batStyle: string;
  bowlStyle?: string;
  category: string;
  basePrice: number;
  photoUrl: string;
  specs: PlayerSpecifications;
}

export interface SoldRecord {
  id: string;
  playerName: string;
  role: string;
  teamCode: string;
  teamName: string;
  teamColor: string;
  price: number;
  photoUrl?: string;
  lotLabel: string;
}

export const PW_LOGO_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
  <defs>
    <linearGradient id="pwg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#10b981"/>
      <stop offset="100%" stop-color="#047857"/>
    </linearGradient>
    <linearGradient id="pwgold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fbbf24"/>
      <stop offset="100%" stop-color="#d97706"/>
    </linearGradient>
  </defs>
  <polygon points="50,4 94,18 84,76 50,96 16,76 6,18" fill="url(#pwg)" stroke="url(#pwgold)" stroke-width="3.5"/>
  <circle cx="50" cy="46" r="26" fill="#064e3b" stroke="#34d399" stroke-width="1.5"/>
  <path d="M37,35 L63,59 M63,35 L37,59" stroke="#fcd34d" stroke-width="3.5" stroke-linecap="round"/>
  <circle cx="50" cy="47" r="7.5" fill="#ef4444" stroke="#fff" stroke-width="1.5"/>
  <text x="50" y="81" text-anchor="middle" fill="#fbbf24" font-family="'Space Grotesk', system-ui, sans-serif" font-weight="900" font-size="16" letter-spacing="1">PW</text>
</svg>
`)}`;

export const DEL_LOGO_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
  <defs>
    <linearGradient id="delg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ef4444"/>
      <stop offset="100%" stop-color="#991b1b"/>
    </linearGradient>
    <linearGradient id="delfire" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#dc2626"/>
    </linearGradient>
  </defs>
  <polygon points="50,4 94,18 84,76 50,96 16,76 6,18" fill="url(#delg)" stroke="url(#delfire)" stroke-width="3.5"/>
  <circle cx="50" cy="46" r="26" fill="#450a0a" stroke="#f87171" stroke-width="1.5"/>
  <path d="M50,22 C42,32 40,40 45,48 C41,45 38,40 38,36 C32,44 32,56 40,64 C48,72 58,70 62,62 C66,54 62,44 54,38 C56,44 52,48 50,48 C48,46 48,34 50,22 Z" fill="#fbbf24"/>
  <text x="50" y="81" text-anchor="middle" fill="#ffffff" font-family="'Space Grotesk', system-ui, sans-serif" font-weight="900" font-size="15" letter-spacing="1">DEL</text>
</svg>
`)}`;

export const LUC_LOGO_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
  <defs>
    <linearGradient id="lucg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#2563eb"/>
      <stop offset="100%" stop-color="#1e3a8a"/>
    </linearGradient>
    <linearGradient id="lucstar" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#60a5fa"/>
      <stop offset="100%" stop-color="#fbbf24"/>
    </linearGradient>
  </defs>
  <polygon points="50,4 94,18 84,76 50,96 16,76 6,18" fill="url(#lucg)" stroke="url(#lucstar)" stroke-width="3.5"/>
  <circle cx="50" cy="46" r="26" fill="#0f172a" stroke="#60a5fa" stroke-width="1.5"/>
  <polygon points="50,25 54,38 66,38 56,46 60,58 50,50 40,58 44,46 34,38 46,38" fill="#fbbf24" stroke="#fff" stroke-width="0.8"/>
  <text x="50" y="81" text-anchor="middle" fill="#ffffff" font-family="'Space Grotesk', system-ui, sans-serif" font-weight="900" font-size="15" letter-spacing="1">LUC</text>
</svg>
`)}`;

export const INITIAL_TEAMS: DemoTeam[] = [
  {
    id: "pw",
    code: "PW",
    name: "PITCH WARRIORS",
    shortName: "PW",
    city: "MUMBAI",
    color: "#10b981",
    purse: 1000000,
    initialPurse: 1000000,
    maxBid: 950000,
    playersCount: 0,
    logoSvg: PW_LOGO_SVG,
  },
  {
    id: "t2",
    code: "DEL",
    name: "DELHI DEVILS",
    shortName: "DEL",
    city: "DELHI",
    color: "#ef4444",
    purse: 1000000,
    initialPurse: 1000000,
    maxBid: 950000,
    playersCount: 0,
    logoSvg: DEL_LOGO_SVG,
  },
  {
    id: "t1",
    code: "LUC",
    name: "LUCKNOW CHALLENGERS",
    shortName: "LUC",
    city: "LUCKNOW",
    color: "#2563eb",
    purse: 1000000,
    initialPurse: 1000000,
    maxBid: 950000,
    playersCount: 0,
    logoSvg: LUC_LOGO_SVG,
  },
];

export const PLAYERS_QUEUE: DemoPlayer[] = [
  {
    id: "p1",
    serialNo: 1,
    name: "ANKIT SRIVASTAVA",
    role: "ALL-ROUNDER",
    city: "VARANASI",
    age: "26",
    batStyle: "Right-Hand Bat",
    bowlStyle: "Right-Arm Medium Fast",
    category: "GRADE A",
    basePrice: 15000,
    photoUrl: "/assets/players/ankit-head.png",
    specs: {
      matches: 48,
      runs: 1240,
      wickets: 54,
      strikeRate: 142.5,
      speciality: "Middle-Order Finisher & Death Overs",
    },
  },
  {
    id: "p2",
    serialNo: 2,
    name: "MAYANK YADAV",
    role: "FAST BOWLER",
    city: "DELHI",
    age: "22",
    batStyle: "Right-Hand Bat",
    bowlStyle: "Right-Arm Fast (152 km/h)",
    category: "MARQUEE",
    basePrice: 20000,
    photoUrl: "/assets/players/mayank-head.png",
    specs: {
      matches: 32,
      wickets: 49,
      economy: 6.8,
      speciality: "Express Pace & Deadly Yorkers",
    },
  },
  {
    id: "p3",
    serialNo: 3,
    name: "RAJ CHANGRANI",
    role: "OPENING BATSMAN",
    city: "JAIPUR",
    age: "25",
    batStyle: "Left-Hand Bat",
    bowlStyle: "Right-Arm Off Spin",
    category: "MARQUEE",
    basePrice: 25000,
    photoUrl: "/assets/players/top-1.png",
    specs: {
      matches: 64,
      runs: 2180,
      strikeRate: 156.4,
      speciality: "Powerplay Hitter & 100+ Sixes",
    },
  },
  {
    id: "p4",
    serialNo: 4,
    name: "ANUBHAV CHAURASIA",
    role: "WICKET-KEEPER",
    city: "LUCKNOW",
    age: "24",
    batStyle: "Right-Hand Bat",
    bowlStyle: "Wicket-Keeper",
    category: "GRADE A",
    basePrice: 18000,
    photoUrl: "/assets/players/top-2.png",
    specs: {
      matches: 42,
      runs: 1450,
      strikeRate: 138.2,
      speciality: "Clean Gloves & Quick Stumping",
    },
  },
];

// Earlier marquee lots already sold before the live demo begins (never overlaps active queue)
export const INITIAL_SOLD_LEADERBOARD: SoldRecord[] = [
  {
    id: "hist-1",
    playerName: "SHUBHAM TIWARI",
    role: "MARQUEE BATTER",
    teamCode: "PW",
    teamName: "PITCH WARRIORS",
    teamColor: "#10b981",
    price: 240000,
    photoUrl: "/assets/players/top-1.png",
    lotLabel: "Marquee 01",
  },
  {
    id: "hist-2",
    playerName: "ROHAN VERMA",
    role: "ALL-ROUNDER",
    teamCode: "DEL",
    teamName: "DELHI DEVILS",
    teamColor: "#ef4444",
    price: 185000,
    photoUrl: "/assets/players/top-2.png",
    lotLabel: "Marquee 02",
  },
  {
    id: "hist-3",
    playerName: "JASPREET SINGH",
    role: "PACE BOWLER",
    teamCode: "LUC",
    teamName: "LUCKNOW CHALLENGERS",
    teamColor: "#2563eb",
    price: 150000,
    photoUrl: "/assets/players/mayank-head.png",
    lotLabel: "Marquee 03",
  },
];

export const SIMULATOR_SPONSORS = [
  { name: "DHAMMAWAT GEMS & JEWELLERS", tier: "JERSEY SPONSOR" },
  { name: "I SCHOOL", tier: "CO-SPONSOR" },
  { name: "KV TECH MEDIA", tier: "DIGITAL MEDIA SPONSOR" },
];

export function formatPoints(amount: number): string {
  return `${Math.max(0, Math.round(amount)).toLocaleString("en-IN")} PT.`;
}

export function formatShortPoints(amount: number): string {
  if (amount >= 100000) {
    return `${(amount / 100000).toFixed(2)}L PT.`;
  }
  return formatPoints(amount);
}

class WebAudioSounds {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private getCtx(): AudioContext | null {
    if (!this.enabled || typeof window === "undefined") return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  playBid() {
    const ctx = this.getCtx();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "sine";
      osc.frequency.setValueAtTime(800, t);
      osc.frequency.exponentialRampToValueAtTime(1200, t + 0.12);
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.start(t);
      osc.stop(t + 0.12);
    } catch {
      // ignore audio context errors
    }
  }

  playSold() {
    const ctx = this.getCtx();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "triangle";
      osc.frequency.setValueAtTime(160, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.25);
      gain.gain.setValueAtTime(0.6, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.start(t);
      osc.stop(t + 0.25);

      const chime = ctx.createOscillator();
      const chimeGain = ctx.createGain();
      chime.connect(chimeGain);
      chimeGain.connect(ctx.destination);
      chime.type = "sine";
      chime.frequency.setValueAtTime(587.33, t + 0.08);
      chime.frequency.setValueAtTime(880, t + 0.18);
      chimeGain.gain.setValueAtTime(0.22, t + 0.08);
      chimeGain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      chime.start(t + 0.08);
      chime.stop(t + 0.55);
    } catch {
      // ignore
    }
  }

  playUnsold() {
    const ctx = this.getCtx();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(320, t);
      osc.frequency.exponentialRampToValueAtTime(110, t + 0.35);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.start(t);
      osc.stop(t + 0.35);
    } catch {
      // ignore
    }
  }
}

export const simulatorSfx = new WebAudioSounds();
