import { useAccount, useChainId } from "wagmi";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { hederaTestnet, isConfigured } from "../lib/chain";
import { WalletConnect } from "@/components/WalletConnect";
import { MemberPanel } from "@/components/MemberPanel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

function Notice({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{body}</p>
        {action}
      </CardContent>
    </Card>
  );
}

export default function Me() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();

  if (!isConfigured) {
    return (
      <Notice
        title="Live mode required"
        body="The console is running on simulated data. Connect your wallet after the pool is deployed and VITE_POOL_ADDRESS is set. Nothing here touches your wallet."
        action={
          <Button asChild>
            <Link to="/demo">
              Run the simulated demo <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        }
      />
    );
  }

  if (!isConnected) {
    return (
      <Notice
        title="Connect your wallet"
        body="Connect a Hedera-compatible wallet to see your position, join the pool, contribute, bid, and borrow. The site never sees your keys — you sign in your own wallet."
        action={<WalletConnect />}
      />
    );
  }

  if (chainId !== hederaTestnet.id) {
    return (
      <Notice
        title="Switch to Hedera testnet"
        body="Your wallet is connected on a different network. Switch to Hedera testnet (chain id 296) to interact with the pool."
        action={<WalletConnect />}
      />
    );
  }

  return <MemberPanel address={address!} />;
}
