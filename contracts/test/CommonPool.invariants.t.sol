// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {CommonPool} from "../src/CommonPool.sol";
import {MockScheduler} from "../src/mocks/MockScheduler.sol";

contract StatefulHandler is Test {
    CommonPool public pool;
    MockScheduler public scheduler;
    address[4] public actors;

    uint256 constant HBAR = 100_000_000;

    // Independent ghost accounting (tinybars)
    uint256 public ghostStakesDeposited;
    uint256 public ghostStakesReturned;
    uint256 public ghostStakesSlashed;

    uint256 public ghostPayoutsSettled;
    uint256 public ghostPayoutsWithdrawn;

    uint256 public ghostPrincipalLent;
    uint256 public ghostPrincipalRepaid;

    mapping(uint256 => bool) public ghostSettledAuction;
    mapping(address => bool) public ghostSlashed;
    mapping(uint256 => mapping(address => bytes32)) public ghostSalts;
    mapping(uint256 => mapping(address => uint256)) public ghostDiscounts;

    uint256 public executedTicks;

    constructor(CommonPool _pool, MockScheduler _scheduler) {
        pool = _pool;
        scheduler = _scheduler;
        actors = [address(0xA11CE), address(0xE0), address(0x4E0A), address(0xBEEF)];
        for (uint256 i = 0; i < actors.length; i++) {
            vm.deal(actors[i], 100 * HBAR);
        }
    }

    function join(uint256 i) public {
        address a = actors[i % actors.length];
        if (pool.getMember(a).active || pool.disqualified(a) || pool.getMember(a).delinquent) {
            return;
        }
        if (pool.memberCount() >= pool.MAX_MEMBERS()) return;
        uint256 stake = pool.joinStake();
        vm.deal(a, stake + 1 * HBAR);
        vm.prank(a);
        pool.join{value: stake}();
        ghostStakesDeposited += stake;
    }

    function leave(uint256 i) public {
        address a = actors[i % actors.length];
        if (!pool.getMember(a).active) return;
        if (pool.advanceOf(a).active || pool.getMember(a).delinquent) return;
        if (pool.pendingPayout(a) > 0) return;
        if (pool.auctionOpen() && pool.commitments(a) != bytes32(0)) return;
        uint256 stake = pool.stakeOf(a);
        vm.prank(a);
        pool.leave();
        ghostStakesReturned += stake;
    }

    function contribute(uint256 i, uint64 amount) public {
        address a = actors[i % actors.length];
        if (!pool.getMember(a).active || pool.getMember(a).delinquent || pool.disqualified(a)) {
            return;
        }
        amount = uint64(bound(amount, 100_000, 1 * HBAR)); // 0.001 .. 1 HBAR
        vm.deal(a, uint256(amount) + 1 * HBAR);
        vm.prank(a);
        pool.contribute{value: amount}();
    }

    function openAuction() public {
        if (pool.auctionOpen() || pool.paused() || pool.pot() < pool.minPot()) return;
        pool.openAuction();
    }

    function commitBid(uint256 i, uint16 discount) public {
        if (!pool.auctionOpen() || block.timestamp >= pool.commitEndsAt()) return;
        address a = actors[i % actors.length];
        if (!pool.getMember(a).active || pool.getMember(a).hasWon || pool.getMember(a).delinquent) {
            return;
        }
        if (pool.disqualified(a)) return;
        CommonPool.Advance memory adv = pool.advanceOf(a);
        if (adv.active && block.timestamp > adv.dueAt) return;
        if (pool.commitments(a) != bytes32(0)) return;

        discount = uint16(bound(discount, 0, 5000));
        uint256 aid = pool.auctionId();
        bytes32 salt = keccak256(abi.encode(a, aid, discount));
        bytes32 commitment = pool.computeCommitment(discount, salt, a);

        ghostSalts[aid][a] = salt;
        ghostDiscounts[aid][a] = discount;

        vm.prank(a);
        pool.commitBid(commitment);
    }

    function revealBid(uint256 i) public {
        if (!pool.auctionOpen()) return;
        if (block.timestamp < pool.commitEndsAt() || block.timestamp >= pool.revealEndsAt()) {
            return;
        }
        address a = actors[i % actors.length];
        if (!pool.getMember(a).active || pool.getMember(a).hasWon || pool.getMember(a).delinquent) {
            return;
        }
        if (pool.disqualified(a)) return;
        CommonPool.Advance memory adv = pool.advanceOf(a);
        if (adv.active && block.timestamp > adv.dueAt) return;
        if (pool.commitments(a) == bytes32(0) || pool.revealed(a)) return;

        uint256 aid = pool.auctionId();
        vm.prank(a);
        pool.revealBid(ghostDiscounts[aid][a], ghostSalts[aid][a]);
    }

    function closeAuction() public {
        if (!pool.auctionOpen() || block.timestamp < pool.revealEndsAt()) return;
        uint256 aid = pool.auctionId();
        assertFalse(ghostSettledAuction[aid], "auction settled twice");
        pool.closeAuction();
        ghostSettledAuction[aid] = true;
        ghostPayoutsSettled += pool.payout();
    }

    function withdraw(uint256 i) public {
        address a = actors[i % actors.length];
        uint256 p = pool.pendingPayout(a);
        if (p == 0) return;
        vm.prank(a);
        pool.withdraw();
        ghostPayoutsWithdrawn += p;
    }

    function advance(uint256 i, uint64 amount) public {
        address a = actors[i % actors.length];
        uint256 limit = pool.maxAdvance(a);
        uint256 minAmt = pool.minAdvanceAmount();
        if (limit < minAmt) return;
        amount = uint64(bound(amount, minAmt, limit));
        vm.prank(a);
        pool.requestAdvance(amount, 60);
        ghostPrincipalLent += amount;
    }

    function repay(uint256 i, uint64 amount) public {
        address a = actors[i % actors.length];
        CommonPool.Advance memory adv = pool.advanceOf(a);
        if (!adv.active) return;

        uint256 totalOwed = adv.principal + adv.fee;
        uint256 remaining = totalOwed - adv.repaid;
        uint256 pay = uint256(bound(amount, 1, remaining + 5_000_000));
        uint256 applied = pay > remaining ? remaining : pay;

        uint256 principalRem = adv.principal - pool.advancePrincipalRepaid(a);
        uint256 toPrincipal = applied < principalRem ? applied : principalRem;

        vm.deal(a, pay + 1 * HBAR);
        vm.prank(a);
        pool.repayAdvance{value: pay}();
        ghostPrincipalRepaid += toPrincipal;
    }

    function markDelinquentAndSlash(uint256 i) public {
        address a = actors[i % actors.length];
        if (!pool.getMember(a).active) return;
        CommonPool.Advance memory adv = pool.advanceOf(a);
        if (!adv.active || block.timestamp <= adv.dueAt) return;

        if (!pool.getMember(a).delinquent) {
            pool.markDelinquent(a);
        }
        uint256 stake = pool.stakeOf(a);
        if (!pool.slashed(a) && stake > 0) {
            assertFalse(ghostSlashed[a], "slashed twice");
            pool.slash(a);
            ghostSlashed[a] = true;
            ghostStakesSlashed += stake;
        }
    }

    function warpTime(uint32 delta) public {
        uint256 step = bound(delta, 1, 120);
        vm.warp(block.timestamp + step);
    }

    function executeScheduledTick() public {
        if (executedTicks >= scheduler.count()) return;
        uint256 aid = pool.auctionId();
        bool wasOpen = pool.auctionOpen();
        uint256 revealEnd = pool.revealEndsAt();

        scheduler.execute(executedTicks);
        executedTicks += 1;

        if (wasOpen && block.timestamp >= revealEnd && !ghostSettledAuction[aid]) {
            ghostSettledAuction[aid] = true;
            ghostPayoutsSettled += pool.payout();
        }
    }

    function directDeposit(uint64 amount) public {
        amount = uint64(bound(amount, 1, 10_000_000));
        vm.deal(address(this), uint256(amount) + 1 * HBAR);
        (bool ok,) = address(pool).call{value: amount}("");
        require(ok);
    }

    function expectedTotalStakes() external view returns (uint256) {
        return ghostStakesDeposited - ghostStakesReturned - ghostStakesSlashed;
    }

    function expectedPendingPayouts() external view returns (uint256) {
        return ghostPayoutsSettled - ghostPayoutsWithdrawn;
    }

    function expectedPrincipalOut() external view returns (uint256) {
        return ghostPrincipalLent - ghostPrincipalRepaid;
    }
}

