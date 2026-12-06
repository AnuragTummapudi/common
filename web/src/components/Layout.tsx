import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Activity,
  BookOpen,
  ExternalLink,
  FlaskConical,
  Gavel,
  Landmark,
  LayoutDashboard,
  Menu,
  ScrollText,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";
import { CommonMark, SponsorStrip } from "./Logo";
import { CommandPalette } from "./CommandPalette";
import { WalletConnect } from "./WalletConnect";
import { isConfigured, poolAddress, topicId } from "../lib/chain";
import { useCommon } from "../lib/useCommon";

const NAV = [
  {
    group: "Console",
    items: [
      { to: "/pool", label: "Overview", icon: LayoutDashboard, end: true },
      { to: "/agents", label: "Agents", icon: Users },
      { to: "/auction", label: "Auction", icon: Gavel },
      { to: "/credit", label: "Credit", icon: Landmark },
      { to: "/me", label: "My position", icon: Wallet },
    ],
  },
  {
    group: "System",
    items: [
      { to: "/committee", label: "Committee", icon: ShieldCheck },
      { to: "/ledger", label: "Ledger", icon: ScrollText },
      { to: "/activity", label: "Activity", icon: Activity },
    ],
  },
  {
    group: "Learn",
    items: [
      { to: "/how-it-works", label: "How it works", icon: BookOpen },
      { to: "/demo", label: "Simulated demo", icon: FlaskConical },
    ],
  },
];

const TITLES: Record<string, string> = {
  "/pool": "Overview",
  "/agents": "Agents",
  "/auction": "Auction",
  "/credit": "Credit",
  "/committee": "Committee",
  "/ledger": "Ledger",
  "/activity": "Activity",
  "/how-it-works": "How it works",
  "/me": "My position",
  "/demo": "Simulated demo",
  "/score": "Score",
};

function Sidebar() {
  return (
    <div className="side-inner">
      <NavLink to="/" className="side-brand">
        <span className="mark">
          <CommonMark size={20} />
        </span>
        <span className="wordmark">Common</span>
      </NavLink>

      <div className="side-network">
        <span className="side-dot" />
        Hedera testnet
      </div>

      <nav className="side-nav">
        {NAV.map((group) => (
          <div key={group.group}>
            <div className="side-nav-group">{group.group}</div>
            {group.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `side-nav-link ${isActive ? "active" : ""}`}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="side-proof">
        <Separator />
        {isConfigured ? (
          <>
            <a href={`https://hashscan.io/testnet/contract/${poolAddress}`} target="_blank" rel="noreferrer">
              <ExternalLink className="h-3.5 w-3.5" /> Contract
            </a>
            {topicId && (
              <a href={`https://hashscan.io/testnet/topic/${topicId}`} target="_blank" rel="noreferrer">
                <ExternalLink className="h-3.5 w-3.5" /> Audit topic
              </a>
            )}
          </>
        ) : (
          <p className="side-note">Demo mode — deploy to Hedera testnet for HashScan links.</p>
        )}
        <p className="side-note">Read-only console. No keys are held in the browser.</p>
      </div>
    </div>
  );
}

export default function Layout() {
  const { pool, error } = useCommon();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);

  const title = pathname.startsWith("/agents/") ? "Agent" : TITLES[pathname] ?? "Common";

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <Sidebar />
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-4">
              <Sidebar />
            </SheetContent>
          </Sheet>

          <span className="app-title min-w-0 truncate">{title}</span>
          <div className="app-spacer" />

          <CommandPalette />

          <WalletConnect />

          {!isConfigured ? (
            <>
              <Badge variant="warning" className="hidden sm:inline-flex">Demo mode</Badge>
              <Badge variant="outline" className="hidden md:inline-flex">
                Simulated round {pool?.round.toString() ?? "—"}
              </Badge>
            </>
          ) : pool?.auctionOpen ? (
            <Badge variant="success" className="hidden sm:inline-flex">Auction live</Badge>
          ) : (
            <Badge variant="outline" className="hidden sm:inline-flex">Round {pool?.round.toString() ?? "—"}</Badge>
          )}
          <Button variant="outline" size="sm" className="hidden sm:inline-flex" asChild>
            <NavLink to="/how-it-works">Docs</NavLink>
          </Button>
        </header>

        {error && <div className="error">RPC error: {error}</div>}

        <main className="app-content">
          <Outlet />
        </main>

        <footer className="app-footer">
          <SponsorStrip />
          <p className="side-note">Common · the credit layer for AI agents</p>
        </footer>
      </div>

      <Toaster position="bottom-right" />
    </div>
  );
}
