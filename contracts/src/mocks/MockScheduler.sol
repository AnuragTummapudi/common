// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Local stand-in for the Hedera Schedule Service (0x16b).
///         Records scheduled calls, supports simulated failure/revert modes,
///         and executes scheduled calls on demand in tests.
contract MockScheduler {
    struct Scheduled {
        address to;
        uint256 expiry;
        uint256 gasLimit;
        uint64 value;
        bytes data;
        bool executed;
    }

    Scheduled[] public scheduled;
    int64 public responseCode = 22;
    bool public revertOnSchedule;

    function setResponseCode(int64 _code) external {
        responseCode = _code;
    }

    function setRevertOnSchedule(bool _revert) external {
        revertOnSchedule = _revert;
    }

    function scheduleCall(
        address to,
        uint256 expirySecond,
        uint256 gasLimit,
        uint64 value,
        bytes calldata callData
    ) external returns (int64, address) {
        require(!revertOnSchedule, "scheduler reverted");
        if (responseCode != 22) {
            return (responseCode, address(0));
        }
        scheduled.push(
            Scheduled({
                to: to,
                expiry: expirySecond,
                gasLimit: gasLimit,
                value: value,
                data: callData,
                executed: false
            })
        );
        return (responseCode, address(uint160(scheduled.length)));
    }

    function count() external view returns (uint256) {
        return scheduled.length;
    }

    function execute(uint256 index) external {
        Scheduled storage s = scheduled[index];
        require(!s.executed, "already executed");
        s.executed = true;
        (bool ok,) = s.to.call{value: s.value}(s.data);
        require(ok, "call failed");
    }

    /// @notice Execute a scheduled entry without flipping its executed flag,
    ///         to verify contract-level duplicate/stale schedule protection.
    function executeRaw(uint256 index) external {
        Scheduled storage s = scheduled[index];
        (bool ok,) = s.to.call{value: s.value}(s.data);
        require(ok, "call failed");
    }
}
