// SPDX-License-Identifier: GPL-3.0-only
pragma solidity ^0.8.17;

import {ERC20} from '@openzeppelin/contracts/token/ERC20/ERC20.sol';
import {IERC20} from '@openzeppelin/contracts/token/ERC20/IERC20.sol';
import {SafeERC20} from '@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol';
import {ERC721Holder} from '@openzeppelin/contracts/token/ERC721/utils/ERC721Holder.sol';
import {IERC721} from '@openzeppelin/contracts/token/ERC721/IERC721.sol';
import {IERC721Metadata} from '@openzeppelin/contracts/token/ERC721/extensions/IERC721Metadata.sol';
import {ReentrancyGuard} from '@openzeppelin/contracts/security/ReentrancyGuard.sol';
import {Strings} from '@openzeppelin/contracts/utils/Strings.sol';
import {SafeERC721} from './SafeERC721.sol';
import {Strings} from '@openzeppelin/contracts/utils/Strings.sol';
import {OpenCollectivePurchase} from './OpenCollectivePurchase.sol';

contract AuctionFractionsImpl is ERC721Holder, ERC20, ReentrancyGuard {
  using SafeERC20 for IERC20;
  using SafeERC721 for IERC721;
  using SafeERC721 for IERC721Metadata;
  using Strings for uint256;

  enum OrderStatus {
    Created,
    Bought,
    Canceled
  }
  struct Order {
    address seller;
    uint256 price;
    uint256 fractionsAmount;
    uint256 fractionFee;
    address buyer;
    OrderStatus status;
  }
  Order[] public orders;
  mapping(address => uint256) public lastOrderId;

  address private openCollectivePurchase;
  address public target;
  uint256 public tokenId;
  uint256 public fractionsCount;
  uint256 public fractionPrice;
  uint256 public initPrice;
  address public paymentToken;
  uint256 public kickoff;
  uint256 public duration;
  uint256 public fee;
  bool public finished;

  uint8 public fractionDecimals;

  bool public released;
  uint256 public cutoff;
  address payable public bidder;
  mapping(address => uint256) public redeemAllowances;
  mapping(uint256 => mapping(address => bool)) public isApproved;
  uint256 public totalRedeemAllowance;

  uint256 public lockedFractions;
  uint256 public lockedAmount;

  string public name_;
  string public symbol_;

  constructor() ERC20('Fractions', 'FRAC') {
    target = address(0); // prevents proxy code from misuse
  }

  function __name()
    public
    view
    returns (
      /*override*/ string memory _name // rename to name() and change name() on ERC20 to virtual to be able to override on deploy
    )
  {
    if (bytes(name_).length != 0) return name_;
    return string(abi.encodePacked(IERC721Metadata(target).safeName(), ' #', tokenId.toString(), ' Fractions'));
  }

  function __symbol()
    public
    view
    returns (
      /*override*/ string memory _symbol // rename to name() and change name() on ERC20 to virtual to be able to override on deploy
    )
  {
    if (bytes(symbol_).length != 0) return symbol_;
    return string(abi.encodePacked(IERC721Metadata(target).safeSymbol(), tokenId.toString()));
  }

  modifier onlyOwner() {
    require(isOwner(msg.sender), 'not owner');
    _;
  }

  modifier onlyHolder() {
    require(balanceOf(msg.sender) > 0 || bidder == msg.sender, 'not enough token balance');
    _;
  }

  modifier onlyBidder() {
    require(msg.sender == bidder, 'not bidder');
    _;
  }

  modifier inAuction() {
    require(kickoff <= block.timestamp && block.timestamp <= cutoff, 'not in auction');
    _;
  }

  modifier afterAuction() {
    require(block.timestamp > cutoff, 'not after auction');
    _;
  }

  modifier inLifetime() {
    require(!finished, 'contract is finished');
    _;
  }

  function initialize(
    address _from,
    address _target,
    uint256 _tokenId,
    string memory _name,
    string memory _symbol,
    uint8 _decimals,
    uint256 _fractionsCount,
    uint256 _fractionPrice,
    address _paymentToken,
    uint256 _kickoff,
    uint256 _duration,
    address _openCollectivePurchase
  ) external {
    require(target == address(0), 'already initialized');
    require(IERC721(_target).ownerOf(_tokenId) == address(this), 'missing token');
    require(_fractionsCount > 0, 'invalid count');
    require((_fractionsCount * _fractionPrice) / _fractionsCount == _fractionPrice, 'price overflow');
    require(_paymentToken != address(this), 'invalid token');
    require(_kickoff <= block.timestamp + 731 days, 'invalid kickoff');
    require(30 minutes <= _duration && _duration <= 731 days, 'invalid duration');
    target = _target;
    tokenId = _tokenId;
    fractionsCount = _fractionsCount * (10 ** _decimals);
    fractionPrice = _fractionPrice / (10 ** _decimals);
    initPrice = fractionPrice;
    paymentToken = _paymentToken;
    kickoff = _kickoff;
    duration = _duration;
    released = false;
    cutoff = type(uint256).max;
    bidder = payable(address(0));
    name_ = _name;
    symbol_ = _symbol;
    fractionDecimals = _decimals;
    _mint(_from, fractionsCount);
    lockedFractions = 0;
    lockedAmount = 0;
    openCollectivePurchase = _openCollectivePurchase;
    orders.push();
  }

  function isOwner(address _from) public view returns (bool _soleOwner) {
    return bidder == address(0) && balanceOf(_from) + lockedFractions == fractionsCount;
  }

  function reservePrice() external view returns (uint256 _reservePrice) {
    return fractionsCount * fractionPrice;
  }

  function bidAmountOf(address _from, uint256 _newFractionPrice) external view onlyHolder returns (uint256 _bidAmount) {
    uint256 _fractionsCount = balanceOf(_from);
    if (bidder == _from) _fractionsCount += lockedFractions;
    return (fractionsCount - _fractionsCount) * _newFractionPrice;
  }

  function updatePrice(uint256 _newFractionPrice) external onlyOwner inLifetime {
    address _from = msg.sender;
    require((fractionsCount * _newFractionPrice) / fractionsCount == _newFractionPrice, 'price overflow');
    uint256 _oldFractionPrice = fractionPrice;
    fractionPrice = _newFractionPrice;
    emit UpdatePrice(_from, _oldFractionPrice, _newFractionPrice);
    OpenCollectivePurchase(payable(openCollectivePurchase)).erc20FractionEventEmitter(address(this));
  }

  function cancel() external nonReentrant onlyOwner inLifetime {
    address _from = msg.sender;
    released = true;
    _burn(_from, balanceOf(_from));
    _burn(address(this), lockedFractions);
    IERC721(target).safeTransfer(_from, tokenId);
    emit Cancel(_from);
    OpenCollectivePurchase(payable(openCollectivePurchase)).erc20FractionEventEmitter(address(this));
    _cleanup();
  }

  function bid(uint256 _newFractionPrice) external payable nonReentrant onlyHolder inLifetime {
    // check if the current bidder
    require(!released, 'missing token');
    if (block.timestamp > cutoff && bidder != address(0)) {
      _bidderClaimBackFractions();
    } else {
      require(kickoff <= block.timestamp && block.timestamp <= cutoff, 'not in auction');
    }
    address payable _from = payable(msg.sender);
    uint256 _value = msg.value;
    uint256 _oldFractionPrice = fractionPrice;
    require((fractionsCount * _newFractionPrice) / fractionsCount == _newFractionPrice, 'price overflow');
    require(
      bidder == address(0) ? _newFractionPrice >= _oldFractionPrice : _newFractionPrice > _oldFractionPrice,
      'invalid new price'
    );

    kickoff = block.timestamp;
    address vault = getVault();

    if (bidder == address(0)) {
      _transfer(address(this), vault, lockedFractions);
    } else {
      if (lockedFractions > 0) {
        _transfer(address(this), bidder, lockedFractions);
        _safeTransfer(paymentToken, bidder, lockedAmount);
      }
    }

    cutoff = block.timestamp + duration;
    bidder = _from;
    fractionPrice = _newFractionPrice;
    uint256 _fractionsCount = balanceOf(_from);
    uint256 _bidAmount = (fractionsCount - _fractionsCount) * _newFractionPrice;
    if (_fractionsCount > 0) _transfer(_from, address(this), _fractionsCount);
    _safeTransferFrom(paymentToken, _from, _value, payable(address(this)), _bidAmount);

    lockedFractions = _fractionsCount;
    lockedAmount = _bidAmount;
    totalRedeemAllowance = 0;

    emit Bid(_from, _oldFractionPrice, _newFractionPrice, _fractionsCount, _bidAmount);
    OpenCollectivePurchase(payable(openCollectivePurchase)).erc20FractionEventEmitter(address(this));
  }

  function approveToRedeem(uint256 approveAmount) external nonReentrant onlyHolder inLifetime {
    require(approveAmount <= balanceOf(msg.sender), 'approve amount is bigger than actual balance');
    require(kickoff <= block.timestamp && block.timestamp <= cutoff, 'approve time expired');
    uint256 oldApproveAmount = redeemAllowances[msg.sender];
    if (!isApproved[cutoff][msg.sender]) {
      oldApproveAmount = 0;
    }
    if (oldApproveAmount > 0) {
      totalRedeemAllowance -= oldApproveAmount;
    }
    redeemAllowances[msg.sender] = approveAmount;
    totalRedeemAllowance += approveAmount;
    isApproved[cutoff][msg.sender] = true;

    emit ApproveToRedeem(msg.sender, approveAmount);
    OpenCollectivePurchase(payable(openCollectivePurchase)).erc20FractionEventEmitter(address(this));
  }

  function redeem() external nonReentrant onlyBidder afterAuction inLifetime {
    require((totalRedeemAllowance + balanceOf(address(this))) >= fractionsCount, 'Not redeemable');
    require(block.timestamp > cutoff, 'redeem time expired');
    address _from = msg.sender;
    require(!released, 'missing token');
    released = true;
    _burn(address(this), lockedFractions);
    IERC721(target).safeTransfer(_from, tokenId);
    emit Redeem(_from);
    OpenCollectivePurchase(payable(openCollectivePurchase)).erc20FractionEventEmitter(address(this));
    _cleanup();
  }

  function bidderClaimBackFractions() public nonReentrant onlyBidder inLifetime {
    _bidderClaimBackFractions();
  }

  function _bidderClaimBackFractions() internal {
    // after auction, bidder can claim fractions back in case neither NFT is not redeem nor maxTimeToRedeem expired
    require(!released, 'missing token');
    require(block.timestamp > cutoff, 'still in redeem time');

    // transfer lockedAmount of fractions to bidder
    _transfer(address(this), bidder, lockedFractions);

    // transfer payment amount to bidder
    _safeTransferFrom(paymentToken, payable(address(this)), lockedAmount, bidder, lockedAmount);

    // reset parameters
    lockedFractions = 0;
    lockedAmount = 0;
    bidder = payable(address(0));
    cutoff = type(uint256).max;
    fractionPrice = initPrice;

    // emit event
    emit BidderClaimBackFractionsEvent(bidder);
    OpenCollectivePurchase(payable(openCollectivePurchase)).erc20FractionEventEmitter(address(this));
  }

  function claim() external nonReentrant onlyHolder afterAuction inLifetime {
    require(released, 'NFT is not claimed');
    address payable _from = payable(msg.sender);
    uint256 _fractionsCount = balanceOf(_from);
    uint256 _claimAmount = _fractionsCount * fractionPrice;
    _burn(_from, _fractionsCount);
    _safeTransfer(paymentToken, _from, _claimAmount);
    emit Claim(_from, _fractionsCount, _claimAmount);
    OpenCollectivePurchase(payable(openCollectivePurchase)).erc20FractionEventEmitter(address(this));
    _cleanup();
  }

  function createOrder(uint256 price, uint256 fractionsAmount) public onlyHolder inLifetime returns (uint256 _orderId) {
    require(fractionsAmount <= balanceOf(msg.sender), 'sale amount exceeds token balance');

    uint256 _lastOrderId = lastOrderId[msg.sender];
    _validateOrder(_lastOrderId);

    _orderId = orders.length;
    orders.push();
    Order storage _order = orders[_orderId];
    _order.seller = msg.sender;
    _order.price = price;
    _order.fractionsAmount = fractionsAmount;
    _order.fractionFee = getFractionFee();
    _order.buyer = address(0);
    _order.status = OrderStatus.Created;
    lastOrderId[msg.sender] = _orderId;
    emit OrderCreated(_orderId, msg.sender, fractionsAmount);
    OpenCollectivePurchase(payable(openCollectivePurchase)).erc20FractionEventEmitter(address(this));
  }

  function cancelOrder(uint256 _orderId) public inLifetime {
    Order storage _order = orders[_orderId];
    require(_order.seller == msg.sender, 'not order owner');
    require(_order.status == OrderStatus.Created, 'invalid order status');
    _order.status = OrderStatus.Canceled;
    emit OrderCanceled(_orderId);
    OpenCollectivePurchase(payable(openCollectivePurchase)).erc20FractionEventEmitter(address(this));
  }

  function buyOrder(uint256 _orderId) public payable nonReentrant inLifetime {
    Order storage _order = orders[_orderId];
    require(_order.fractionsAmount <= balanceOf(_order.seller), 'seller balance is not enough');
    require(msg.sender != _order.seller, 'you are the seller');
    uint256 fractionsAmount = _order.fractionsAmount;

    uint256 fractionsPrice = (fractionsAmount * _order.price);
    require(msg.value >= fractionsPrice, 'not enough value');
    require(_order.status == OrderStatus.Created, 'order has been canceled or bought');
    address vault = getVault();

    uint256 feeValue = (fractionsPrice * _order.fractionFee) / 1e18;
    uint256 netValueForSeller = fractionsPrice - feeValue;
    _order.status = OrderStatus.Bought;
    _order.buyer = msg.sender;
    address seller = payable(_order.seller);

    _transfer(_order.seller, msg.sender, fractionsAmount);
    (bool feeValueSent, ) = payable(vault).call{value: feeValue}('');
    (bool netValueForSellerSent, ) = seller.call{value: netValueForSeller}('');
    require(feeValueSent, 'failed to send fee');
    require(netValueForSellerSent, 'failed to send net value to seller');

    emit OrderBought(_orderId, fractionsAmount, msg.sender);
    OpenCollectivePurchase(payable(openCollectivePurchase)).erc20FractionEventEmitter(address(this));
  }

  function getVault() public view returns (address) {
    address vault = OpenCollectivePurchase(payable(openCollectivePurchase)).vault();
    return vault;
  }

  function getFractionFee() public view returns (uint256) {
    uint256 fractionFee = OpenCollectivePurchase(payable(openCollectivePurchase)).platformFee();
    return fractionFee;
  }

  function _validateOrder(uint256 _orderId) internal {
    if (_orderId > 0) {
      if (orders[_orderId].status == OrderStatus.Created) {
        cancelOrder(_orderId);
      }
    }
  }

  function _cleanup() internal {
    uint256 _fractionsCount = totalSupply();
    if (released && _fractionsCount == 0) {
      finished = true;
    }
  }

  function _safeTransfer(address _token, address payable _to, uint256 _amount) internal {
    if (_token == address(0)) {
      _to.transfer(_amount);
    } else {
      IERC20(_token).safeTransfer(_to, _amount);
    }
  }

  function decimals() public view override returns (uint8) {
    return fractionDecimals;
  }

  function _safeTransferFrom(
    address _token,
    address payable _from,
    uint256 _value,
    address payable _to,
    uint256 _amount
  ) internal {
    if (_token == address(0)) {
      require(_value == _amount, '[_safeTransferFrom] msg.value not equal amount');
      if (_to != address(this)) _to.transfer(_amount);
    } else {
      require(_value == 0, '[_safeTransferFrom] invalid value');
      IERC20(_token).safeTransferFrom(_from, _to, _amount);
    }
  }

  function _beforeTokenTransfer(address from, address to, uint256 amount) internal override {
    super._beforeTokenTransfer(from, to, amount);
    uint256 _lastOrderId = lastOrderId[from];
    _validateOrder(_lastOrderId);
  }

  function _transfer(address from, address to, uint256 amount) internal override {
    super._transfer(from, to, amount);
    OpenCollectivePurchase(payable(openCollectivePurchase)).erc20FractionEventEmitter(address(this));
  }

  function _afterTokenTransfer(address from, address to, uint256 amount) internal override {
    super._afterTokenTransfer(from, to, amount);
    uint256 approveAmount = redeemAllowances[msg.sender];
    if (totalRedeemAllowance >= approveAmount) {
      totalRedeemAllowance -= approveAmount;
      redeemAllowances[msg.sender] = 0;
    }
  }

  event UpdatePrice(address indexed _from, uint256 _oldFractionPrice, uint256 _newFractionPrice);
  event Cancel(address indexed _from);
  event Bid(
    address indexed _from,
    uint256 _oldFractionPrice,
    uint256 _newFractionPrice,
    uint256 _fractionsCount,
    uint256 _bidAmount
  );
  event ApproveToRedeem(address indexed _from, uint256 indexed _approveAmount);
  event Redeem(address indexed _from);
  event Claim(address indexed _from, uint256 _fractionsCount, uint256 _claimAmount);
  event OrderCreated(uint256 indexed _orderId, address indexed _seller, uint256 indexed _fractionsAmount);
  event OrderBought(uint256 indexed _orderId, uint256 _fractionsAmount, address indexed _buyer);
  event OrderCanceled(uint256 indexed _orderId);
  event BidderClaimBackFractionsEvent(address indexed bidder);
  event VaultAndFeeUpdated(address indexed vault, uint256 indexed fee);
}
