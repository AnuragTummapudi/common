import { useAccount, useChainId, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { LogOut, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { hederaTestnet, shortAddress } from "../lib/chain";

export function WalletConnect() {
  const { address, isConnected } = useAccount();
  const { connect, connectors } = useConnect();
  const { disconnect } = useDisconnect();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();
  const onHedera = chainId === hederaTestnet.id;

  if (!isConnected) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          const connector = connectors[0];
          if (!connector) {
            toast.error("No wallet detected. Install MetaMask and reload.");
            return;
          }
          connect(
            { connector },
            {
              onError: (error) =>
                toast.error(error.message.length > 120 ? "Wallet connection failed." : error.message),
            },
          );
        }}
      >
        <Wallet className="h-3.5 w-3.5" />
        Connect
      </Button>
    );
  }

  if (!onHedera) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          switchChain(
            { chainId: hederaTestnet.id },
            {
              onError: (error) =>
                toast.error(
                  error.message.includes("Unrecognized")
                    ? "Add the Hedera testnet network in your wallet, then try again."
                    : error.message,
                ),
            },
          )
        }
      >
        Switch to Hedera
      </Button>
    );
  }

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Badge variant="outline" className="max-w-[126px] truncate font-mono" title={address}>
        {shortAddress(address!)}
      </Badge>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        aria-label="Disconnect wallet"
        onClick={() => disconnect()}
      >
        <LogOut className="h-4 w-4" />
      </Button>
    </div>
  );
}
