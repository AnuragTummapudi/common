// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {CommonPool} from "../src/CommonPool.sol";
import {MockScheduler} from "../src/mocks/MockScheduler.sol";

/// @notice Unit and fuzz tests modeling Hedera EVM native tinybar accounting (1 HBAR = 10^8 tinybars).
///         In Foundry local EVM, vm.deal and {value: x} inject raw EVM units directly, matching
///         Hedera EVM internal tinybar semantics (whereas JSON-RPC relays scale tx.value by 10^10).
contract CommonPoolTest is Test {
    CommonPool pool;
    MockScheduler scheduler;

    address owner = address(this);
    address atlas = address(0xA11CE);
    address echo = address(0xE0);
    address nova = address(0x4E0A);

    uint256 constant HBAR = 100_000_000; // 1 HBAR = 10^8 tinybars
    uint256 constant STAKE = 1_000_000; // 0.01 HBAR in tinybars
    bytes32 constant SALT_A = keccak256("atlas");
    bytes32 constant SALT_E = keccak256("echo");
    bytes32 constant SALT_N = keccak256("nova");

    function setUp() public {
        scheduler = new MockScheduler();
        pool = new CommonPool(address(scheduler));
        vm.deal(atlas, 100 * HBAR);
        vm.deal(echo, 100 * HBAR);
        vm.deal(nova, 100 * HBAR);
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

    function _commitment(address member, uint256 discount, bytes32 salt)
        internal
        view
        returns (bytes32)
    {
        return pool.computeCommitment(discount, salt, member);
    }

    function _commit(address member, uint256 discount, bytes32 salt) internal {
        bytes32 commitment = _commitment(member, discount, salt);
        vm.prank(member);
        pool.commitBid(commitment);
    }

    function _reveal(address member, uint256 discount, bytes32 salt) internal {
        vm.prank(member);
        pool.revealBid(discount, salt);
    }

    function _runAuction(uint256 dAtlas, uint256 dEcho, uint256 dNova) internal {
        pool.openAuction();
        _commit(atlas, dAtlas, SALT_A);
        _commit(echo, dEcho, SALT_E);
        _commit(nova, dNova, SALT_N);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        _reveal(atlas, dAtlas, SALT_A);
        _reveal(echo, dEcho, SALT_E);
        _reveal(nova, dNova, SALT_N);
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();
    }

    // ── Membership ─────────────────────────────────────────────────

    function test_join() public {
        _joinAll();
        assertEq(pool.memberCount(), 3);
        assertTrue(pool.getMember(atlas).active);
        assertEq(pool.stakeOf(atlas), STAKE);
        assertEq(pool.totalStakes(), 3 * STAKE);
    }

    function test_join_twice_reverts() public {
        vm.prank(atlas);
        pool.join{value: STAKE}();
        vm.prank(atlas);
        vm.expectRevert("already member");
        pool.join{value: STAKE}();
    }

    function test_join_requires_stake() public {
        vm.prank(atlas);
        vm.expectRevert("stake too low");
        pool.join{value: 0}();
    }

    function test_join_requires_approval_when_closed() public {
        pool.setOpenJoin(false);
        vm.prank(atlas);
        vm.expectRevert("not approved");
        pool.join{value: STAKE}();

        pool.approve(atlas);
        vm.prank(atlas);
        pool.join{value: STAKE}();
        assertTrue(pool.getMember(atlas).active);
    }

    function test_pause_blocks_new_risk() public {
        _joinAll();
        pool.pause();

        vm.prank(atlas);
        vm.expectRevert("paused");
        pool.contribute{value: 1 * HBAR}();

        pool.unpause();
        vm.prank(atlas);
        pool.contribute{value: 1 * HBAR}();
        assertEq(pool.pot(), 1 * HBAR);
    }

    function test_advance_requires_collateral() public {
        pool.setJoinStake(100);
        vm.prank(atlas);
        pool.join{value: 100}();
        vm.prank(echo);
        pool.join{value: 100}();
        vm.prank(nova);
        pool.join{value: 100}();
        _contributeAll(1 * HBAR);

        vm.prank(atlas);
        vm.expectRevert("insufficient collateral");
        pool.requestAdvance(100_000, 3600); // 0.001 HBAR > 100 * 100
    }

    function test_leave_returns_stake() public {
        vm.prank(atlas);
        pool.join{value: STAKE}();
        uint256 before = atlas.balance;
        vm.prank(atlas);
        pool.leave();
        assertEq(atlas.balance, before + STAKE);
        assertFalse(pool.getMember(atlas).active);
        assertEq(pool.totalStakes(), 0);
    }

    // ── Contributions ──────────────────────────────────────────────

    function test_contribute() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        assertEq(pool.pot(), 3 * HBAR);
        assertEq(pool.getMember(atlas).contributed, 1 * HBAR);
    }

    function test_non_member_cannot_contribute() public {
        vm.prank(atlas);
        vm.expectRevert("not member");
        pool.contribute{value: 1 * HBAR}();
    }

    // ── Commit-reveal auction ──────────────────────────────────────

    function test_auction_picks_highest_discount() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        _runAuction(1000, 2000, 1500);

        assertEq(pool.winner(), echo);
        assertEq(pool.discountBps(), 2000);
        assertEq(pool.payout(), 240_000_000); // 2.4 HBAR
        assertEq(pool.pot(), 60_000_000); // 0.6 HBAR
    }

    function test_tie_goes_to_earliest_reveal() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        pool.openAuction();
        _commit(atlas, 1000, SALT_A);
        _commit(echo, 1000, SALT_E);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        _reveal(atlas, 1000, SALT_A);
        vm.warp(block.timestamp + 5);
        _reveal(echo, 1000, SALT_E);
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();

        assertEq(pool.winner(), atlas);
    }

    function test_unrevealed_commitment_does_not_win() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        pool.openAuction();
        _commit(atlas, 5000, SALT_A); // highest, never revealed
        _commit(echo, 1000, SALT_E);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        _reveal(echo, 1000, SALT_E);
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();

        assertEq(pool.winner(), echo);
    }

    function test_reveal_with_wrong_salt_reverts() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        pool.openAuction();
        _commit(atlas, 1000, SALT_A);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        vm.prank(atlas);
        vm.expectRevert("bad reveal");
        pool.revealBid(1000, keccak256("wrong"));
    }

    function test_reveal_before_commit_ends_reverts() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        pool.openAuction();
        _commit(atlas, 1000, SALT_A);
        vm.prank(atlas);
        vm.expectRevert("commit ongoing");
        pool.revealBid(1000, SALT_A);
    }

    function test_close_before_reveal_ends_reverts() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        pool.openAuction();
        _commit(atlas, 1000, SALT_A);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        _reveal(atlas, 1000, SALT_A);
        vm.expectRevert("reveal ongoing");
        pool.closeAuction();
    }

    function test_commit_after_commit_window_reverts() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        pool.openAuction();
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        bytes32 commitment = _commitment(atlas, 1000, SALT_A);
        vm.prank(atlas);
        vm.expectRevert("commit ended");
        pool.commitBid(commitment);
    }

    function test_winner_cannot_bid_again() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        _runAuction(1000, 2000, 1500); // echo wins

        vm.prank(echo);
        pool.withdraw();

        pool.openAuction();
        bytes32 commitment = _commitment(echo, 500, SALT_E);
        vm.prank(echo);
        vm.expectRevert("already won");
        pool.commitBid(commitment);
    }

    function test_withdraw_only_by_winner() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        _runAuction(1000, 2000, 1500); // echo wins

        vm.prank(atlas);
        vm.expectRevert("not winner");
        pool.withdraw();

        uint256 before = echo.balance;
        vm.prank(echo);
        pool.withdraw();
        assertEq(echo.balance, before + 240_000_000);
    }

    function test_zero_discount_bid_is_valid() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        _runAuction(0, 0, 0);

        assertEq(pool.winner(), atlas);
        assertEq(pool.discountBps(), 0);
        assertEq(pool.payout(), 3 * HBAR);
    }

    function test_auction_requires_min_pot() public {
        _joinAll();
        vm.expectRevert("pot too small");
        pool.openAuction();
    }

    // ── Default handling ───────────────────────────────────────────

    function test_slash_delinquent() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        vm.prank(atlas);
        pool.requestAdvance(10_000_000, 60); // 0.1 HBAR
        vm.warp(block.timestamp + 61);

        pool.markDelinquent(atlas);
        uint256 potBefore = pool.pot();
        pool.slash(atlas);

        assertEq(pool.getMember(atlas).contributed, 50_000_000); // 0.5 HBAR
        assertEq(pool.stakeOf(atlas), 0);
        assertEq(pool.pot(), potBefore + STAKE);
        assertEq(pool.totalStakes(), 2 * STAKE);
        assertEq(pool.totalAccountedBalance(), address(pool).balance);
    }

    function test_slash_non_delinquent_reverts() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        vm.expectRevert("not delinquent");
        pool.slash(atlas);
    }

    // ── Scheduling ─────────────────────────────────────────────────

    function test_start_schedules_tick() public {
        _joinAll();
        pool.start();
        assertEq(scheduler.count(), 1);
        assertEq(pool.round(), 1);
    }

    function test_tick_advances_round_and_reschedules() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        pool.start();
        scheduler.execute(0);
        assertEq(pool.round(), 2);
        assertEq(scheduler.count(), 2);
    }

    function test_tick_unauthorized_reverts() public {
        _joinAll();
        pool.start();
        vm.prank(atlas);
        vm.expectRevert("not authorized");
        pool.tick();
    }

    function test_set_timing_only_owner() public {
        pool.setTiming(30, 10, 1);
        assertEq(pool.roundDuration(), 30);
        assertEq(pool.auctionDuration(), 10);
        assertEq(pool.commitDuration(), 5);
        assertEq(pool.revealDuration(), 5);
        assertEq(pool.minPot(), 1);

        vm.prank(atlas);
        vm.expectRevert("not owner");
        pool.setTiming(1, 1, 1);
    }

    // ── Advances ───────────────────────────────────────────────────

    function test_credit_score_baseline() public {
        _joinAll();
        assertEq(pool.creditScore(atlas), 300);
        _contributeAll(1 * HBAR);
        assertEq(pool.creditScore(atlas), 450);
    }

    function test_max_advance() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        assertEq(pool.maxAdvance(atlas), 75_000_000); // 0.75 HBAR
    }

    function test_advance_roundtrip() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        uint256 feeBps = pool.advanceFeeBps(atlas);
        uint256 before = atlas.balance;

        vm.prank(atlas);
        pool.requestAdvance(50_000_000, 3600); // 0.5 HBAR
        assertEq(atlas.balance, before + 50_000_000);

        uint256 fee = (50_000_000 * feeBps) / 10_000;
        vm.prank(atlas);
        pool.repayAdvance{value: 50_000_000 + fee}();

        assertEq(pool.getMember(atlas).repayments, 1);
        assertEq(pool.getMember(atlas).advancesTaken, 1);
        assertGt(pool.creditScore(atlas), 450);
        assertFalse(pool.advanceOf(atlas).active);
    }

    function test_advance_over_limit_reverts() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        vm.prank(atlas);
        vm.expectRevert("over limit");
        pool.requestAdvance(1 * HBAR, 3600);
    }

    function test_advance_twice_reverts() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        vm.prank(atlas);
        pool.requestAdvance(10_000_000, 3600);
        vm.prank(atlas);
        vm.expectRevert("advance active");
        pool.requestAdvance(10_000_000, 3600);
    }

    function test_fee_falls_as_score_rises() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        uint256 feeBefore = pool.advanceFeeBps(atlas);

        uint256 fee = (10_000_000 * feeBefore) / 10_000;
        vm.prank(atlas);
        pool.requestAdvance(10_000_000, 3600);
        vm.prank(atlas);
        pool.repayAdvance{value: 10_000_000 + fee}();

        assertLt(pool.advanceFeeBps(atlas), feeBefore);
    }

    function test_overdue_advance_lowers_score() public {
        _joinAll();
        _contributeAll(1 * HBAR);
        uint256 before = pool.creditScore(atlas);

        vm.prank(atlas);
        pool.requestAdvance(10_000_000, 60);
        vm.warp(block.timestamp + 61);

        assertLt(pool.creditScore(atlas), before);
    }

    function test_overdue_member_cannot_commit() public {
        _joinAll();
        _contributeAll(1 * HBAR);

        vm.prank(atlas);
        pool.requestAdvance(10_000_000, 60);
        vm.warp(block.timestamp + 61);

        pool.openAuction();
        bytes32 commitment = _commitment(atlas, 1000, SALT_A);
        vm.prank(atlas);
        vm.expectRevert("overdue advance");
        pool.commitBid(commitment);
    }

    // ── Fuzz ───────────────────────────────────────────────────────

    function testFuzz_discount_stays_in_pot(uint64 amount, uint16 discountBps) public {
        amount = uint64(bound(amount, 1_000_000, 10 * HBAR)); // 0.01 .. 10 HBAR
        discountBps = uint16(bound(discountBps, 0, 5000));

        _joinAll();
        _contributeAll(amount);
        uint256 potBefore = pool.pot();

        pool.openAuction();
        _commit(atlas, discountBps, SALT_A);
        vm.warp(block.timestamp + pool.commitDuration() + 1);
        _reveal(atlas, discountBps, SALT_A);
        vm.warp(block.timestamp + pool.revealDuration() + 1);
        pool.closeAuction();

        assertEq(pool.payout() + pool.pot(), potBefore);
    }

    function testFuzz_score_is_bounded(uint64 amount, uint8 repayments) public {
        amount = uint64(bound(amount, 6_000_000, 10 * HBAR)); // > 0.05 HBAR so score >= 450
        repayments = uint8(bound(repayments, 0, 10));

        _joinAll();
        _contributeAll(amount);
        uint256 minAdv = pool.minAdvanceAmount();
        for (uint256 i = 0; i < repayments; i++) {
            uint256 feeBps = pool.advanceFeeBps(atlas);
            uint256 fee = (minAdv * feeBps) / 10_000;
            vm.prank(atlas);
            pool.requestAdvance(minAdv, 60);
            vm.prank(atlas);
            pool.repayAdvance{value: minAdv + fee}();
        }

        uint256 score = pool.creditScore(atlas);
        assertGe(score, 300);
        assertLe(score, 850);
    }
}
