// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {CommonPool} from "../src/CommonPool.sol";
import {MockScheduler} from "../src/mocks/MockScheduler.sol";

contract Handler is Test {
    CommonPool public pool;
    address[3] public actors;

    constructor(CommonPool _pool) {
        pool = _pool;
        actors = [address(0xA11CE), address(0xE0), address(0x4E0A)];
    }

    function join(uint256 i) public {
        address a = actors[i % 3];
        if (pool.getMember(a).active) return;
        vm.deal(a, 10 ether);
        vm.prank(a);
        pool.join{value: 0.01 ether}();
    }

    function contribute(uint256 i, uint96 amount) public {
        address a = actors[i % 3];
        if (!pool.getMember(a).active) return;
        amount = uint96(bound(amount, 0, 1 ether));
        vm.deal(a, 10 ether);
        vm.prank(a);
        pool.contribute{value: amount}();
    }

    function advance(uint256 i, uint96 amount) public {
        address a = actors[i % 3];
        if (!pool.getMember(a).active) return;
        if (pool.advanceOf(a).active) return;
        uint256 limit = pool.maxAdvance(a);
        if (limit == 0) return;
        amount = uint96(bound(amount, 1, limit));
        vm.prank(a);
        pool.requestAdvance(amount, 60);
    }

    function repay(uint256 i, uint96 amount) public {
        address a = actors[i % 3];
        if (!pool.advanceOf(a).active) return;
        amount = uint96(bound(amount, 1, 1 ether));
        vm.deal(a, 10 ether);
        vm.prank(a);
        pool.repayAdvance{value: amount}();
    }
}

contract CommonPoolInvariants is Test {
    CommonPool pool;
    Handler handler;

    function setUp() public {
        pool = new CommonPool(address(new MockScheduler()));
        handler = new Handler(pool);
        targetContract(address(handler));
    }

    /// @notice Stakes are always fully backed by the contract balance.
    function invariant_stakes_solvent() public view {
        assertGe(address(pool).balance, pool.totalStakes());
    }

    /// @notice The score never leaves its documented range.
    function invariant_score_bounded() public view {
        for (uint256 i = 0; i < 3; i++) {
            assertLe(pool.creditScore(handler.actors(i)), 850);
        }
    }

    /// @notice The pot never exceeds the contract balance.
    function invariant_pot_backed() public view {
        assertLe(pool.pot(), address(pool).balance);
    }
}
