import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  BookOpen,
  Copy,
  ExternalLink,
  FlaskConical,
  Gavel,
  Home,
  Landmark,
  LayoutDashboard,
  ScrollText,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { poolAddress, topicId } from "../lib/chain";

const NAV = [
  { to: "/", label: "Home", icon: Home },
  { to: "/pool", label: "Overview", icon: LayoutDashboard },
  { to: "/agents", label: "Agents", icon: Users },
  { to: "/auction", label: "Auction", icon: Gavel },
  { to: "/credit", label: "Credit", icon: Landmark },
  { to: "/committee", label: "Committee", icon: ShieldCheck },
  { to: "/ledger", label: "Ledger", icon: ScrollText },
  { to: "/activity", label: "Activity", icon: Activity },
  { to: "/score", label: "Score", icon: ScrollText },
  { to: "/me", label: "My position", icon: Users },
  { to: "/demo", label: "Simulated demo", icon: FlaskConical },
  { to: "/how-it-works", label: "How it works", icon: BookOpen },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((value) => !value);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };

  const openExternal = (url: string) => {
    setOpen(false);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Clipboard unavailable");
    }
    setOpen(false);
  };

  return (
    <>
      <button type="button" className="command-trigger" onClick={() => setOpen(true)}>
        <Search className="h-3.5 w-3.5" />
        <span className="command-trigger-label">Search</span>
        <kbd className="command-kbd">⌘K</kbd>
      </button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Search pages and actions…" />
        <CommandList>
          <CommandEmpty>No results.</CommandEmpty>
          <CommandGroup heading="Navigate">
            {NAV.map((item) => (
              <CommandItem key={item.to} onSelect={() => go(item.to)}>
                <item.icon className="h-4 w-4" />
                {item.label}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Proof">
            <CommandItem
              onSelect={() => openExternal(`https://hashscan.io/testnet/contract/${poolAddress}`)}
            >
              <ExternalLink className="h-4 w-4" />
              Open contract on HashScan
              <CommandShortcut>↗</CommandShortcut>
            </CommandItem>
            {topicId && (
              <CommandItem onSelect={() => openExternal(`https://hashscan.io/testnet/topic/${topicId}`)}>
                <ExternalLink className="h-4 w-4" />
                Open audit topic
                <CommandShortcut>↗</CommandShortcut>
              </CommandItem>
            )}
            <CommandItem onSelect={() => copy(poolAddress, "Pool address")}>
              <Copy className="h-4 w-4" />
              Copy pool address
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
