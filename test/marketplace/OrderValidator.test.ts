import {expect} from 'chai';
import {ethers} from 'hardhat';
import {sign} from '../utils/order';
import {ERC721} from '../utils/assets';
import {createSimpleOrder} from './test-order';
import {
  FraArtMarketplaceFactory,
  Marketplace,
  MockToken,
  MockTokenFactory,
  NFT721,
  NFT721Factory,
  OrderValidatorTest,
  OrderValidatorTestFactory,
} from '../../typechain';
import {SignerWithAddress} from 'hardhat-deploy-ethers/signers';

describe('OrderValidator', function () {
  const ZERO = '0x0000000000000000000000000000000000000000';
  let acc1: SignerWithAddress;
  let acc2: SignerWithAddress;
  let owner: SignerWithAddress;
  let erc20Token: MockToken;
  let erc1271: NFT721;
  let orderValidator: OrderValidatorTest;
  let marketplace: Marketplace;
  async function initialize() {
    [acc1, acc2, owner] = await ethers.getSigners();

    const OrderValidatorTest: OrderValidatorTestFactory = await ethers.getContractFactory('OrderValidatorTest');
    orderValidator = await OrderValidatorTest.deploy();

    const Marketplace: FraArtMarketplaceFactory = await ethers.getContractFactory('FraArtMarketplace');
    marketplace = await Marketplace.deploy();

    const MockToken: MockTokenFactory = await ethers.getContractFactory('MockToken');
    erc20Token = await MockToken.deploy('Wrapped ETH', 'WETH');
    const Erc721Token: NFT721Factory = await ethers.getContractFactory('NFT721');
    erc1271 = await Erc721Token.connect(owner).deploy(
      'Shiniki',
      'SHINIKI',
      'https://ipfs.shinik.io/ipfs/QmXsqcTGtDCrThWirtQvzzTGNNY3kd38zfbUkbMJw6Y735'
    );
  }

  before(async function () {
    await initialize();
  });

  it("should bypass if the order has salt 0 and msg.sender is order's maker", async function () {
    const {left} = await createSimpleOrder(acc1.address, ZERO, ZERO, ZERO, ZERO, ZERO, ERC721, 1, 1, marketplace);
    left.salt = 0;
    expect(await orderValidator.validateOrder(left, '0x'));
  });

  it("should revert if the order has salt 0 and msg.sender is not order's maker", async function () {
    const {left} = await createSimpleOrder(acc2.address, ZERO, ZERO, ZERO, ZERO, ZERO, ERC721, 1, 1, marketplace);
    left.salt = 0;
    await expect(orderValidator.validateOrder(left, '0x')).to.be.revertedWith('maker is not tx sender');
  });

  it("Should revert if the signer is not order's maker", async function () {
    const {left} = await createSimpleOrder(acc2.address, ZERO, ZERO, ZERO, ZERO, ZERO, ERC721, 1, 1, marketplace);
    const signatures = await sign(left, acc1, ZERO);
    await expect(orderValidator.validateOrder(left, signatures)).to.revertedWith('order signature verification error');
  });
});
