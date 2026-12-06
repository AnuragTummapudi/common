import { BrowserRouter, Route, Routes } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import Layout from "./components/Layout";
import { WalletProvider } from "./lib/wallet";
import { CommonProvider } from "./lib/useCommon";
import Dashboard from "./pages/Dashboard";
import Agents from "./pages/Agents";
import AgentDetail from "./pages/AgentDetail";
import Auction from "./pages/Auction";
import Credit from "./pages/Credit";
import Activity from "./pages/Activity";
import HowItWorks from "./pages/HowItWorks";
import Score from "./pages/Score";
import Ledger from "./pages/Ledger";
import Committee from "./pages/Committee";
import Me from "./pages/Me";
import Landing from "./pages/Landing";
import Demo from "./pages/Demo";

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <WalletProvider>
        <CommonProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route element={<Layout />}>
              <Route path="pool" element={<Dashboard />} />
              <Route path="score" element={<Score />} />
              <Route path="agents" element={<Agents />} />
              <Route path="agents/:name" element={<AgentDetail />} />
              <Route path="auction" element={<Auction />} />
              <Route path="credit" element={<Credit />} />
              <Route path="committee" element={<Committee />} />
              <Route path="ledger" element={<Ledger />} />
              <Route path="activity" element={<Activity />} />
              <Route path="how-it-works" element={<HowItWorks />} />
              <Route path="me" element={<Me />} />
              <Route path="demo" element={<Demo />} />
              <Route path="*" element={<Landing />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </CommonProvider>
      </WalletProvider>
    </MotionConfig>
  );
}
