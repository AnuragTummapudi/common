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
/// @notice The credit layer for AI agents.
///         Product 1: a rotating savings and credit association (ROSCA).
///         Product 2: revenue-based advances against a member's contribution history.
///         Product 3: an on-chain credit score that prices both.
///         Auctions are commit-reveal so bids cannot be copied or sniped.
contract CommonPool {
    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_DISCOUNT_BPS = 5_000;
    uint256 public constant SCHEDULED_GAS = 2_000_000;
    int64 public constant SUCCESS = 22;

    uint256 public constant BASE_SCORE = 300;
    uint256 public constant MAX_SCORE = 850;
    uint256 public constant MAX_ADVANCE_FEE_BPS = 1_200;
    uint256 public constant MAX_MEMBERS = 50;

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

    address public owner;
    IScheduleService public immutable scheduler;

    uint256 public roundDuration = 120;
    uint256 public auctionDuration = 30;
    uint256 public commitDuration = 15;
    uint256 public revealDuration = 15;
    uint256 public minPot = 0.01 ether;
    uint256 public joinStake = 0.01 ether;
    bool public paused;
    bool public openJoin = true;
    mapping(address => bool) public approved;

    address[] public members;
    mapping(address => Member) public memberOf;
    mapping(address => uint256) public stakeOf;
    uint256 public totalStakes;

    mapping(address => bytes32) public commitments;
    mapping(address => uint256) public revealedBid;
    mapping(address => bool) public revealed;
    mapping(address => uint256) public bidAt;
    mapping(address => Advance) public advances;

    uint256 public round;
    uint256 public pot;
    bool public auctionOpen;
    uint256 public commitEndsAt;
    uint256 public revealEndsAt;
    uint256 public auctionEndsAt;
    address public winner;
    uint256 public discountBps;
    uint256 public payout;

    event Joined(address indexed member, uint256 stake);
    event Left(address indexed member, uint256 stake);
    event Contributed(address indexed member, uint256 amount, uint256 pot);
    event AuctionOpened(uint256 indexed round, uint256 commitEndsAt, uint256 revealEndsAt);
    event BidCommitted(address indexed member, bytes32 commitment);
    event BidRevealed(address indexed member, uint256 discountBps);
    event AuctionClosed(address indexed winner, uint256 discountBps, uint256 payout);
    event Withdrawn(address indexed winner, uint256 amount);
    event Slashed(address indexed member, uint256 amount);
    event Tick(uint256 indexed round, uint256 timestamp);
    event AdvanceOpened(address indexed member, uint256 principal, uint256 fee, uint256 dueAt);
    event AdvanceRepaid(address indexed member, uint256 amount, uint256 repaid);
    event AdvanceClosed(address indexed member, uint256 totalRepaid);

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    modifier whenNotPaused() {
        require(!paused, "paused");
        _;
    }

    constructor(address _scheduler) payable {
        require(_scheduler != address(0), "scheduler required");
        owner = msg.sender;
        scheduler = IScheduleService(_scheduler);
    }

    receive() external payable {
        pot += msg.value;
    }

    // ---------------------------------------------------------------------
    // Membership
    // ---------------------------------------------------------------------

    /// @notice Join by posting a stake. The stake is collateral, not pool capital.
    function join() external payable whenNotPaused {
        require(openJoin || approved[msg.sender], "not approved");
        require(!memberOf[msg.sender].active, "already member");
        require(members.length < MAX_MEMBERS, "pool full");
        require(msg.value >= joinStake, "stake too low");
        memberOf[msg.sender] = Member({
            active: true,
            contributed: 0,
            received: 0,
            repayments: 0,
            advancesTaken: 0,
            hasWon: false,
            delinquent: false
        });
        members.push(msg.sender);
        stakeOf[msg.sender] = msg.value;
        totalStakes += msg.value;
        emit Joined(msg.sender, msg.value);
    }

    /// @notice Leave and recover the stake, if there is no open advance.
    function leave() external {
        Member storage m = memberOf[msg.sender];
        require(m.active, "not member");
        require(!advances[msg.sender].active, "advance active");
        require(!m.delinquent, "delinquent");
        uint256 stake = stakeOf[msg.sender];
        stakeOf[msg.sender] = 0;
        totalStakes -= stake;
        m.active = false;
        (bool ok, ) = payable(msg.sender).call{value: stake}("");
        require(ok, "transfer failed");
        emit Left(msg.sender, stake);
    }

    function memberCount() external view returns (uint256) {
        return members.length;
    }

    // ---------------------------------------------------------------------
    // Contributions
    // ---------------------------------------------------------------------

    function contribute() external payable whenNotPaused {
        require(msg.value > 0, "no value");
        Member storage m = memberOf[msg.sender];
        require(m.active, "not member");
        require(!m.delinquent, "delinquent");
        pot += msg.value;
        m.contributed += msg.value;
        emit Contributed(msg.sender, msg.value, pot);
    }

    // ---------------------------------------------------------------------
    // Commit-reveal auction
    // ---------------------------------------------------------------------

    function openAuction() public onlyOwner {
        _openAuction();
    }

    function _openAuction() internal {
        require(!paused, "paused");
        require(!auctionOpen, "auction open");
        require(pot >= minPot, "pot too small");
        require(winner == address(0), "payout pending");
        auctionOpen = true;
        commitEndsAt = block.timestamp + commitDuration;
        revealEndsAt = commitEndsAt + revealDuration;
        auctionEndsAt = revealEndsAt;
        emit AuctionOpened(round, commitEndsAt, revealEndsAt);
    }

    /// @notice Commit to a discount without revealing it.
    ///         commitment = keccak256(abi.encode(discountBps, salt, member, round))
    function commitBid(bytes32 commitment) external whenNotPaused {
        require(auctionOpen, "auction closed");
        require(block.timestamp < commitEndsAt, "commit ended");
        require(commitment != bytes32(0), "empty commitment");
        Member storage m = memberOf[msg.sender];
        require(m.active, "not member");
        require(!m.hasWon, "already won");
        require(!m.delinquent, "delinquent");
        Advance storage a = advances[msg.sender];
        require(!(a.active && block.timestamp > a.dueAt), "overdue advance");
        commitments[msg.sender] = commitment;
        emit BidCommitted(msg.sender, commitment);
    }

    /// @notice Reveal a committed discount. Only revealed bids can win.
    function revealBid(uint256 _discountBps, bytes32 salt) external whenNotPaused {
        require(auctionOpen, "auction closed");
        require(block.timestamp >= commitEndsAt, "commit ongoing");
        require(block.timestamp < revealEndsAt, "reveal ended");
        require(_discountBps <= MAX_DISCOUNT_BPS, "discount too high");
        bytes32 expected = keccak256(abi.encode(_discountBps, salt, msg.sender, round));
        require(commitments[msg.sender] == expected, "bad reveal");
        revealedBid[msg.sender] = _discountBps;
        revealed[msg.sender] = true;
        bidAt[msg.sender] = block.timestamp;
        emit BidRevealed(msg.sender, _discountBps);
    }

    function closeAuction() public {
        require(auctionOpen, "auction closed");
        require(block.timestamp >= revealEndsAt, "reveal ongoing");

        address best;
        uint256 bestBid;
        uint256 bestAt;
        bool found;

        uint256 n = members.length;
        for (uint256 i = 0; i < n; i++) {
            address m = members[i];
            if (!revealed[m]) continue;
            if (!memberOf[m].active) continue;
            if (memberOf[m].hasWon) continue;
            uint256 b = revealedBid[m];
            if (!found || b > bestBid || (b == bestBid && bidAt[m] < bestAt)) {
                best = m;
                bestBid = b;
                bestAt = bidAt[m];
                found = true;
            }
        }

        require(found, "no bids");

        winner = best;
        discountBps = bestBid;
        payout = (pot * (BPS - bestBid)) / BPS;
        pot -= payout;
        memberOf[best].hasWon = true;
        auctionOpen = false;

        emit AuctionClosed(best, bestBid, payout);
    }

    function withdraw() external {
        require(msg.sender == winner, "not winner");
        require(payout > 0, "nothing to withdraw");
        uint256 amount = payout;
        payout = 0;
        winner = address(0);
        memberOf[msg.sender].received += amount;
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        require(ok, "transfer failed");
        emit Withdrawn(msg.sender, amount);
    }

    // ---------------------------------------------------------------------
    // Advances
    // ---------------------------------------------------------------------

    function creditScore(address agent) public view returns (uint256) {
        Member storage m = memberOf[agent];
        if (!m.active) return 0;
        uint256 score = BASE_SCORE;
        if (m.contributed > 0) score += 100;
        if (m.contributed > 0.05 ether) score += 50;
        score += m.repayments * 80;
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

    function maxAdvance(address agent) public view returns (uint256) {
        Member storage m = memberOf[agent];
        if (!m.active || m.delinquent) return 0;
        uint256 byHistory = m.contributed * 2;
        uint256 byPot = pot / 4;
        uint256 limit = byHistory < byPot ? byHistory : byPot;
        return limit;
    }

    function advanceFeeBps(address agent) public view returns (uint256) {
        uint256 score = creditScore(agent);
        uint256 fee = MAX_ADVANCE_FEE_BPS - (score / 2);
        if (fee < 300) fee = 300;
        return fee;
    }

    function requestAdvance(uint256 amount, uint256 termSeconds) external whenNotPaused {
        Member storage m = memberOf[msg.sender];
        require(m.active, "not member");
        require(!m.delinquent, "delinquent");
        require(!advances[msg.sender].active, "advance active");
        require(amount > 0, "no amount");
        require(amount <= maxAdvance(msg.sender), "over limit");
        require(amount <= pot, "insufficient pot");
        require(stakeOf[msg.sender] * 100 >= amount, "insufficient collateral");
        require(termSeconds >= 60, "term too short");

        uint256 fee = (amount * advanceFeeBps(msg.sender)) / BPS;
        advances[msg.sender] = Advance({
            principal: amount,
            fee: fee,
            repaid: 0,
            dueAt: block.timestamp + termSeconds,
            active: true
        });
        m.advancesTaken += 1;
        pot -= amount;

        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        require(ok, "transfer failed");
        emit AdvanceOpened(msg.sender, amount, fee, block.timestamp + termSeconds);
    }

    function repayAdvance() external payable {
        Advance storage a = advances[msg.sender];
        require(a.active, "no advance");
        require(msg.value > 0, "no value");
        a.repaid += msg.value;
        pot += msg.value;
        emit AdvanceRepaid(msg.sender, msg.value, a.repaid);

        if (a.repaid >= a.principal + a.fee) {
            a.active = false;
            memberOf[msg.sender].repayments += 1;
            emit AdvanceClosed(msg.sender, a.repaid);
        }
    }

    function advanceOf(address agent) external view returns (Advance memory) {
        return advances[agent];
    }

    // ---------------------------------------------------------------------
    // Default handling
    // ---------------------------------------------------------------------

    function markDelinquent(address _member) external onlyOwner {
        require(memberOf[_member].active, "not member");
        memberOf[_member].delinquent = true;
    }

    /// @notice Forfeit the stake and half the contribution back to the pool.
    function slash(address _member) external onlyOwner {
        Member storage m = memberOf[_member];
        require(m.active && m.delinquent, "not delinquent");
        uint256 stake = stakeOf[_member];
        stakeOf[_member] = 0;
        totalStakes -= stake;
        uint256 contribution = m.contributed / 2;
        m.contributed -= contribution;
        pot += stake + contribution;
        emit Slashed(_member, stake + contribution);
    }

    // ---------------------------------------------------------------------
    // HIP-1215 scheduling
    // ---------------------------------------------------------------------

    function start() external onlyOwner {
        require(round == 0, "already started");
        round = 1;
        _scheduleTick(block.timestamp + roundDuration);
    }

    function setTiming(uint256 _roundDuration, uint256 _auctionDuration, uint256 _minPot) external onlyOwner {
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

    function tick() external {
        require(
            msg.sender == address(this) || msg.sender == owner || msg.sender == address(scheduler),
            "not authorized"
        );

        if (auctionOpen && block.timestamp >= revealEndsAt) {
            closeAuction();
        }
        round += 1;
        emit Tick(round, block.timestamp);

        if (!paused && pot >= minPot && winner == address(0)) {
            _openAuction();
        }

        _scheduleTick(block.timestamp + roundDuration);
    }

    function _scheduleTick(uint256 when) internal {
        bytes memory data = abi.encodeWithSelector(this.tick.selector);
        (int64 rc, ) = scheduler.scheduleCall(address(this), when, SCHEDULED_GAS, 0, data);
        require(rc == SUCCESS, "schedule failed");
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    function getMembers() external view returns (address[] memory) {
        return members;
    }

    function getMember(address _member) external view returns (Member memory) {
        return memberOf[_member];
    }

    function getBid(address _member) external view returns (uint256) {
        return revealedBid[_member];
    }

    function potAfterPayout() external view returns (uint256) {
        return pot;
    }
}
