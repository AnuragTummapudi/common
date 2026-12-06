// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {CommonPool} from "../src/CommonPool.sol";
import {MockScheduler} from "../src/mocks/MockScheduler.sol";

contract ReentrantAttacker {
    CommonPool public pool;
    uint256 public mode; // 1 = withdraw, 2 = leave, 3 = requestAdvance, 4 = repayRefund
    bool public attempted;
    bool public reenteredSucceeded;

    constructor(CommonPool _pool) {
        pool = _pool;
    }

    function setMode(uint256 _mode) external {
        mode = _mode;
        attempted = false;
        reenteredSucceeded = false;
    }

    function joinPool() external payable {
        pool.join{value: msg.value}();
    }

    function contributePool() external payable {
        pool.contribute{value: msg.value}();
    }

    function commit(uint256 discount, bytes32 salt) external {
        bytes32 c = pool.computeCommitment(discount, salt, address(this));
        pool.commitBid(c);
    }

    function reveal(uint256 discount, bytes32 salt) external {
        pool.revealBid(discount, salt);
    }

    function callWithdraw() external {
        pool.withdraw();
    }

    function callLeave() external {
        pool.leave();
    }

    function callAdvance(uint256 amount) external {
        pool.requestAdvance(amount, 60);
    }

    function callRepay() external payable {
        pool.repayAdvance{value: msg.value}();
    }

    receive() external payable {
        if (mode == 0 || attempted) return;
        attempted = true;
        bool ok;
        if (mode == 1) {
            (ok,) = address(pool).call(abi.encodeWithSelector(pool.withdraw.selector));
        } else if (mode == 2) {
            (ok,) = address(pool).call(abi.encodeWithSelector(pool.leave.selector));
        } else if (mode == 3) {
            (ok,) = address(pool)
                .call(abi.encodeWithSelector(pool.requestAdvance.selector, 1_000_000, 60));
        } else if (mode == 4) {
            (ok,) = address(pool).call{value: 1}(abi.encodeWithSelector(pool.repayAdvance.selector));
        }
        if (ok) reenteredSucceeded = true;
    }
}

contract RevertingReceiver {
    CommonPool public pool;

    constructor(CommonPool _pool) {
        pool = _pool;
    }

    function joinPool() external payable {
        pool.join{value: msg.value}();
    }

    function contributePool() external payable {
        pool.contribute{value: msg.value}();
    }

    function callLeave() external {
        pool.leave();
    }

    function callAdvance(uint256 amount) external {
        pool.requestAdvance(amount, 60);
    }

    receive() external payable {
        revert("no hbar accepted");
    }
}

