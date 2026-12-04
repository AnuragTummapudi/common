// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {CommonPool} from "../src/CommonPool.sol";
import {MockScheduler} from "../src/mocks/MockScheduler.sol";

contract CommonPoolTest is Test {
    CommonPool pool;
    MockScheduler scheduler;

    address owner = address(this);
    address atlas = address(0xA11CE);
    address echo = address(0xE0);
    address nova = address(0x4E0A);

    function setUp() public {
        scheduler = new MockScheduler();
        pool = new CommonPool(address(scheduler));
        vm.deal(atlas, 100 ether);
        vm.deal(echo, 100 ether);
        vm.deal(nova, 100 ether);
    }

    function _joinAll() internal {
        vm.prank(atlas);
        pool.join();
        vm.prank(echo);
        pool.join();
        vm.prank(nova);
        pool.join();
    }

    function _contributeAll(uint256 amount) internal {
        vm.prank(atlas);
        pool.contribute{value: amount}();
        vm.prank(echo);
        pool.contribute{value: amount}();
        vm.prank(nova);
        pool.contribute{value: amount}();
    }

    function test_join() public {
        _joinAll();
        assertEq(pool.memberCount(), 3);
        assertTrue(pool.getMember(atlas).active);
    }

    function test_join_twice_reverts() public {
        vm.prank(atlas);
        pool.join();
        vm.prank(atlas);
        vm.expectRevert("already member");
        pool.join();
    }

    function test_contribute() public {
        _joinAll();
        _contributeAll(1 ether);
        assertEq(pool.pot(), 3 ether);
        assertEq(pool.getMember(atlas).contributed, 1 ether);
    }

    function test_non_member_cannot_contribute() public {
        vm.prank(atlas);
        vm.expectRevert("not member");
        pool.contribute{value: 1 ether}();
    }

    function test_auction_picks_highest_discount() public {
        _joinAll();
        _contributeAll(1 ether); // pot = 3 ether

        pool.openAuction();

        vm.prank(atlas);
        pool.bid(1000); // 10%
        vm.prank(echo);
        pool.bid(2000); // 20%
        vm.prank(nova);
        pool.bid(1500); // 15%

        vm.warp(block.timestamp + pool.auctionDuration() + 1);
        pool.closeAuction();

        assertEq(pool.winner(), echo);
        assertEq(pool.discountBps(), 2000);
        // payout = 3 ether * 80% = 2.4 ether
        assertEq(pool.payout(), 2.4 ether);
        // discount stays in the pot: 0.6 ether
        assertEq(pool.pot(), 0.6 ether);
    }

    function test_tie_goes_to_earliest_bid() public {
        _joinAll();
        _contributeAll(1 ether);
        pool.openAuction();

        vm.prank(atlas);
        pool.bid(1000);
        vm.warp(block.timestamp + 5);
        vm.prank(echo);
        pool.bid(1000);

        vm.warp(block.timestamp + pool.auctionDuration());
        pool.closeAuction();

        assertEq(pool.winner(), atlas);
    }

    function test_winner_cannot_bid_again() public {
        _joinAll();
        _contributeAll(1 ether);
        pool.openAuction();

        vm.prank(atlas);
        pool.bid(1000);
        vm.warp(block.timestamp + pool.auctionDuration());
        pool.closeAuction();

        // atlas won; start a new auction after withdrawing
        vm.prank(atlas);
        pool.withdraw();

        pool.openAuction();
        vm.prank(atlas);
        vm.expectRevert("already won");
        pool.bid(500);
    }

    function test_withdraw_only_by_winner() public {
        _joinAll();
        _contributeAll(1 ether);
        pool.openAuction();
        vm.prank(atlas);
        pool.bid(1000);
        vm.warp(block.timestamp + pool.auctionDuration());
        pool.closeAuction();

        vm.prank(echo);
        vm.expectRevert("not winner");
        pool.withdraw();

        uint256 before = atlas.balance;
        vm.prank(atlas);
        pool.withdraw();
        assertEq(atlas.balance, before + 2.7 ether);
    }

    function test_slash_delinquent() public {
        _joinAll();
        _contributeAll(1 ether);

        pool.markDelinquent(atlas);
        uint256 potBefore = pool.pot();
        pool.slash(atlas);

        assertEq(pool.getMember(atlas).contributed, 0.5 ether);
        assertEq(pool.pot(), potBefore + 0.5 ether);
    }

    function test_slash_non_delinquent_reverts() public {
        _joinAll();
        _contributeAll(1 ether);
        vm.expectRevert("not delinquent");
        pool.slash(atlas);
    }

    function test_start_schedules_tick() public {
        _joinAll();
        pool.start();
        assertEq(scheduler.count(), 1);
        assertEq(pool.round(), 1);
    }

    function test_tick_advances_round_and_reschedules() public {
        _joinAll();
        _contributeAll(1 ether);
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

    function test_auction_requires_min_pot() public {
        _joinAll();
        vm.expectRevert("pot too small");
        pool.openAuction();
    }

    function test_set_timing_only_owner() public {
        pool.setTiming(30, 10, 1);
        assertEq(pool.roundDuration(), 30);
        assertEq(pool.auctionDuration(), 10);
        assertEq(pool.minPot(), 1);

        vm.prank(atlas);
        vm.expectRevert("not owner");
        pool.setTiming(1, 1, 1);
    }

    function test_bid_after_window_reverts() public {
        _joinAll();
        _contributeAll(1 ether);
        pool.openAuction();
        vm.warp(block.timestamp + pool.auctionDuration() + 1);
        vm.prank(atlas);
        vm.expectRevert("bidding ended");
        pool.bid(1000);
    }

    // ── Advances ───────────────────────────────────────────────────

    function test_credit_score_baseline() public {
        _joinAll();
        assertEq(pool.creditScore(atlas), 300);
        _contributeAll(1 ether);
        assertEq(pool.creditScore(atlas), 450); // 300 + 100 + 50
    }

    function test_max_advance() public {
        _joinAll();
        _contributeAll(1 ether);
        // min(contributed * 2 = 2 ether, pot / 4 = 0.75 ether)
        assertEq(pool.maxAdvance(atlas), 0.75 ether);
    }

    function test_advance_roundtrip() public {
        _joinAll();
        _contributeAll(1 ether);

        uint256 feeBps = pool.advanceFeeBps(atlas);
        uint256 before = atlas.balance;

        vm.prank(atlas);
        pool.requestAdvance(0.5 ether, 3600);
        assertEq(atlas.balance, before + 0.5 ether);

        uint256 fee = (0.5 ether * feeBps) / 10_000;
        vm.prank(atlas);
        pool.repayAdvance{value: 0.5 ether + fee}();

        assertEq(pool.getMember(atlas).repayments, 1);
        assertEq(pool.getMember(atlas).advancesTaken, 1);
        assertGt(pool.creditScore(atlas), 450);
        assertFalse(pool.advanceOf(atlas).active);
    }

    function test_advance_over_limit_reverts() public {
        _joinAll();
        _contributeAll(1 ether);
        vm.prank(atlas);
        vm.expectRevert("over limit");
        pool.requestAdvance(1 ether, 3600);
    }

    function test_advance_twice_reverts() public {
        _joinAll();
        _contributeAll(1 ether);
        vm.prank(atlas);
        pool.requestAdvance(0.1 ether, 3600);
        vm.prank(atlas);
        vm.expectRevert("advance active");
        pool.requestAdvance(0.1 ether, 3600);
    }

    function test_fee_falls_as_score_rises() public {
        _joinAll();
        _contributeAll(1 ether);
        uint256 feeBefore = pool.advanceFeeBps(atlas);

        uint256 fee = (0.1 ether * feeBefore) / 10_000;
        vm.prank(atlas);
        pool.requestAdvance(0.1 ether, 3600);
        vm.prank(atlas);
        pool.repayAdvance{value: 0.1 ether + fee}();

        assertLt(pool.advanceFeeBps(atlas), feeBefore);
    }

    function test_overdue_advance_lowers_score() public {
        _joinAll();
        _contributeAll(1 ether);
        uint256 before = pool.creditScore(atlas);

        vm.prank(atlas);
        pool.requestAdvance(0.1 ether, 60);
        vm.warp(block.timestamp + 61);

        assertLt(pool.creditScore(atlas), before);
    }

    function test_overdue_member_cannot_bid() public {
        _joinAll();
        _contributeAll(1 ether);

        vm.prank(atlas);
        pool.requestAdvance(0.1 ether, 60);
        vm.warp(block.timestamp + 61);

        pool.openAuction();
        vm.prank(atlas);
        vm.expectRevert("overdue advance");
        pool.bid(1000);
    }

    function testFuzz_discount_stays_in_pot(uint96 amount, uint16 discountBps) public {
        amount = uint96(bound(amount, 0.01 ether, 10 ether));
        discountBps = uint16(bound(discountBps, 0, 5000));

        _joinAll();
        _contributeAll(amount);
        uint256 potBefore = pool.pot();

        pool.openAuction();
        vm.prank(atlas);
        pool.bid(discountBps);
        vm.warp(block.timestamp + pool.auctionDuration());
        pool.closeAuction();

        assertEq(pool.payout() + pool.pot(), potBefore);
    }

    function testFuzz_score_is_bounded(uint96 amount, uint8 repayments) public {
        amount = uint96(bound(amount, 0.01 ether, 10 ether));
        repayments = uint8(bound(repayments, 0, 10));

        _joinAll();
        _contributeAll(amount);
        for (uint256 i = 0; i < repayments; i++) {
            vm.prank(atlas);
            pool.requestAdvance(1, 60);
            vm.prank(atlas);
            pool.repayAdvance{value: 2}();
        }

        uint256 score = pool.creditScore(atlas);
        assertGe(score, 300);
        assertLe(score, 850);
    }

    function test_zero_discount_bid_is_valid() public {
        _joinAll();
        _contributeAll(1 ether);
        pool.openAuction();

        vm.prank(atlas);
        pool.bid(0);
        vm.warp(block.timestamp + pool.auctionDuration());
        pool.closeAuction();

        assertEq(pool.winner(), atlas);
        assertEq(pool.discountBps(), 0);
        assertEq(pool.payout(), 3 ether);
    }
}
