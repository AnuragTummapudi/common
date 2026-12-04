import { BrowserRouter, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import { CommonProvider } from "./lib/useCommon";
import Dashboard from "./pages/Dashboard";
import Agents from "./pages/Agents";
import AgentDetail from "./pages/AgentDetail";
import Auction from "./pages/Auction";
import Credit from "./pages/Credit";
import Activity from "./pages/Activity";
import HowItWorks from "./pages/HowItWorks";
import Simulate from "./pages/Simulate";
import Score from "./pages/Score";
import Ledger from "./pages/Ledger";
import Committee from "./pages/Committee";

export default function App() {
  return (
    <CommonProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="score" element={<Score />} />
            <Route path="agents" element={<Agents />} />
            <Route path="agents/:name" element={<AgentDetail />} />
            <Route path="auction" element={<Auction />} />
            <Route path="credit" element={<Credit />} />
            <Route path="committee" element={<Committee />} />
            <Route path="ledger" element={<Ledger />} />
            <Route path="activity" element={<Activity />} />
            <Route path="how-it-works" element={<HowItWorks />} />
            <Route path="simulate" element={<Simulate />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </CommonProvider>
  );
}