contract CommonPoolInvariants is Test {
    CommonPool pool;
    MockScheduler scheduler;
    StatefulHandler handler;

    uint256 constant HBAR = 100_000_000;

    function setUp() public {
        scheduler = new MockScheduler();
        pool = new CommonPool{value: 5 * HBAR}(address(scheduler));
        pool.start();
        handler = new StatefulHandler(pool, scheduler);
        pool.transferOwnership(address(handler));
        vm.prank(address(handler));
        pool.acceptOwnership();
        targetContract(address(handler));
    }

    function invariant_exact_balance_reconciliation() public view {
        assertEq(address(pool).balance, pool.totalAccountedBalance());
        assertEq(
            pool.totalAccountedBalance(),
            pool.totalStakes() + pool.pot() + pool.totalPendingPayouts() + pool.schedulerReserve()
                + pool.unexpectedSurplus()
        );
    }

    function invariant_stakes_solvent() public view {
        assertEq(pool.totalStakes(), handler.expectedTotalStakes());
        assertGe(address(pool).balance, pool.totalStakes());
    }

    function invariant_payouts_solvent() public view {
        assertEq(pool.totalPendingPayouts(), handler.expectedPendingPayouts());
        assertGe(address(pool).balance, pool.totalStakes() + pool.totalPendingPayouts());
    }

    function invariant_no_double_allocation() public view {
        assertLe(pool.auctionLockedPot(), pool.pot());
        assertEq(pool.totalPrincipalOut(), handler.expectedPrincipalOut());
        assertGe(
            address(pool).balance, pool.totalStakes() + pool.pot() + pool.totalPendingPayouts()
        );
    }

    function invariant_score_bounded() public view {
        for (uint256 i = 0; i < 4; i++) {
            uint256 s = pool.creditScore(handler.actors(i));
            assertLe(s, 850);
            CommonPool.Member memory m = pool.getMember(handler.actors(i));
            CommonPool.Advance memory adv = pool.advanceOf(handler.actors(i));
            if (
                m.active && !m.delinquent && !pool.disqualified(handler.actors(i))
                    && !(adv.active && block.timestamp > adv.dueAt)
            ) {
                assertGe(s, 300);
            }
        }
    }

    function invariant_registry_unique_and_bounded() public view {
        address[] memory list = pool.getMembers();
        assertLe(list.length, pool.MAX_MEMBERS());
        assertEq(list.length, pool.memberCount());
        for (uint256 i = 0; i < list.length; i++) {
            assertTrue(pool.getMember(list[i]).active);
            for (uint256 j = i + 1; j < list.length; j++) {
                assertTrue(list[i] != list[j], "duplicate member in registry");
            }
        }
    }

    function invariant_exposure_enforced() public view {
        uint256 equity = pool.pot() + pool.totalPrincipalOut();
        uint256 cap = (equity * pool.maxExposureBps()) / pool.BPS();
        if (pool.totalPrincipalOut() > cap) {
            assertEq(pool.remainingLendingCapacity(), 0);
        }
    }
}
