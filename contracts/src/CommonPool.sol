// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IScheduleService {
    function scheduleCall(
        address to,
        uint256 expirySecond,
        uint256 gasLimit,
        uint64 value,
        bytes calldata callData
    ) external returns (int64 responseCode, address scheduleAddress);
}

/// @title CommonPool
/// @notice The credit layer for AI agents on Hedera (native 8-decimal tinybar accounting).
///         All msg.value, internal balances, storage amounts, and ABI uint256 monetary
///         parameters/returns are denominated in tinybars (1 HBAR = 100_000_000 tinybars).
///         Hedera JSON-RPC relays scale tx.value / eth_getBalance by 10^10 (18-decimal weibars)
///         at the RPC boundary while passing ABI uint256 arguments unscaled.
contract CommonPool {
    uint256 public constant HBAR_UNIT = 100_000_000; // 1 HBAR = 10^8 tinybars
    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_DISCOUNT_BPS = 5_000;
    uint256 public constant SCHEDULED_GAS = 2_000_000;
    int64 public constant SUCCESS = 22;

    uint256 public constant BASE_SCORE = 300;
    uint256 public constant MAX_SCORE = 850;
    uint256 public constant MAX_ADVANCE_FEE_BPS = 1_200;
    uint256 public constant MIN_ADVANCE_FEE_BPS = 300;
    uint256 public constant SCORE_CONTRIBUTION_BONUS_THRESHOLD = 5_000_000; // 0.05 HBAR in tinybars
    uint256 public constant MIN_ADVANCE_FLOOR = 1_000; // 0.00001 HBAR in tinybars (fee >= 30 tinybars at 300 bps)
    uint256 public constant MAX_MEMBERS = 50;
    uint256 public constant MIN_ROUND_DURATION = 10;
    uint256 public constant MIN_AUCTION_DURATION = 2;
    uint256 public constant MIN_TERM_SECONDS = 60;
    uint256 public constant MAX_TERM_SECONDS = 90 days;
    uint256 public constant SCORE_REPAY_COOLDOWN = 60;

    struct Member {
        bool active;
        uint256 contributed;
        uint256 received;
        uint256 repayments;
        uint256 advancesTaken;
        bool hasWon;
        bool delinquent;
    }

    struct Advance {
        uint256 principal;
        uint256 fee;
        uint256 repaid;
        uint256 dueAt;
        bool active;
    }

    struct AuctionRound {
        uint256 round;
        uint256 commitEndsAt;
        uint256 revealEndsAt;
        uint256 potSnapshot;
        address winner;
        uint256 discountBps;
        uint256 payout;
        bool settled;
    }

    address public owner;
    address public pendingOwner;
    IScheduleService public immutable scheduler;

    uint256 private _unlocked = 1;

    uint256 public roundDuration = 120;
    uint256 public auctionDuration = 30;
    uint256 public commitDuration = 15;
    uint256 public revealDuration = 15;
    uint256 public minPot = 1_000_000; // 0.01 HBAR in tinybars
    uint256 public joinStake = 1_000_000; // 0.01 HBAR in tinybars

    // Configurable prototype underwriting policies (not claimed as production optima).
    uint256 public minAdvanceScore = 450;
    uint256 public minAdvanceAmount = 10_000; // 0.0001 HBAR in tinybars
    uint256 public maxExposureBps = 5_000; // 50% of total pool equity (pot + totalPrincipalOut)

    bool public paused;
    bool public openJoin = true;
    mapping(address => bool) public approved;

    address[] public members;
    mapping(address => uint256) private _memberIndexPlusOne;
    mapping(address => Member) public memberOf;
    mapping(address => bool) public hasJoinedBefore;
    mapping(address => bool) public slashed;
    mapping(address => bool) public disqualified;
    mapping(address => uint256) public stakeOf;
    uint256 public totalStakes;

    // Auction state (round-isolated via monotonically increasing auctionId)
    uint256 public auctionId;
    uint256 public round;
    bool public auctionOpen;
    uint256 public commitEndsAt;
    uint256 public revealEndsAt;
    uint256 public auctionEndsAt;
    uint256 public auctionLockedPot;
    address public winner;
    uint256 public discountBps;
    uint256 public payout;

    mapping(uint256 => AuctionRound) public auctions;
    mapping(uint256 => mapping(address => bytes32)) public auctionCommitments;
    mapping(uint256 => mapping(address => uint256)) public auctionRevealedBid;
    mapping(uint256 => mapping(address => bool)) public auctionRevealed;
    mapping(uint256 => mapping(address => uint256)) public auctionBidAt;
    mapping(uint256 => mapping(address => uint256)) public auctionRevealSeq;
    mapping(uint256 => uint256) private _revealCounter;

    // Pull payouts for settled auctions (prevents overwriting unclaimed payouts across rounds)
    mapping(address => uint256) public pendingPayout;
    uint256 public totalPendingPayouts;

    // Pool liquidity & credit accounting (all in tinybars)
    uint256 public pot; // Available liquid pool capital (excludes stakes, pendingPayouts, schedulerReserve, surplus)
    uint256 public totalPrincipalOut;
    uint256 public totalFeesCollected;
    uint256 public realizedLosses;
    uint256 public schedulerReserve;
    uint256 public unexpectedSurplus;

    mapping(address => Advance) public advances;
    mapping(address => uint256) public advancePrincipalRepaid;
    mapping(address => uint256) public slashedLossRecorded;
    mapping(address => uint256) public creditableRepayments;
    mapping(address => uint256) public lastRepayCreditedAt;

    // HIP-1215 scheduling state
    bool public schedulePending;
    uint256 public nextScheduledAt;
    address public activeSchedule;

    event Joined(address indexed member, uint256 stake);
    event Left(address indexed member, uint256 stake);
    event Contributed(address indexed member, uint256 amount, uint256 pot);
    event AuctionOpened(uint256 indexed round, uint256 commitEndsAt, uint256 revealEndsAt);
    event BidCommitted(address indexed member, bytes32 commitment);
    event BidRevealed(address indexed member, uint256 discountBps);
    event AuctionClosed(address indexed winner, uint256 discountBps, uint256 payout);
    event AuctionSettled(
        uint256 indexed auctionId,
        uint256 indexed round,
        address indexed winner,
        uint256 discountBps,
        uint256 payout
    );
    event Withdrawn(address indexed winner, uint256 amount);
    event DelinquentMarked(address indexed member, uint256 dueAt, uint256 owed);
    event Slashed(address indexed member, uint256 amount);
    event MemberSlashed(
        address indexed member, uint256 stakeSeized, uint256 historyPenalized, string reason
    );
    event Tick(uint256 indexed round, uint256 timestamp);
    event TickScheduled(uint256 indexed round, uint256 executeAt, address scheduleAddress);
    event ScheduleFailed(uint256 indexed round, uint256 executeAt, int64 responseCode);
    event SchedulerFunded(address indexed sender, uint256 amount, uint256 newReserve);
    event DirectDepositReceived(address indexed sender, uint256 amount);
    event BalanceReconciled(uint256 surplusAdded, uint256 schedulerSpent, uint256 deficitRemaining);
    event AdvanceOpened(address indexed member, uint256 principal, uint256 fee, uint256 dueAt);
    event AdvanceRepaid(address indexed member, uint256 amount, uint256 repaid);
    event AdvanceClosed(address indexed member, uint256 totalRepaid);
    event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    modifier whenNotPaused() {
        require(!paused, "paused");
        _;
    }

    modifier nonReentrant() {
        require(_unlocked == 1, "reentrancy");
        _unlocked = 2;
        _;
        _unlocked = 1;
    }

    constructor(address _scheduler) payable {
        require(_scheduler != address(0), "scheduler required");
        owner = msg.sender;
        scheduler = IScheduleService(_scheduler);
        schedulerReserve = msg.value;
        if (msg.value > 0) {
            emit SchedulerFunded(msg.sender, msg.value, msg.value);
        }
    }

    /// @notice Quarantine unexpected native transfers so they do not inflate pot or lending capacity.
    receive() external payable {
        unexpectedSurplus += msg.value;
        emit DirectDepositReceived(msg.sender, msg.value);
    }

    // ---------------------------------------------------------------------
    // Membership
    // ---------------------------------------------------------------------

    /// @notice Join by posting a stake in tinybars. The stake is collateral, not lendable pool capital.
    ///         Rejoining preserves prior credit history and win status without duplicating registry entries.
    function join() external payable nonReentrant whenNotPaused {
        require(openJoin || approved[msg.sender], "not approved");
        require(!disqualified[msg.sender], "disqualified");
        Member storage m = memberOf[msg.sender];
        require(!m.active, "already member");
        require(!m.delinquent, "delinquent");
        require(members.length < MAX_MEMBERS, "pool full");
        require(msg.value >= joinStake, "stake too low");

        if (!hasJoinedBefore[msg.sender]) {
            hasJoinedBefore[msg.sender] = true;
            memberOf[msg.sender] = Member({
                active: true,
                contributed: 0,
                received: 0,
                repayments: 0,
                advancesTaken: 0,
                hasWon: false,
                delinquent: false
            });
        } else {
            m.active = true;
        }

        members.push(msg.sender);
        _memberIndexPlusOne[msg.sender] = members.length;
        stakeOf[msg.sender] = msg.value;
        totalStakes += msg.value;
        emit Joined(msg.sender, msg.value);
    }

    /// @notice Leave and recover stake when no advance, pending payout, or active auction commitment exists.
    function leave() external nonReentrant {
        Member storage m = memberOf[msg.sender];
        require(m.active, "not member");
        require(!advances[msg.sender].active, "advance active");
        require(!m.delinquent, "delinquent");
        require(pendingPayout[msg.sender] == 0, "payout pending");
        require(
            !(auctionOpen && auctionCommitments[auctionId][msg.sender] != bytes32(0)),
            "auction commitment active"
        );

        _removeActiveMember(msg.sender);
        uint256 stake = stakeOf[msg.sender];
        stakeOf[msg.sender] = 0;
        totalStakes -= stake;
        m.active = false;

        emit Left(msg.sender, stake);
        (bool ok,) = payable(msg.sender).call{value: stake}("");
        require(ok, "transfer failed");
    }

    function _removeActiveMember(address _member) internal {
        uint256 idxPlusOne = _memberIndexPlusOne[_member];
        if (idxPlusOne == 0) return;
        uint256 idx = idxPlusOne - 1;
        uint256 lastIdx = members.length - 1;
        if (idx != lastIdx) {
            address lastMember = members[lastIdx];
            members[idx] = lastMember;
            _memberIndexPlusOne[lastMember] = idx + 1;
        }
        members.pop();
        _memberIndexPlusOne[_member] = 0;
    }

    function memberCount() external view returns (uint256) {
        return members.length;
    }

    // ---------------------------------------------------------------------
    // Contributions
    // ---------------------------------------------------------------------

    function contribute() external payable nonReentrant whenNotPaused {
        require(msg.value > 0, "no value");
        Member storage m = memberOf[msg.sender];
        require(m.active, "not member");
        require(!m.delinquent, "delinquent");
        require(!disqualified[msg.sender], "disqualified");
        pot += msg.value;
        m.contributed += msg.value;
        emit Contributed(msg.sender, msg.value, pot);
    }

    // ---------------------------------------------------------------------
    // Commit-reveal auction
    // ---------------------------------------------------------------------

    function openAuction() public nonReentrant onlyOwner whenNotPaused {
        _openAuction();
    }

    function _openAuction() internal {
        require(!paused, "paused");
        require(!auctionOpen, "auction open");
        require(pot >= minPot, "pot too small");

        auctionId += 1;
        auctionOpen = true;
        commitEndsAt = block.timestamp + commitDuration;
        revealEndsAt = commitEndsAt + revealDuration;
        auctionEndsAt = revealEndsAt;
        auctionLockedPot = pot;

        auctions[auctionId] = AuctionRound({
            round: round,
            commitEndsAt: commitEndsAt,
            revealEndsAt: revealEndsAt,
            potSnapshot: auctionLockedPot,
            winner: address(0),
            discountBps: 0,
            payout: 0,
            settled: false
        });

        emit AuctionOpened(round, commitEndsAt, revealEndsAt);
    }

    /// @notice Compute the canonical commitment hash bound to bidder, round, auctionId, contract, and chain.
    function computeCommitment(uint256 _discountBps, bytes32 salt, address bidder)
        public
        view
        returns (bytes32)
    {
        return keccak256(
            abi.encode(_discountBps, salt, bidder, round, auctionId, address(this), block.chainid)
        );
    }

    /// @notice Commit to a discount without revealing it.
    function commitBid(bytes32 commitment) external nonReentrant whenNotPaused {
        require(auctionOpen, "auction closed");
        require(block.timestamp < commitEndsAt, "commit ended");
        require(commitment != bytes32(0), "empty commitment");
        require(auctionCommitments[auctionId][msg.sender] == bytes32(0), "already committed");
        Member storage m = memberOf[msg.sender];
        require(m.active, "not member");
        require(!m.hasWon, "already won");
        require(!m.delinquent, "delinquent");
        require(!disqualified[msg.sender], "disqualified");
        Advance storage a = advances[msg.sender];
        require(!(a.active && block.timestamp > a.dueAt), "overdue advance");

        auctionCommitments[auctionId][msg.sender] = commitment;
        emit BidCommitted(msg.sender, commitment);
    }

    /// @notice Reveal a committed discount. Only revealed bids from eligible members can win.
    function revealBid(uint256 _discountBps, bytes32 salt) external nonReentrant {
        require(auctionOpen, "auction closed");
        require(block.timestamp >= commitEndsAt, "commit ongoing");
        require(block.timestamp < revealEndsAt, "reveal ended");
        require(_discountBps <= MAX_DISCOUNT_BPS, "discount too high");
        require(!auctionRevealed[auctionId][msg.sender], "already revealed");
        Member storage m = memberOf[msg.sender];
        require(m.active, "not member");
        require(!m.hasWon, "already won");
        require(!m.delinquent, "delinquent");
        require(!disqualified[msg.sender], "disqualified");
        Advance storage a = advances[msg.sender];
        require(!(a.active && block.timestamp > a.dueAt), "overdue advance");

        bytes32 expected = computeCommitment(_discountBps, salt, msg.sender);
        require(auctionCommitments[auctionId][msg.sender] == expected, "bad reveal");

        _revealCounter[auctionId] += 1;
        auctionRevealedBid[auctionId][msg.sender] = _discountBps;
        auctionRevealed[auctionId][msg.sender] = true;
        auctionBidAt[auctionId][msg.sender] = block.timestamp;
        auctionRevealSeq[auctionId][msg.sender] = _revealCounter[auctionId];
        emit BidRevealed(msg.sender, _discountBps);
    }

    /// @notice Settle an ended auction. If zero valid revealed bids exist, closes cleanly and preserves pot.
    ///         Tie-breaking: deepest discount wins; equal discounts go to earliest reveal timestamp;
    ///         same-timestamp ties go deterministically to earliest reveal transaction sequence
    ///         (independent of swap-and-pop membership array order).
    function closeAuction() public nonReentrant {
        _closeAuction();
    }

    function _closeAuction() internal {
        require(auctionOpen, "auction closed");
        require(block.timestamp >= revealEndsAt, "reveal ongoing");
        AuctionRound storage ar = auctions[auctionId];
        require(!ar.settled, "already settled");

        address best;
        uint256 bestBid;
        uint256 bestAt;
        uint256 bestSeq;
        bool found;

        uint256 n = members.length;
        for (uint256 i = 0; i < n; i++) {
            address m = members[i];
            if (!auctionRevealed[auctionId][m]) continue;
            Member storage mem = memberOf[m];
            if (!mem.active || mem.hasWon || mem.delinquent || disqualified[m]) continue;
            Advance storage adv = advances[m];
            if (adv.active && block.timestamp > adv.dueAt) continue;

            uint256 b = auctionRevealedBid[auctionId][m];
            uint256 t = auctionBidAt[auctionId][m];
            uint256 seq = auctionRevealSeq[auctionId][m];
            if (
                !found || b > bestBid
                    || (b == bestBid && (t < bestAt || (t == bestAt && seq < bestSeq)))
            ) {
                best = m;
                bestBid = b;
                bestAt = t;
                bestSeq = seq;
                found = true;
            }
        }

        uint256 locked = auctionLockedPot;
        auctionLockedPot = 0;
        auctionOpen = false;
        ar.settled = true;

        if (!found) {
            winner = address(0);
            discountBps = 0;
            payout = 0;
            emit AuctionClosed(address(0), 0, 0);
            emit AuctionSettled(auctionId, round, address(0), 0, 0);
            return;
        }

        uint256 roundPayout = (locked * (BPS - bestBid)) / BPS;
        pot -= roundPayout;
        totalPendingPayouts += roundPayout;
        pendingPayout[best] += roundPayout;

        winner = best;
        discountBps = bestBid;
        payout = roundPayout;
        ar.winner = best;
        ar.discountBps = bestBid;
        ar.payout = roundPayout;
        memberOf[best].hasWon = true;

        emit AuctionClosed(best, bestBid, roundPayout);
        emit AuctionSettled(auctionId, round, best, bestBid, roundPayout);
    }

    /// @notice Withdraw settled auction payouts. Pull-based; safe when paused or across subsequent rounds.
    function withdraw() external nonReentrant {
        uint256 amount = pendingPayout[msg.sender];
        if (amount == 0) {
            if (winner != address(0) && msg.sender != winner) {
                revert("not winner");
            }
            revert("nothing to withdraw");
        }

        pendingPayout[msg.sender] = 0;
        totalPendingPayouts -= amount;
        if (msg.sender == winner) {
            payout = 0;
            winner = address(0);
        }
        memberOf[msg.sender].received += amount;

        emit Withdrawn(msg.sender, amount);
        (bool ok,) = payable(msg.sender).call{value: amount}("");
        require(ok, "transfer failed");
    }

    // ---------------------------------------------------------------------
    // Advances & Credit Score
    // ---------------------------------------------------------------------

    function creditScore(address agent) public view returns (uint256) {
        Member storage m = memberOf[agent];
        if (!m.active || disqualified[agent]) return 0;
        uint256 score = BASE_SCORE;
        if (m.contributed > 0) score += 100;
        if (m.contributed > SCORE_CONTRIBUTION_BONUS_THRESHOLD) score += 50;
        score += creditableRepayments[agent] * 80;
        score += m.advancesTaken * 10;
        if (m.hasWon) score += 40;
        if (m.delinquent) score = _subFloor(score, 200);
        Advance storage a = advances[agent];
        if (a.active && block.timestamp > a.dueAt) score = _subFloor(score, 150);
        if (score > MAX_SCORE) score = MAX_SCORE;
        return score;
    }

    function _subFloor(uint256 a, uint256 b) internal pure returns (uint256) {
        return a > b ? a - b : 0;
    }

    /// @notice Actual unencumbered native tinybar liquidity available for lending.
    ///         Excludes protected stakes, pending payouts, scheduler reserves, unexpected surplus, and auctionLockedPot.
    function lendableLiquidity() public view returns (uint256) {
        uint256 unencumbered = pot > auctionLockedPot ? pot - auctionLockedPot : 0;
        uint256 reserved = totalStakes + totalPendingPayouts + schedulerReserve + unexpectedSurplus
            + auctionLockedPot;
        uint256 cashAvailable =
            address(this).balance > reserved ? address(this).balance - reserved : 0;
        return unencumbered < cashAvailable ? unencumbered : cashAvailable;
    }

    /// @notice Remaining aggregate lending capacity under the configurable exposure policy.
    function remainingLendingCapacity() public view returns (uint256) {
        uint256 poolEquity = pot + totalPrincipalOut;
        uint256 maxExposure = (poolEquity * maxExposureBps) / BPS;
        return maxExposure > totalPrincipalOut ? maxExposure - totalPrincipalOut : 0;
    }

    function maxAdvance(address agent) public view returns (uint256) {
        Member storage m = memberOf[agent];
        if (!m.active || m.delinquent || disqualified[agent] || advances[agent].active) return 0;
        if (creditScore(agent) < minAdvanceScore) return 0;

        uint256 liquid = lendableLiquidity();
        if (liquid == 0) return 0;

        uint256 byHistory = m.contributed * 2;
        uint256 byPot = liquid / 4;
        uint256 byExposure = remainingLendingCapacity();
        uint256 byCollateral = stakeOf[agent] * 100;

        uint256 limit = byHistory < byPot ? byHistory : byPot;
        if (byExposure < limit) limit = byExposure;
        if (byCollateral < limit) limit = byCollateral;
        if (limit < minAdvanceAmount) return 0;
        return limit;
    }

    function advanceFeeBps(address agent) public view returns (uint256) {
        uint256 score = creditScore(agent);
        uint256 fee = MAX_ADVANCE_FEE_BPS - (score / 2);
        if (fee < MIN_ADVANCE_FEE_BPS) fee = MIN_ADVANCE_FEE_BPS;
        return fee;
    }

    /// @notice Request an advance in tinybars. `amount` is denominated in tinybars (1 HBAR = 10^8).
    function requestAdvance(uint256 amount, uint256 termSeconds)
        external
        nonReentrant
        whenNotPaused
    {
        Member storage m = memberOf[msg.sender];
        require(m.active, "not member");
        require(!disqualified[msg.sender], "disqualified");
        require(!m.delinquent, "delinquent");
        require(!advances[msg.sender].active, "advance active");
        require(creditScore(msg.sender) >= minAdvanceScore, "score too low");
        require(amount > 0, "no amount");
        require(amount >= minAdvanceAmount, "amount too small");
        require(stakeOf[msg.sender] * 100 >= amount, "insufficient collateral");
        require(amount <= lendableLiquidity(), "insufficient pot");
        require(amount <= remainingLendingCapacity(), "exposure limit");
        require(amount <= maxAdvance(msg.sender), "over limit");
        require(termSeconds >= MIN_TERM_SECONDS && termSeconds <= MAX_TERM_SECONDS, "invalid term");

        uint256 fee = (amount * advanceFeeBps(msg.sender)) / BPS;
        require(fee > 0, "fee too small");

        uint256 dueAt = block.timestamp + termSeconds;
        advances[msg.sender] =
            Advance({principal: amount, fee: fee, repaid: 0, dueAt: dueAt, active: true});
        advancePrincipalRepaid[msg.sender] = 0;
        m.advancesTaken += 1;
        pot -= amount;
        totalPrincipalOut += amount;

        emit AdvanceOpened(msg.sender, amount, fee, dueAt);
        (bool ok,) = payable(msg.sender).call{value: amount}("");
        require(ok, "transfer failed");
    }

    /// @notice Repay an active advance (partial or full) in tinybars. Excess payment is safely refunded.
    ///         Delinquent and slashed borrowers may still repay their obligations.
    function repayAdvance() external payable nonReentrant {
        Advance storage a = advances[msg.sender];
        require(a.active, "no advance");
        require(msg.value > 0, "no value");

        uint256 totalOwed = a.principal + a.fee;
        uint256 remaining = totalOwed - a.repaid;
        uint256 applied = msg.value > remaining ? remaining : msg.value;
        uint256 excess = msg.value - applied;

        uint256 principalRem = a.principal - advancePrincipalRepaid[msg.sender];
        uint256 toPrincipal = applied < principalRem ? applied : principalRem;
        uint256 toFee = applied - toPrincipal;

        advancePrincipalRepaid[msg.sender] += toPrincipal;
        totalPrincipalOut -= toPrincipal;
        totalFeesCollected += toFee;

        uint256 recordedLoss = slashedLossRecorded[msg.sender];
        if (recordedLoss > 0 && toPrincipal > 0) {
            uint256 lossRecovery = toPrincipal < recordedLoss ? toPrincipal : recordedLoss;
            slashedLossRecorded[msg.sender] = recordedLoss - lossRecovery;
            realizedLosses -= lossRecovery;
        }

        a.repaid += applied;
        pot += applied;
        emit AdvanceRepaid(msg.sender, applied, a.repaid);

        if (a.repaid >= totalOwed) {
            a.active = false;
            advancePrincipalRepaid[msg.sender] = 0;
            memberOf[msg.sender].repayments += 1;

            if (
                lastRepayCreditedAt[msg.sender] == 0
                    || block.timestamp >= lastRepayCreditedAt[msg.sender] + SCORE_REPAY_COOLDOWN
            ) {
                creditableRepayments[msg.sender] += 1;
                lastRepayCreditedAt[msg.sender] = block.timestamp;
            }

            if (memberOf[msg.sender].delinquent && !slashed[msg.sender]) {
                memberOf[msg.sender].delinquent = false;
            }
            emit AdvanceClosed(msg.sender, a.repaid);
        }

        if (excess > 0) {
            (bool ok,) = payable(msg.sender).call{value: excess}("");
            require(ok, "refund failed");
        }
    }

    function advanceOf(address agent) external view returns (Advance memory) {
        return advances[agent];
    }

    // ---------------------------------------------------------------------
    // Default handling
    // ---------------------------------------------------------------------

    /// @notice Mark a member delinquent only when an objective overdue advance exists.
    function markDelinquent(address _member) external nonReentrant onlyOwner {
        Member storage m = memberOf[_member];
        require(m.active, "not member");
        require(!m.delinquent, "already delinquent");
        Advance storage a = advances[_member];
        require(a.active && block.timestamp > a.dueAt, "not overdue");

        m.delinquent = true;
        uint256 owed = (a.principal + a.fee) - a.repaid;
        emit DelinquentMarked(_member, a.dueAt, owed);
    }

    /// @notice Slash a delinquent member once, confiscating only real escrowed stake into pot
    ///         and penalizing historical contribution credit weight without fabricating funds.
    function slash(address _member) external nonReentrant onlyOwner {
        Member storage m = memberOf[_member];
        require(m.active && m.delinquent, "not delinquent");
        require(!slashed[_member], "already slashed");
        uint256 stake = stakeOf[_member];
        require(stake > 0, "insufficient slashable funds");

        slashed[_member] = true;
        disqualified[_member] = true;
        stakeOf[_member] = 0;
        totalStakes -= stake;
        pot += stake;

        uint256 historyPenalty = m.contributed / 2;
        m.contributed -= historyPenalty;

        Advance storage a = advances[_member];
        if (a.active) {
            uint256 unpaidPrincipal = a.principal - advancePrincipalRepaid[_member];
            slashedLossRecorded[_member] += unpaidPrincipal;
            realizedLosses += unpaidPrincipal;
        }

        emit Slashed(_member, stake);
        emit MemberSlashed(_member, stake, historyPenalty, "overdue advance");
    }

    // ---------------------------------------------------------------------
    // Balance reconciliation & native reserve safety
    // ---------------------------------------------------------------------

    function protectedLiabilities() public view returns (uint256) {
        return totalStakes + totalPendingPayouts;
    }

    function totalPoolClaims() public view returns (uint256) {
        return totalStakes + pot + totalPendingPayouts;
    }

    function totalAccountedBalance() public view returns (uint256) {
        return totalStakes + pot + totalPendingPayouts + schedulerReserve + unexpectedSurplus;
    }

    /// @notice Unsolicited native balance bypassing receive() (e.g. selfdestruct or native system transfer).
    function unaccountedSurplus() public view returns (uint256) {
        uint256 accounted = totalAccountedBalance();
        return address(this).balance > accounted ? address(this).balance - accounted : 0;
    }

    /// @notice Shortfall below user/pool claims (should always be zero when schedulerReserve covers fees).
    function accountingDeficit() public view returns (uint256) {
        uint256 claims = totalPoolClaims();
        return address(this).balance < claims ? claims - address(this).balance : 0;
    }

    /// @notice Reconcile forced native inflows into unexpectedSurplus, or absorb native HSS fee
    ///         deductions from unexpectedSurplus and schedulerReserve without touching pot/stakes/payouts.
    function reconcileBalance() external nonReentrant onlyOwner {
        uint256 bal = address(this).balance;
        uint256 accounted = totalAccountedBalance();
        uint256 surplusAdded;
        uint256 schedulerSpent;

        if (bal > accounted) {
            surplusAdded = bal - accounted;
            unexpectedSurplus += surplusAdded;
            emit DirectDepositReceived(address(0), surplusAdded);
        } else if (bal < accounted) {
            uint256 missing = accounted - bal;
            if (unexpectedSurplus > 0) {
                uint256 fromSurplus = missing < unexpectedSurplus ? missing : unexpectedSurplus;
                unexpectedSurplus -= fromSurplus;
                missing -= fromSurplus;
            }
            if (missing > 0 && schedulerReserve > 0) {
                schedulerSpent = missing < schedulerReserve ? missing : schedulerReserve;
                schedulerReserve -= schedulerSpent;
            }
        }

        emit BalanceReconciled(surplusAdded, schedulerSpent, accountingDeficit());
    }

    // ---------------------------------------------------------------------
    // HIP-1215 scheduling & administration
    // ---------------------------------------------------------------------

    function fundScheduler() external payable nonReentrant {
        require(msg.value > 0, "no value");
        schedulerReserve += msg.value;
        emit SchedulerFunded(msg.sender, msg.value, schedulerReserve);
    }

    function allocateSurplusToScheduler() external nonReentrant onlyOwner {
        uint256 amount = unexpectedSurplus;
        require(amount > 0, "no surplus");
        unexpectedSurplus = 0;
        schedulerReserve += amount;
        emit SchedulerFunded(msg.sender, amount, schedulerReserve);
    }

    function start() external nonReentrant onlyOwner {
        require(round == 0, "already started");
        round = 1;
        require(_tryScheduleTick(block.timestamp + roundDuration), "schedule failed");
    }

    function setTiming(uint256 _roundDuration, uint256 _auctionDuration, uint256 _minPot)
        external
        onlyOwner
    {
        require(_roundDuration >= MIN_ROUND_DURATION, "round too short");
        require(_auctionDuration >= MIN_AUCTION_DURATION, "auction too short");
        require(_auctionDuration <= _roundDuration, "auction exceeds round");
        require(_minPot > 0, "minPot zero");
        roundDuration = _roundDuration;
        auctionDuration = _auctionDuration;
        commitDuration = _auctionDuration / 2;
        revealDuration = _auctionDuration - commitDuration;
        minPot = _minPot;
    }

    function setJoinStake(uint256 _stake) external onlyOwner {
        joinStake = _stake;
    }

    function setOpenJoin(bool _open) external onlyOwner {
        openJoin = _open;
    }

    function setMaxExposureBps(uint256 _bps) external onlyOwner {
        require(_bps >= 1_000 && _bps <= 8_000, "invalid exposure bps");
        maxExposureBps = _bps;
    }

    function setMinAdvanceAmount(uint256 _min) external onlyOwner {
        require(_min >= MIN_ADVANCE_FLOOR, "min advance too small");
        minAdvanceAmount = _min;
    }

    function setMinAdvanceScore(uint256 _score) external onlyOwner {
        require(_score >= BASE_SCORE && _score <= 700, "invalid min score");
        minAdvanceScore = _score;
    }

    function approve(address _member) external onlyOwner {
        approved[_member] = true;
    }

    function revoke(address _member) external onlyOwner {
        approved[_member] = false;
    }

    function pause() external onlyOwner {
        paused = true;
    }

    function unpause() external onlyOwner {
        paused = false;
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "zero owner");
        pendingOwner = newOwner;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "not pending owner");
        emit OwnershipTransferred(owner, pendingOwner);
        owner = pendingOwner;
        pendingOwner = address(0);
    }

    /// @notice Scheduled HIP-1215 entrypoint bound to a specific round to block stale/duplicate ticks.
    function scheduledTick(uint256 expectedRound) external nonReentrant {
        require(msg.sender == address(this) || msg.sender == address(scheduler), "not authorized");
        require(expectedRound == round && round > 0, "stale schedule");
        _executeTick();
    }

    /// @notice Authorized tick / owner manual recovery entrypoint.
    ///         Owner cannot bypass an upcoming pending schedule before its target timestamp.
    function tick() external nonReentrant {
        require(
            msg.sender == address(this) || msg.sender == owner || msg.sender == address(scheduler),
            "not authorized"
        );
        if (msg.sender == owner && schedulePending) {
            require(block.timestamp >= nextScheduledAt, "schedule still pending");
        }
        _executeTick();
    }

    /// @notice Retry scheduling the next tick if a previous scheduleCall failed.
    function retrySchedule() external nonReentrant onlyOwner {
        require(round > 0, "not started");
        require(!schedulePending, "schedule pending");
        require(_tryScheduleTick(block.timestamp + roundDuration), "schedule failed");
    }

    function _executeTick() internal {
        schedulePending = false;
        activeSchedule = address(0);

        if (auctionOpen && block.timestamp >= revealEndsAt) {
            _closeAuction();
        }
        round += 1;
        emit Tick(round, block.timestamp);

        if (!paused && !auctionOpen && pot >= minPot) {
            _openAuction();
        }

        _tryScheduleTick(block.timestamp + roundDuration);
    }

    function _tryScheduleTick(uint256 when) internal returns (bool) {
        bytes memory data = abi.encodeWithSelector(this.scheduledTick.selector, round);
        try scheduler.scheduleCall(address(this), when, SCHEDULED_GAS, 0, data) returns (
            int64 rc, address scheduleAddr
        ) {
            if (rc == SUCCESS) {
                schedulePending = true;
                nextScheduledAt = when;
                activeSchedule = scheduleAddr;
                emit TickScheduled(round, when, scheduleAddr);
                return true;
            }
            schedulePending = false;
            activeSchedule = address(0);
            emit ScheduleFailed(round, when, rc);
            return false;
        } catch {
            schedulePending = false;
            activeSchedule = address(0);
            emit ScheduleFailed(round, when, -1);
            return false;
        }
    }

    // ---------------------------------------------------------------------
    // Views (all monetary amounts in tinybars; ABI-compatible with services and web)
    // ---------------------------------------------------------------------

    function getMembers() external view returns (address[] memory) {
        return members;
    }

    function getMember(address _member) external view returns (Member memory) {
        return memberOf[_member];
    }

    function getBid(address _member) external view returns (uint256) {
        return auctionRevealedBid[auctionId][_member];
    }

    function commitments(address _member) external view returns (bytes32) {
        return auctionCommitments[auctionId][_member];
    }

    function revealedBid(address _member) external view returns (uint256) {
        return auctionRevealedBid[auctionId][_member];
    }

    function revealed(address _member) external view returns (bool) {
        return auctionRevealed[auctionId][_member];
    }

    function bidAt(address _member) external view returns (uint256) {
        return auctionBidAt[auctionId][_member];
    }

    function potAfterPayout() external view returns (uint256) {
        return pot;
    }
}
