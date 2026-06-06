import {expect} from 'chai';
import {ethers, waffle} from 'hardhat';
const {loadFixture} = waffle;
import {Asset} from '../utils/order';
import {ETH, ERC20, ERC721, enc} from '../utils/assets';
import {createSimpleOrder} from './test-order';
import {
  MockToken,
  NFT721,
  AssetMatcherTest,
  Marketplace,
  MockTokenFactory,
  NFT721Factory,
  AssetMatcherTestFactory,
  FraArtMarketplaceFactory,
} from '../../typechain';
import {SignerWithAddress} from 'hardhat-deploy-ethers/signers';

describe('AssetMatcher', function () {
  let acc1: SignerWithAddress;
  let acc2: SignerWithAddress;
  let owner: SignerWithAddress;
  let erc20Token: MockToken;
  let erc721Token: NFT721;
  let assetMatcher: AssetMatcherTest;
  let marketplace: Marketplace;

  async function initialize() {
    [acc1, acc2, owner] = await ethers.getSigners();
    let MockTokenFactory: MockTokenFactory = await ethers.getContractFactory('MockToken');
    erc20Token = await MockTokenFactory.connect(owner).deploy('test', 'test');
    let NFT721Factory: NFT721Factory = await ethers.getContractFactory('NFT721');
    erc721Token = await NFT721Factory.connect(owner).deploy('test', 'test', 'test');
    let AssetMatcherTestFactory: AssetMatcherTestFactory = await ethers.getContractFactory('AssetMatcherTest');
    assetMatcher = await AssetMatcherTestFactory.connect(owner).deploy();
    let MarketplaceFactory: FraArtMarketplaceFactory = await ethers.getContractFactory('FraArtMarketplace');
    marketplace = await MarketplaceFactory.connect(owner).deploy();
  }

  before(async function () {
    await initialize();
  });

  beforeEach(async function () {});

  describe('matchAssets', function () {
    it('return 0 if order has make asset or take asset not match', async function () {
      const leftAsset = Asset(ERC20, enc(erc20Token.address), '100', '0x', 0);
      const rightAsset = Asset(ETH, '0x', '100', '0x', 0);
      const {left} = await createSimpleOrder(
        acc2.address,
        acc1.address,
        erc721Token.address,
        erc20Token.address,
        acc1.address,
        owner.address,
        ERC721,
        1,
        1,
        marketplace
      );
      const res = await assetMatcher.matchAssetsTest(leftAsset.assetType, rightAsset.assetType, left);
      expect(res[0]).to.be.equal('0x00000000');
    });

    it('return ETH', async function () {
      const leftAsset = Asset(ETH, '0x', '100', '0x', 0);
      const rightAsset = Asset(ETH, '0x', '200', '0x', 0);
      const {left} = await createSimpleOrder(
        acc1.address,
        acc2.address,
        erc721Token.address,
        erc20Token.address,
        acc1.address,
        owner.address,
        ERC721,
        1,
        1,
        marketplace
      );
      const assetResult = await assetMatcher.matchAssetsTest(leftAsset.assetType, rightAsset.assetType, left);
      expect(assetResult[0]).to.be.equal(ETH);
    });

    it('return ERC20 if orderRight is an offer and seller accepts it', async function () {
      const leftAsset = Asset(ETH, '0x', '100', '0x', 0);
      const rightAsset = Asset(ERC20, '0x', '200', '0x', 0);
      const {left} = await createSimpleOrder(
        acc1.address,
        acc2.address,
        erc721Token.address,
        erc20Token.address,
        acc1.address,
        owner.address,
        ERC721,
        1,
        1,
        marketplace
      );
      const assetResult = await assetMatcher
        .connect(acc1)
        .matchAssetsTest(leftAsset.assetType, rightAsset.assetType, left);
      expect(assetResult[0]).to.be.equal(ERC20);
    });

    it('return 0 if token address of 2 asset not match', async function () {
      let leftAsset = Asset(ERC20, enc(erc20Token.address), '100', '0x', 0);
      let rightAsset = Asset(ERC20, enc(erc721Token.address), '100', '0x', 0);
      const {left} = await createSimpleOrder(
        acc1.address,
        acc2.address,
        erc721Token.address,
        erc20Token.address,
        acc1.address,
        owner.address,
        ERC721,
        1,
        1,
        marketplace
      );
      const assetResult = await assetMatcher.matchAssetsTest(leftAsset.assetType, rightAsset.assetType, left);
      expect(assetResult[0]).to.be.equal('0x00000000');
    });
  });
});
