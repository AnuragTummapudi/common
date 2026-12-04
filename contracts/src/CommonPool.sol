// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal interface to the Hedera Schedule Service (HIP-1215) at 0x16b.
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
contract CommonPool {
    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_DISCOUNT_BPS = 5_000;
    uint256 public constant SCHEDULED_GAS = 2_000_000;
    int64 public constant SUCCESS = 22;

    uint256 public constant BASE_SCORE = 300;
    uint256 public constant MAX_SCORE = 850;
    uint256 public constant MAX_ADVANCE_FEE_BPS = 1_200;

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
    uint256 public minPot = 0.01 ether;

    address[] public members;
    mapping(address => Member) public memberOf;
    mapping(address => uint256) public bidOf;
    mapping(address => uint256) public bidAt;
    mapping(address => Advance) public advances;

    uint256 public round;
    uint256 public pot;
    bool public auctionOpen;
    uint256 public auctionEndsAt;
    address public winner;
    uint256 public discountBps;
    uint256 public payout;

    event Joined(address indexed member);
    event Contributed(address indexed member, uint256 amount, uint256 pot);
    event AuctionOpened(uint256 indexed round, uint256 endsAt);
    event BidPlaced(address indexed member, uint256 discountBps);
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

    function join() external {
        require(!memberOf[msg.sender].active, "already member");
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
        emit Joined(msg.sender);
    }

    function memberCount() external view returns (uint256) {
        return members.length;
    }

    // ---------------------------------------------------------------------
    // Contributions
    // ---------------------------------------------------------------------

    function contribute() external payable {
        require(msg.value > 0, "no value");
        Member storage m = memberOf[msg.sender];
        require(m.active, "not member");
        require(!m.delinquent, "delinquent");
        pot += msg.value;
        m.contributed += msg.value;
        emit Contributed(msg.sender, msg.value, pot);
    }

    // ---------------------------------------------------------------------
    // Auction
    // ---------------------------------------------------------------------

    function openAuction() public onlyOwner {
        _openAuction();
    }

    function _openAuction() internal {
        require(!auctionOpen, "auction open");
        require(pot >= minPot, "pot too small");
        require(winner == address(0), "payout pending");
        auctionOpen = true;
        auctionEndsAt = block.timestamp + auctionDuration;
        emit AuctionOpened(round, auctionEndsAt);
    }

    function bid(uint256 _discountBps) external {
        require(auctionOpen, "auction closed");
        require(block.timestamp < auctionEndsAt, "bidding ended");
        require(_discountBps <= MAX_DISCOUNT_BPS, "discount too high");
        Member storage m = memberOf[msg.sender];
        require(m.active, "not member");
        require(!m.hasWon, "already won");
        require(!m.delinquent, "delinquent");
        Advance storage a = advances[msg.sender];
        require(!(a.active && block.timestamp > a.dueAt), "overdue advance");

        if (bidAt[msg.sender] == 0) {
            bidAt[msg.sender] = block.timestamp;
        }
        bidOf[msg.sender] = _discountBps;
        emit BidPlaced(msg.sender, _discountBps);
    }

    function closeAuction() public {
        require(auctionOpen, "auction closed");
        require(block.timestamp >= auctionEndsAt, "bidding still open");

        address best;
        uint256 bestBid;
        uint256 bestAt;
        bool found;

        uint256 n = members.length;
        for (uint256 i = 0; i < n; i++) {
            address m = members[i];
            if (bidAt[m] == 0) continue; // no bid was placed
            if (memberOf[m].hasWon) continue;
            uint256 b = bidOf[m];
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
    // Advances (revenue-based financing)
    // ---------------------------------------------------------------------

    /// @notice Credit score in [300, 850], derived from on-chain behaviour.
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

    /// @notice Maximum principal the pool will advance to an agent.
    function maxAdvance(address agent) public view returns (uint256) {
        Member storage m = memberOf[agent];
        if (!m.active || m.delinquent) return 0;
        uint256 byHistory = m.contributed * 2;
        uint256 byPot = pot / 4;
        uint256 limit = byHistory < byPot ? byHistory : byPot;
        return limit;
    }

    /// @notice Fee in bps: better scores pay less. 12% at 300, ~7.7% at 850.
    function advanceFeeBps(address agent) public view returns (uint256) {
        uint256 score = creditScore(agent);
        uint256 fee = MAX_ADVANCE_FEE_BPS - (score / 2);
        if (fee < 300) fee = 300;
        return fee;
    }

    function requestAdvance(uint256 amount, uint256 termSeconds) external {
        Member storage m = memberOf[msg.sender];
        require(m.active, "not member");
        require(!m.delinquent, "delinquent");
        require(!advances[msg.sender].active, "advance active");
        require(amount > 0, "no amount");
        require(amount <= maxAdvance(msg.sender), "over limit");
        require(amount <= pot, "insufficient pot");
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

    function slash(address _member) external onlyOwner {
        Member storage m = memberOf[_member];
        require(m.active && m.delinquent, "not delinquent");
        uint256 amount = m.contributed / 2;
        m.contributed -= amount;
        pot += amount;
        emit Slashed(_member, amount);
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
        minPot = _minPot;
    }

    function tick() external {
        require(
            msg.sender == address(this) || msg.sender == owner || msg.sender == address(scheduler),
            "not authorized"
        );

        if (auctionOpen && block.timestamp >= auctionEndsAt) {
            closeAuction();
        }
        round += 1;
        emit Tick(round, block.timestamp);

        if (pot >= minPot && winner == address(0)) {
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
        return bidOf[_member];
    }

    function potAfterPayout() external view returns (uint256) {
        return pot;
    }
}