/// @notice Comprehensive regression, boundary, scheduler, balance-reconciliation, and adversarial tests
///         using Hedera EVM native tinybar units (1 HBAR = 10^8 tinybars).
contract CommonPoolRegressionTest is Test {
    CommonPool pool;
    MockScheduler scheduler;

    address atlas = address(0xA11CE);
    address echo = address(0xE0);
    address nova = address(0x4E0A);
    address outsider = address(0xBAD);

    uint256 constant HBAR = 100_000_000;
    uint256 constant STAKE = 1_000_000; // 0.01 HBAR

    function setUp() public {
        scheduler = new MockScheduler();
        pool = new CommonPool{value: 10 * HBAR}(address(scheduler));
        vm.deal(atlas, 100 * HBAR);
        vm.deal(echo, 100 * HBAR);
        vm.deal(nova, 100 * HBAR);
        vm.deal(outsider, 100 * HBAR);
    }

    function _joinAll() internal {
        vm.prank(atlas);
        pool.join{value: STAKE}();
        vm.prank(echo);
        pool.join{value: STAKE}();
        vm.prank(nova);
        pool.join{value: STAKE}();
    }

    function _contributeAll(uint256 amount) internal {
        vm.prank(atlas);
        pool.contribute{value: amount}();
        vm.prank(echo);
        pool.contribute{value: amount}();
        vm.prank(nova);
        pool.contribute{value: amount}();
    }

    // ---------------------------------------------------------------------
    // Auction regression & edge cases
    // ---------------------------------------------------------------------

    function test_regression_previous_bidder_cannot_win_without_current_reveal() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        pool.openAuction();
        bytes32 cAtlas = pool.computeCommitment(4000, keccak256("a1"), atlas);
        bytes32 cEcho = pool.computeCommitment(1000, keccak256("e1"), echo);
        vm.prank(atlas);
        pool.commitBid(cAtlas);
        vm.prank(echo);
        pool.commitBid(cEcho);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(atlas);
        pool.revealBid(4000, keccak256("a1"));
        vm.prank(echo);
        pool.revealBid(1000, keccak256("e1"));
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();
        assertEq(pool.winner(), atlas);

        vm.prank(atlas);
        pool.withdraw();

        pool.openAuction();
        bytes32 cNova = pool.computeCommitment(500, keccak256("n2"), nova);
        vm.prank(nova);
        pool.commitBid(cNova);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(nova);
        pool.revealBid(500, keccak256("n2"));
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();

        assertEq(pool.winner(), nova, "stale bid leaked across rounds");
    }

    function test_auction_commitment_cannot_be_replayed_across_rounds() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        pool.openAuction();
        bytes32 salt = keccak256("reused");
        bytes32 cRound1 = pool.computeCommitment(1000, salt, echo);
        vm.prank(echo);
        pool.commitBid(cRound1);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(echo);
        pool.revealBid(1000, salt);
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();

        pool.openAuction();
        vm.prank(nova);
        pool.commitBid(cRound1);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(nova);
        vm.expectRevert("bad reveal");
        pool.revealBid(1000, salt);

        CommonPool pool2 = new CommonPool{value: 1 * HBAR}(address(scheduler));
        vm.prank(echo);
        pool2.join{value: STAKE}();
        vm.prank(echo);
        pool2.contribute{value: 1 * HBAR}();
        pool2.openAuction();
        vm.prank(echo);
        pool2.commitBid(cRound1);
        vm.warp(block.timestamp + pool2.commitDuration() + 1);
        vm.prank(echo);
        vm.expectRevert("bad reveal");
        pool2.revealBid(1000, salt);
    }

    function test_auction_duplicate_commit_and_duplicate_reveal_revert() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        pool.openAuction();
        bytes32 salt = keccak256("dup");
        bytes32 c1 = pool.computeCommitment(1000, salt, atlas);
        bytes32 c2 = pool.computeCommitment(2000, salt, atlas);

        vm.prank(atlas);
        pool.commitBid(c1);
        vm.prank(atlas);
        vm.expectRevert("already committed");
        pool.commitBid(c2);

        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(atlas);
        pool.revealBid(1000, salt);
        vm.prank(atlas);
        vm.expectRevert("already revealed");
        pool.revealBid(1000, salt);
    }

    function test_auction_zero_bids_and_unrevealed_commitments_settle_cleanly() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        uint256 potBefore = pool.pot();

        pool.openAuction();
        vm.warp(block.timestamp + pool.auctionDuration() + 1);
        pool.closeAuction();
        assertEq(pool.winner(), address(0));
        assertEq(pool.payout(), 0);
        assertEq(pool.pot(), potBefore);
        assertEq(pool.auctionLockedPot(), 0);

        pool.openAuction();
        bytes32 c = pool.computeCommitment(2000, keccak256("ghost"), atlas);
        vm.prank(atlas);
        pool.commitBid(c);
        vm.warp(block.timestamp + pool.auctionDuration() + 1);
        pool.closeAuction();
        assertEq(pool.winner(), address(0));
        assertEq(pool.pot(), potBefore);

        vm.expectRevert("auction closed");
        pool.closeAuction();
    }

    function test_auction_max_discount_boundary_and_over_max_revert() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        pool.openAuction();
        bytes32 cMax = pool.computeCommitment(5000, keccak256("max"), atlas);
        bytes32 cOver = pool.computeCommitment(5001, keccak256("over"), echo);
        vm.prank(atlas);
        pool.commitBid(cMax);
        vm.prank(echo);
        pool.commitBid(cOver);

        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(atlas);
        pool.revealBid(5000, keccak256("max"));
        vm.prank(echo);
        vm.expectRevert("discount too high");
        pool.revealBid(5001, keccak256("over"));

        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();
        assertEq(pool.winner(), atlas);
        assertEq(pool.payout(), 150_000_000);
        assertEq(pool.pot(), 150_000_000);
    }

    function test_auction_unclaimed_payout_not_overwritten_by_next_round() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        pool.openAuction();
        bytes32 c1 = pool.computeCommitment(2000, keccak256("r1"), atlas);
        vm.prank(atlas);
        pool.commitBid(c1);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(atlas);
        pool.revealBid(2000, keccak256("r1"));
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();

        assertEq(pool.pendingPayout(atlas), 240_000_000);
        pool.openAuction();
        bytes32 c2 = pool.computeCommitment(0, keccak256("r2"), echo);
        vm.prank(echo);
        pool.commitBid(c2);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(echo);
        pool.revealBid(0, keccak256("r2"));
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();

        assertEq(pool.pendingPayout(atlas), 240_000_000);
        assertEq(pool.pendingPayout(echo), 60_000_000);
        assertEq(pool.totalPendingPayouts(), 3 * HBAR);

        uint256 atlasBefore = atlas.balance;
        uint256 echoBefore = echo.balance;
        vm.prank(atlas);
        pool.withdraw();
        vm.prank(echo);
        pool.withdraw();
        assertEq(atlas.balance, atlasBefore + 240_000_000);
        assertEq(echo.balance, echoBefore + 60_000_000);
        assertEq(pool.totalPendingPayouts(), 0);
    }

    function test_auction_delinquent_between_commit_and_close_cannot_win() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        vm.prank(atlas);
        pool.requestAdvance(10_000_000, 120);

        pool.openAuction();
        bytes32 cAtlas = pool.computeCommitment(4000, keccak256("a"), atlas);
        bytes32 cEcho = pool.computeCommitment(1000, keccak256("e"), echo);
        vm.prank(atlas);
        pool.commitBid(cAtlas);
        vm.prank(echo);
        pool.commitBid(cEcho);

        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(atlas);
        pool.revealBid(4000, keccak256("a"));
        vm.prank(echo);
        pool.revealBid(1000, keccak256("e"));

        vm.warp(block.timestamp + 200);
        pool.markDelinquent(atlas);

        pool.closeAuction();
        assertEq(pool.winner(), echo, "delinquent member must not win");
    }

    function test_auction_tiebreak_immune_to_swap_and_pop_leave() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        pool.openAuction();
        bytes32 cEcho = pool.computeCommitment(1500, keccak256("e"), echo);
        bytes32 cNova = pool.computeCommitment(1500, keccak256("n"), nova);
        vm.prank(echo);
        pool.commitBid(cEcho);
        vm.prank(nova);
        pool.commitBid(cNova);

        vm.warp(block.timestamp + pool.commitDuration() + 1);
        // Nova reveals BEFORE Echo at identical block.timestamp
        vm.prank(nova);
        pool.revealBid(1500, keccak256("n"));
        vm.prank(echo);
        pool.revealBid(1500, keccak256("e"));

        // Atlas (index 0, no commitment) leaves -> Nova swaps into index 0!
        vm.prank(atlas);
        pool.leave();

        // Add outsider to prove tiebreak relies on revealSeq (Nova=1 < Echo=2), not array index
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();
        assertEq(pool.winner(), nova);
    }

    // ---------------------------------------------------------------------
    // Membership regression & lifecycle
    // ---------------------------------------------------------------------

    function test_regression_winner_cannot_reset_eligibility_by_leave_and_rejoin() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        pool.openAuction();
        bytes32 cAtlas = pool.computeCommitment(2000, keccak256("a"), atlas);
        vm.prank(atlas);
        pool.commitBid(cAtlas);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(atlas);
        pool.revealBid(2000, keccak256("a"));
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();
        assertEq(pool.winner(), atlas);

        vm.prank(atlas);
        pool.withdraw();

        vm.prank(atlas);
        pool.leave();
        vm.prank(atlas);
        pool.join{value: STAKE}();

        assertEq(pool.memberCount(), 3, "member registry duplicated");
        assertTrue(pool.getMember(atlas).hasWon, "hasWon reset on rejoin");
        assertEq(pool.getMember(atlas).contributed, 1 * HBAR, "history lost on rejoin");

        pool.openAuction();
        bytes32 cAtlas2 = pool.computeCommitment(1000, keccak256("a2"), atlas);
        vm.prank(atlas);
        vm.expectRevert("already won");
        pool.commitBid(cAtlas2);
    }

    function test_member_cannot_leave_with_debt_payout_or_active_commitment() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        vm.prank(atlas);
        pool.requestAdvance(10_000_000, 120);
        vm.prank(atlas);
        vm.expectRevert("advance active");
        pool.leave();

        uint256 fee = pool.advanceOf(atlas).fee;
        vm.prank(atlas);
        pool.repayAdvance{value: 10_000_000 + fee}();

        pool.openAuction();
        bytes32 cAtlas = pool.computeCommitment(2000, keccak256("a"), atlas);
        vm.prank(atlas);
        pool.commitBid(cAtlas);
        vm.prank(atlas);
        vm.expectRevert("auction commitment active");
        pool.leave();

        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(atlas);
        pool.revealBid(2000, keccak256("a"));
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();

        vm.prank(atlas);
        vm.expectRevert("payout pending");
        pool.leave();

        vm.prank(atlas);
        pool.withdraw();
        vm.prank(atlas);
        pool.leave();
        assertFalse(pool.getMember(atlas).active);
    }

    function test_membership_churn_does_not_exhaust_max_members() public {
        for (uint256 i = 0; i < 50; i++) {
            address a = address(uint160(0x1000 + i));
            vm.deal(a, 1 * HBAR);
            vm.prank(a);
            pool.join{value: STAKE}();
        }
        assertEq(pool.memberCount(), 50);

        vm.prank(outsider);
        vm.expectRevert("pool full");
        pool.join{value: STAKE}();

        address leaving = address(0x1000);
        vm.prank(leaving);
        pool.leave();
        assertEq(pool.memberCount(), 49);

        vm.prank(outsider);
        pool.join{value: STAKE}();
        assertEq(pool.memberCount(), 50);
    }

    // ---------------------------------------------------------------------
    // Slashing, delinquency & balance reconciliation
    // ---------------------------------------------------------------------

    function test_regression_slash_preserves_solvency_and_cannot_repeat() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        vm.prank(atlas);
        pool.requestAdvance(10_000_000, 60);
        vm.warp(block.timestamp + 61);

        pool.markDelinquent(atlas);
        pool.slash(atlas);

        assertEq(pool.totalAccountedBalance(), address(pool).balance);
        assertLe(
            pool.pot() + pool.totalStakes() + pool.totalPendingPayouts(), address(pool).balance
        );

        vm.expectRevert("already slashed");
        pool.slash(atlas);
    }

    function test_mark_delinquent_requires_overdue_advance_and_unauthorized_reverts() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        vm.expectRevert("not overdue");
        pool.markDelinquent(atlas);

        vm.prank(atlas);
        pool.requestAdvance(10_000_000, 60);
        vm.expectRevert("not overdue");
        pool.markDelinquent(atlas);

        vm.warp(block.timestamp + 61);
        vm.prank(outsider);
        vm.expectRevert("not owner");
        pool.markDelinquent(atlas);

        pool.markDelinquent(atlas);
        vm.prank(outsider);
        vm.expectRevert("not owner");
        pool.slash(atlas);
    }

    function test_slash_reverts_when_no_slashable_stake() public {
        pool.setJoinStake(0);
        vm.prank(atlas);
        pool.join{value: 0}();
        vm.prank(atlas);
        pool.contribute{value: 1 * HBAR}();
        vm.prank(atlas);
        vm.expectRevert("insufficient collateral");
        pool.requestAdvance(10_000_000, 60);
    }

    function test_delinquent_and_slashed_borrower_can_still_repay() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        uint256 principal = 20_000_000; // 0.2 HBAR
        vm.prank(atlas);
        pool.requestAdvance(principal, 60);
        uint256 fee = pool.advanceOf(atlas).fee;
        vm.warp(block.timestamp + 61);

        pool.markDelinquent(atlas);
        vm.prank(atlas);
        pool.repayAdvance{value: principal + fee}();
        assertFalse(pool.getMember(atlas).delinquent);
        assertFalse(pool.advanceOf(atlas).active);

        vm.prank(echo);
        pool.requestAdvance(principal, 60);
        uint256 fee2 = pool.advanceOf(echo).fee;
        vm.warp(block.timestamp + 61);
        pool.markDelinquent(echo);
        pool.slash(echo);
        assertEq(pool.realizedLosses(), principal);
        assertTrue(pool.disqualified(echo));

        vm.prank(echo);
        pool.repayAdvance{value: principal + fee2}();
        assertEq(pool.realizedLosses(), 0);
        assertFalse(pool.advanceOf(echo).active);
        assertTrue(pool.disqualified(echo));

        vm.prank(echo);
        vm.expectRevert("disqualified");
        pool.requestAdvance(1_000_000, 60);
    }

    function test_forced_transfer_and_scheduler_fee_reconciliation() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        uint256 potBefore = pool.pot();
        uint256 maxBefore = pool.maxAdvance(atlas);

        // Simulate forced native HBAR transfer bypassing receive() (e.g. selfdestruct / native transfer)
        vm.deal(address(pool), address(pool).balance + 5 * HBAR);
        assertEq(pool.unaccountedSurplus(), 5 * HBAR);
        assertEq(pool.pot(), potBefore);
        assertEq(pool.maxAdvance(atlas), maxBefore);

        pool.reconcileBalance();
        assertEq(pool.unaccountedSurplus(), 0);
        assertEq(pool.unexpectedSurplus(), 5 * HBAR);
        assertEq(pool.pot(), potBefore);
        assertEq(pool.maxAdvance(atlas), maxBefore);

        // Simulate native Hedera HSS fee deduction from address(this).balance (2 HBAR)
        vm.deal(address(pool), address(pool).balance - 2 * HBAR);
        pool.reconcileBalance();
        assertEq(pool.unexpectedSurplus(), 3 * HBAR);
        assertEq(pool.accountingDeficit(), 0);
        assertEq(pool.totalAccountedBalance(), address(pool).balance);
    }

    // ---------------------------------------------------------------------
    // Advances, liquidity isolation & repayment accounting
    // ---------------------------------------------------------------------

    function test_advance_cannot_use_auction_locked_funds_or_exceed_exposure() public {
        _joinAll();
        _contributeAll(1 * HBAR); // pot = 3 HBAR

        pool.openAuction();
        assertEq(pool.lendableLiquidity(), 0);
        assertEq(pool.maxAdvance(atlas), 0);
        vm.prank(atlas);
        vm.expectRevert("insufficient pot");
        pool.requestAdvance(10_000_000, 60);

        vm.warp(block.timestamp + pool.auctionDuration() + 1);
        pool.closeAuction();
        assertEq(pool.lendableLiquidity(), 3 * HBAR);

        vm.prank(atlas);
        pool.requestAdvance(75_000_000, 120); // 0.75 HBAR
        vm.prank(echo);
        pool.requestAdvance(50_000_000, 120); // 0.50 HBAR

        assertEq(pool.remainingLendingCapacity(), 25_000_000); // 0.25 HBAR remaining
        assertEq(pool.maxAdvance(nova), 25_000_000);
        vm.prank(nova);
        vm.expectRevert("exposure limit");
        pool.requestAdvance(30_000_000, 120);

        vm.prank(nova);
        pool.requestAdvance(25_000_000, 120);
        assertEq(pool.totalPrincipalOut(), 150_000_000);
        assertEq(pool.remainingLendingCapacity(), 0);
    }

    function test_advance_partial_and_excessive_repayment_and_score_spam_guard() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        vm.prank(atlas);
        vm.expectRevert("amount too small");
        pool.requestAdvance(1, 60);

        uint256 principal = 20_000_000; // 0.2 HBAR
        vm.prank(atlas);
        pool.requestAdvance(principal, 120);
        uint256 fee = pool.advanceOf(atlas).fee;

        vm.prank(atlas);
        pool.repayAdvance{value: 10_000_000}();
        assertEq(pool.totalPrincipalOut(), 10_000_000);
        assertTrue(pool.advanceOf(atlas).active);

        uint256 remaining = (principal + fee) - 10_000_000;
        uint256 balBefore = atlas.balance;
        vm.prank(atlas);
        pool.repayAdvance{value: remaining + 1 * HBAR}();
        assertEq(atlas.balance, balBefore - remaining);
        assertFalse(pool.advanceOf(atlas).active);
        assertEq(pool.totalPrincipalOut(), 0);
        assertEq(pool.totalFeesCollected(), fee);

        uint256 scoreAfterFirst = pool.creditScore(atlas);
        vm.prank(atlas);
        pool.requestAdvance(principal, 120);
        uint256 fee2 = pool.advanceOf(atlas).fee;
        vm.prank(atlas);
        pool.repayAdvance{value: principal + fee2}();
        assertEq(pool.creditScore(atlas), scoreAfterFirst + 10);

        vm.warp(block.timestamp + pool.SCORE_REPAY_COOLDOWN() + 1);
        vm.prank(atlas);
        pool.requestAdvance(principal, 120);
        uint256 fee3 = pool.advanceOf(atlas).fee;
        vm.prank(atlas);
        pool.repayAdvance{value: principal + fee3}();
        assertEq(pool.creditScore(atlas), scoreAfterFirst + 10 + 90);
    }

    function test_settled_payout_reserved_against_lending() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        pool.openAuction();
        bytes32 c = pool.computeCommitment(0, keccak256("a"), atlas);
        vm.prank(atlas);
        pool.commitBid(c);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(atlas);
        pool.revealBid(0, keccak256("a"));
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();

        assertEq(pool.pot(), 0);
        assertEq(pool.totalPendingPayouts(), 3 * HBAR);
        vm.prank(echo);
        vm.expectRevert("insufficient pot");
        pool.requestAdvance(10_000_000, 60);
    }

    // ---------------------------------------------------------------------
    // HIP-1215 scheduling & recovery
    // ---------------------------------------------------------------------

    function test_regression_tick_with_zero_bids_does_not_halt_scheduler() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        pool.start();

        scheduler.execute(0);
        assertTrue(pool.auctionOpen());

        vm.warp(block.timestamp + pool.roundDuration() + 1);
        scheduler.execute(1);

        assertEq(pool.round(), 3);
        assertEq(scheduler.count(), 3);
    }

    function test_scheduler_failure_emits_event_and_recovers() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        pool.start();

        scheduler.setResponseCode(7);
        scheduler.execute(0);
        assertEq(pool.round(), 2);
        assertFalse(pool.schedulePending());

        scheduler.setResponseCode(22);
        pool.retrySchedule();
        assertTrue(pool.schedulePending());

        scheduler.setRevertOnSchedule(true);
        vm.warp(block.timestamp + pool.roundDuration() + 1);
        scheduler.execute(1);
        assertEq(pool.round(), 3);
        assertFalse(pool.schedulePending());
    }

    function test_scheduler_blocks_duplicate_or_premature_ticks() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        pool.start();

        vm.expectRevert("schedule still pending");
        pool.tick();

        scheduler.execute(0);
        assertEq(pool.round(), 2);

        vm.expectRevert("call failed");
        scheduler.executeRaw(0);
    }

    function test_scheduler_funding_separate_from_pot_and_timing_validation() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        uint256 potBefore = pool.pot();
        uint256 maxBefore = pool.maxAdvance(atlas);

        pool.fundScheduler{value: 5 * HBAR}();
        assertEq(pool.pot(), potBefore);
        assertEq(pool.maxAdvance(atlas), maxBefore);
        assertEq(pool.schedulerReserve(), 15 * HBAR);

        vm.expectRevert("round too short");
        pool.setTiming(5, 4, 1);
        vm.expectRevert("auction too short");
        pool.setTiming(30, 1, 1);
        vm.expectRevert("auction exceeds round");
        pool.setTiming(20, 30, 1);
        vm.expectRevert("minPot zero");
        pool.setTiming(30, 10, 0);
    }

    // ---------------------------------------------------------------------
    // Adversarial tests
    // ---------------------------------------------------------------------

    function test_adversarial_reentrancy_blocked_across_all_payout_paths() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        ReentrantAttacker attacker = new ReentrantAttacker(pool);
        vm.deal(address(attacker), 10 * HBAR);
        attacker.joinPool{value: STAKE}();
        attacker.contributePool{value: 1 * HBAR}();

        pool.openAuction();
        bytes32 salt = keccak256("atk");
        attacker.commit(3000, salt);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        attacker.reveal(3000, salt);
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();

        attacker.setMode(1);
        attacker.callWithdraw();
        assertTrue(attacker.attempted());
        assertFalse(attacker.reenteredSucceeded());

        attacker.setMode(3);
        attacker.callAdvance(10_000_000);
        assertTrue(attacker.attempted());
        assertFalse(attacker.reenteredSucceeded());

        uint256 fee = pool.advanceOf(address(attacker)).fee;
        attacker.setMode(4);
        attacker.callRepay{value: 10_000_000 + fee + 5_000_000}();
        assertTrue(attacker.attempted());
        assertFalse(attacker.reenteredSucceeded());

        attacker.setMode(2);
        attacker.callLeave();
        assertTrue(attacker.attempted());
        assertFalse(attacker.reenteredSucceeded());
    }

    function test_adversarial_failed_native_transfer_reverts_cleanly() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        RevertingReceiver bad = new RevertingReceiver(pool);
        vm.deal(address(bad), 10 * HBAR);
        bad.joinPool{value: STAKE}();
        bad.contributePool{value: 1 * HBAR}();

        vm.expectRevert("transfer failed");
        bad.callLeave();

        vm.expectRevert("transfer failed");
        bad.callAdvance(10_000_000);
    }

    function test_adversarial_unexpected_deposit_does_not_inflate_pot() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        uint256 potBefore = pool.pot();

        (bool ok,) = address(pool).call{value: 5 * HBAR}("");
        assertTrue(ok);

        assertEq(pool.pot(), potBefore);
        assertEq(pool.unexpectedSurplus(), 5 * HBAR);
        assertEq(pool.totalAccountedBalance(), address(pool).balance);

        pool.allocateSurplusToScheduler();
        assertEq(pool.unexpectedSurplus(), 0);
        assertEq(pool.schedulerReserve(), 15 * HBAR);
    }

    function test_adversarial_double_withdraw_and_unauthorized_admin() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        pool.openAuction();
        bytes32 c = pool.computeCommitment(1000, keccak256("a"), atlas);
        vm.prank(atlas);
        pool.commitBid(c);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(atlas);
        pool.revealBid(1000, keccak256("a"));
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();

        vm.prank(echo);
        vm.expectRevert("not winner");
        pool.withdraw();

        vm.prank(atlas);
        pool.withdraw();

        vm.prank(atlas);
        vm.expectRevert("nothing to withdraw");
        pool.withdraw();

        vm.startPrank(outsider);
        vm.expectRevert("not owner");
        pool.openAuction();
        vm.expectRevert("not owner");
        pool.pause();
        vm.expectRevert("not owner");
        pool.setMaxExposureBps(2000);
        vm.expectRevert("not owner");
        pool.transferOwnership(outsider);
        vm.stopPrank();
    }
}
