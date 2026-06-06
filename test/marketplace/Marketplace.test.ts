import {SignerWithAddress} from 'hardhat-deploy-ethers/signers';
import {
  FraArtMarketplace,
  FraArtMarketplaceFactory,
  LibOrderTest,
  LibOrderTestFactory,
  MockToken,
  MockTokenFactory,
  NFT1155,
  NFT1155Factory,
  NFT721,
  NFT721Factory,
} from '../../typechain';

import {expect} from 'chai';
import {ethers, waffle} from 'hardhat';
const {loadFixture} = waffle;
import {Asset, Order, sign} from '../utils/order';
import {ETH, ERC20, ERC721, enc, ERC1155, ORDER_DATA_V2} from '../utils/assets';
import {createSimpleOrder, createBatchOrder, BatchOrder} from './test-order';
import {BigNumber} from 'ethers';

interface FixtureData {
  owner: SignerWithAddress;
  acc1: SignerWithAddress;
  acc2: SignerWithAddress;
  acc3: SignerWithAddress;
  origin: SignerWithAddress;
  marketplace: FraArtMarketplace;
  erc20Token: MockToken;
  erc721Token: NFT721;
  erc1155Token: NFT1155;
}
type FixtureFunction = () => Promise<FixtureData>;

describe('Marketplace', function () {
  let erc20Token: MockToken;
  let erc721Token: NFT721;
  let erc1155Token: NFT1155;
  let marketplace: FraArtMarketplace;
  let owner: SignerWithAddress;
  let acc1: SignerWithAddress;
  let acc2: SignerWithAddress;
  let acc3: SignerWithAddress;
  let origin: SignerWithAddress;
  let currentFixture: FixtureFunction;
  let fixtureData: FixtureData;
  let libOrder: LibOrderTest;
  async function approve() {
    await erc721Token.connect(acc1).setApprovalForAll(marketplace.address, true);
    await erc1155Token.connect(acc2).setApprovalForAll(marketplace.address, true);
    await erc20Token.connect(acc3).approve(marketplace.address, '100000000000000000000000');
  }

  async function deployFixture() {
    [owner, acc1, acc2, acc3, origin] = await ethers.getSigners();

    const LibOrderTestFactory: LibOrderTestFactory = await ethers.getContractFactory('LibOrderTest');
    libOrder = await LibOrderTestFactory.deploy();
    const Marketplace: FraArtMarketplaceFactory = await ethers.getContractFactory('FraArtMarketplace');
    marketplace = await Marketplace.deploy();

    const MockToken: MockTokenFactory = await ethers.getContractFactory('MockToken');
    erc20Token = await MockToken.deploy('Mock', 'MOCK');
    const Erc721Token: NFT721Factory = await ethers.getContractFactory('NFT721');
    erc721Token = await Erc721Token.connect(origin).deploy(
      'Shiniki',
      'SHINIKI',
      'https://ipfs.shinik.io/ipfs/QmXsqcTGtDCrThWirtQvzzTGNNY3kd38zfbUkbMJw6Y735'
    );

    const Erc1155Token: NFT1155Factory = await ethers.getContractFactory('NFT1155');
    erc1155Token = await Erc1155Token.connect(origin).deploy(
      'Shiniki',
      'SHINIKI',
      'https://ipfs.shinik.io/ipfs/QmXsqcTGtDCrThWirtQvzzTGNNY3kd38zfbUkbMJw6Y735'
    );

    await erc721Token.connect(origin).mint(acc1.address, 10);
    await erc1155Token.connect(origin).mint(acc2.address, 10, 50);
    await erc20Token.connect(owner).transfer(acc3.address, '100000000000000000000000');
    return {
      owner,
      acc1,
      acc2,
      acc3,
      origin,
      marketplace,
      erc20Token,
      erc721Token,
      erc1155Token,
    };
  }

  before(async function () {
    currentFixture = deployFixture;
  });

  beforeEach(async function () {
    fixtureData = await loadFixture(currentFixture);
    owner = fixtureData.owner;
    acc1 = fixtureData.acc1;
    acc2 = fixtureData.acc2;
    acc3 = fixtureData.acc3;
    origin = fixtureData.origin;
    marketplace = fixtureData.marketplace;
    erc20Token = fixtureData.erc20Token;
    erc721Token = fixtureData.erc721Token;
    erc1155Token = fixtureData.erc1155Token;
    await approve();
  });

  describe('cancel', function () {
    let orderLeft: Order;
    let orderRight: Order;
    beforeEach(async function () {
      const {left, right} = await createSimpleOrder(
        acc1.address,
        acc3.address,
        erc721Token.address,
        erc20Token.address,
        origin.address,
        owner.address,
        ERC721,
        1,
        1,
        marketplace
      );
      orderLeft = left;
      orderRight = right;
    });
    it("Should revert if not sent from the order's maker", async function () {
      await expect(marketplace.connect(acc2).cancel(orderLeft)).to.be.revertedWith('not a maker');
    });

    it("Should cancel sell order if sent from the left order's maker", async function () {
      const hashKey = await libOrder.hashKey(orderLeft);
      await expect(marketplace.connect(acc1).cancel(orderLeft))
        .to.emit(marketplace, 'Cancel')
        .withArgs(orderLeft.salt, '0x79b42854', hashKey);
    });

    it('Should cancel offer order if sent from the maker', async function () {
      const hashKey = await libOrder.hashKey(orderRight);
      await expect(marketplace.connect(acc3).cancel(orderRight))
        .to.emit(marketplace, 'Cancel')
        .withArgs(orderLeft.salt, '0x768a5be4', hashKey);
    });

    it('Should revert if canceled twice', async function () {
      await marketplace.connect(acc3).cancel(orderRight);
      await expect(marketplace.connect(acc3).cancel(orderRight)).to.be.revertedWith('already canceled');
    });

    it("Should revert if order's salt = 0 ", async function () {
      orderLeft.salt = 0;
      await expect(marketplace.connect(acc1).cancel(orderLeft)).to.be.revertedWith("0 salt can't be used");
    });
  });

  describe('matchOrders', function () {
    let orderLeft: Order;
    let orderRight: Order;
    beforeEach(async function () {
      const {left, right} = await createSimpleOrder(
        acc1.address,
        acc3.address,
        erc721Token.address,
        erc20Token.address,
        origin.address,
        owner.address,
        ERC721,
        1,
        1,
        marketplace
      );
      orderLeft = left;
      orderRight = right;
    });

    it("Should revert if order left'start time is invalid ", async function () {
      orderLeft.start = new Date().getTime() + 55555;
      const signatureLeft = await sign(orderLeft, acc1, marketplace.address);
      const signatureRight = await sign(orderRight, acc3, marketplace.address);
      await expect(marketplace.matchOrders(orderLeft, signatureLeft, orderRight, signatureRight)).to.be.revertedWith(
        'Order start validation failed'
      );
    });

    it("Should revert if order right'start time is invalid ", async function () {
      orderRight.start = new Date().getTime() + 55555;
      const signatureLeft = await sign(orderLeft, acc1, marketplace.address);
      const signatureRight = await sign(orderRight, acc3, marketplace.address);
      await expect(
        marketplace.connect(acc1).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight)
      ).to.be.revertedWith('Order start validation failed');
    });

    it("Should revert if order left's end time is invalid ", async function () {
      orderLeft.end = 10;
      const signatureLeft = await sign(orderLeft, acc1, marketplace.address);
      const signatureRight = await sign(orderRight, acc3, marketplace.address);
      await expect(
        marketplace.connect(acc1).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight)
      ).to.be.revertedWith('Order end validation failed');
    });

    it("Should revert if order right's end time is invalid ", async function () {
      orderRight.end = 10;
      const signatureLeft = await sign(orderLeft, acc1, marketplace.address);
      const signatureRight = await sign(orderRight, acc3, marketplace.address);
      await expect(
        marketplace.connect(acc1).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight)
      ).to.be.revertedWith('Order end validation failed');
    });

    it("Should revert if the left order's maker not match with the right order's taker", async function () {
      orderRight.taker = acc2.address;
      const signatureLeft = await sign(orderLeft, acc1, marketplace.address);
      const signatureRight = await sign(orderRight, acc3, marketplace.address);
      await expect(
        marketplace.connect(acc1).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight)
      ).to.be.revertedWith('rightOrder.taker verification failed');
    });

    it("Should revert if the right's order maker not match with the left order's taker", async function () {
      orderLeft.taker = acc2.address;
      const signatureLeft = await sign(orderLeft, acc1, marketplace.address);
      const signatureRight = await sign(orderRight, acc3, marketplace.address);
      await expect(
        marketplace.connect(acc1).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight)
      ).to.be.revertedWith('leftOrder.taker verification failed');
    });
  });

  describe('matchAndTransfer', function () {
    let orderLeft: Order;
    let orderRight: Order;
    let signatureLeft: string;
    let signatureRight: string;

    describe('ERC721', function () {
      it('Should revert if right order has invalid takeAsset', async function () {
        const {left, right} = await createSimpleOrder(
          acc1.address,
          acc3.address,
          erc721Token.address,
          erc20Token.address,
          origin.address,
          owner.address,
          ERC721,
          3,
          2,
          marketplace
        );
        signatureLeft = await sign(left, acc1, marketplace.address);
        signatureRight = await sign(right, acc3, marketplace.address);
        await expect(marketplace.connect(acc1).matchOrders(left, signatureLeft, right, signatureRight)).to.revertedWith(
          'erc721 value error'
        );
      });

      it('Should revert if the royalty is higher than 10%', async function () {
        const royalties = [
          {
            account: origin.address,
            value: 2500, // set royalties > 10%
          },
        ];
        const dataENC = await marketplace.encodeNFT(royalties);
        const {left, right} = await createSimpleOrder(
          acc1.address,
          acc3.address,
          erc721Token.address,
          erc20Token.address,
          origin.address,
          owner.address,
          ERC721,
          1,
          1,
          marketplace
        );
        left.makeAsset = Asset(ERC721, dataENC, 1, left.makeAsset.token, left.makeAsset.tokenId);
        right.takeAsset = Asset(ERC721, dataENC, 1, left.makeAsset.token, left.makeAsset.tokenId);
        signatureLeft = await sign(left, acc1, marketplace.address);
        signatureRight = '0x';
        await expect(marketplace.connect(acc3).matchOrders(left, signatureLeft, right, signatureRight)).to.revertedWith(
          'Royalties are too high (>10%)'
        );
      });

      describe('Buy now', function () {
        beforeEach(async function () {
          const {left, right} = await createSimpleOrder(
            acc1.address,
            acc3.address,
            erc721Token.address,
            erc20Token.address,
            origin.address,
            owner.address,
            ERC721,
            1,
            1,
            marketplace
          );
          orderLeft = left;
          orderRight = right;
        });

        it('Buy now with ERC20 Token successfully', async function () {
          // 5% royalties, 10% service fee
          signatureLeft = await sign(orderLeft, acc1, marketplace.address);
          signatureRight = '0x';
          await expect(() =>
            expect(marketplace.connect(acc3).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight))
              .to.emit(marketplace, 'Match')
              .withArgs(
                acc3.address,
                orderLeft.salt,
                '0x78f055d7', // bytes4(keccak256("BUY_NOW"))
                '1000000000000000000',
                '1'
              )
          ).to.changeTokenBalances(
            erc20Token,
            [owner, origin, acc1, acc3],
            [
              ethers.utils.parseEther('0.1'),
              ethers.utils.parseEther('0.05'),
              ethers.utils.parseEther('0.85'),
              ethers.utils.parseEther('-1'),
            ]
          );
          const ownerToken = await erc721Token.ownerOf(1);
          expect(ownerToken).to.be.equal(acc3.address);
        });

        it('Buy now with ETH successfully', async function () {
          orderLeft.takeAsset = Asset(
            ETH,
            '0x',
            '1000000000000000000',
            orderLeft.takeAsset.token,
            orderLeft.takeAsset.tokenId
          ); // 1ETH
          orderRight.makeAsset = Asset(
            ETH,
            '0x',
            '1000000000000000000',
            orderLeft.makeAsset.token,
            orderLeft.makeAsset.tokenId
          );
          signatureLeft = await sign(orderLeft, acc1, marketplace.address);
          signatureRight = '0x';
          let tx;
          await expect(() => {
            tx = marketplace
              .connect(acc3)
              .matchOrders(orderLeft, signatureLeft, orderRight, signatureRight, {value: ethers.utils.parseEther('1')});
            return tx;
          }).to.changeEtherBalances(
            [owner, origin, acc1, acc3],
            [
              ethers.utils.parseEther('0.1'),
              ethers.utils.parseEther('0.05'),
              ethers.utils.parseEther('0.85'),
              ethers.utils.parseEther('-1'),
            ]
          );
          await expect(await tx)
            .to.emit(marketplace, 'Match')
            .withArgs(
              acc3.address,
              orderLeft.salt,
              '0x78f055d7', // bytes4(keccak256("BUY_NOW"))
              '1000000000000000000',
              '1'
            );
          const ownerToken = await erc721Token.ownerOf(1);
          expect(ownerToken).to.be.equal(acc3.address);
        });

        it('Should not overcharge ETH from the buyer', async function () {
          orderLeft.takeAsset = Asset(
            ETH,
            '0x',
            '1000000000000000000',
            orderLeft.takeAsset.token,
            orderLeft.takeAsset.tokenId
          ); // 1ETH
          orderRight.makeAsset = Asset(
            ETH,
            '0x',
            '1000000000000000000',
            orderLeft.makeAsset.token,
            orderLeft.makeAsset.tokenId
          );
          signatureLeft = await sign(orderLeft, acc1, marketplace.address);
          signatureRight = '0x';
          expect(
            async () =>
              await marketplace.connect(acc3).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight, {
                value: ethers.utils.parseEther('2.0'),
              })
          ).to.changeEtherBalances([owner, origin, acc1, acc3], [0.05, 0.05, 0.9, -1]);
        });

        it('Should revert if the msg.value is too low', async function () {
          orderLeft.takeAsset = Asset(
            ETH,
            '0x',
            '1000000000000000000',
            orderLeft.takeAsset.token,
            orderLeft.takeAsset.tokenId
          ); // 1ETH
          orderRight.makeAsset = Asset(
            ETH,
            '0x',
            '1000000000000000000',
            orderLeft.makeAsset.token,
            orderLeft.makeAsset.tokenId
          ); // 0.1 ETH
          signatureLeft = await sign(orderLeft, acc1, marketplace.address);
          signatureRight = '0x';
          await expect(
            marketplace.connect(acc3).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight, {
              value: ethers.utils.parseEther('0.1'),
            })
          ).to.revertedWith('transfer failed');
        });

        it('Should revert if the left order is modified', async function () {
          signatureLeft = await sign(orderLeft, acc1, marketplace.address);
          orderLeft.takeAsset = Asset(
            ETH,
            '0x',
            '3000000000000000000',
            orderLeft.takeAsset.token,
            orderLeft.takeAsset.tokenId
          ); // 1ETH
          orderRight.makeAsset = Asset(
            ETH,
            '0x',
            '3000000000000000000',
            orderLeft.makeAsset.token,
            orderLeft.makeAsset.tokenId
          ); // 0.1 ETH

          signatureRight = '0x';
          await expect(
            marketplace.connect(acc3).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight, {
              value: ethers.utils.parseEther('0.1'),
            })
          ).to.revertedWith('order signature verification error');
        });
      });

      describe('Accept offer', function () {
        beforeEach(async function () {
          const {left, right} = await createSimpleOrder(
            acc1.address,
            acc3.address,
            erc721Token.address,
            erc20Token.address,
            origin.address,
            owner.address,
            ERC721,
            1,
            1,
            marketplace
          );
          orderLeft = left;
          orderRight = right;
        });
        // check if buyer not have enought ETH/ERC20 when seller accept offer
        // check if buyer not have enought ETH/ERC20 when seller accept offer
        // check if buyer not have enought ETH/ERC20 when seller accept offer
        it('Accept offer with higher price while listing', async function () {
          // seller set item on sale
          orderLeft.takeAsset = Asset(
            ERC20,
            enc(erc20Token.address),
            '1000000000000000000',
            orderLeft.takeAsset.token,
            orderLeft.takeAsset.tokenId
          );
          // buyer makes offer 2 token
          orderRight.makeAsset = Asset(
            ERC20,
            enc(erc20Token.address),
            '2000000000000000000',
            orderLeft.makeAsset.token,
            orderLeft.makeAsset.tokenId
          ); // 2 ETH
          signatureLeft = await sign(orderLeft, acc1, marketplace.address);
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          await expect(() =>
            expect(marketplace.connect(acc1).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight))
              .to.emit(marketplace, 'Match')
              .withArgs(
                acc1.address,
                orderLeft.salt,
                '0xdfc7d6a0', // bytes4(keccak256("ACCEPT_OFFER"))
                '2000000000000000000',
                '1'
              )
          ).to.changeTokenBalances(
            erc20Token,
            [owner, origin, acc1, acc3],
            [
              ethers.utils.parseEther('0.2'),
              ethers.utils.parseEther('0.1'),
              ethers.utils.parseEther('1.7'),
              ethers.utils.parseEther('-2'),
            ]
          );
          const ownerToken = await erc721Token.ownerOf(1);
          expect(ownerToken).to.be.equal(acc3.address);
        });

        it('Accept offer with lower price while listing', async function () {
          // seller set item on sale
          orderLeft.takeAsset = Asset(
            ERC20,
            enc(erc20Token.address),
            '1000000000000000000',
            orderLeft.takeAsset.token,
            orderLeft.takeAsset.tokenId
          );
          // buyer makes offer 0.1
          // buyer makes offer 0.1
          // buyer makes offer 0.1
          orderRight.makeAsset = Asset(
            ERC20,
            enc(erc20Token.address),
            '100000000000000000',
            orderLeft.makeAsset.token,
            orderLeft.makeAsset.tokenId
          );
          signatureLeft = await sign(orderLeft, acc1, marketplace.address);
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          await expect(() =>
            expect(marketplace.connect(acc1).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight))
              .to.emit(marketplace, 'Match')
              .withArgs(
                acc1.address,
                orderLeft.salt,
                '0xdfc7d6a0', // bytes4(keccak256("ACCEPT_OFFER"))
                '100000000000000000',
                '1'
              )
          ).to.changeTokenBalances(
            erc20Token,
            [owner, origin, acc1, acc3],
            [
              ethers.utils.parseEther('0.01'),
              ethers.utils.parseEther('0.005'),
              ethers.utils.parseEther('0.085'),
              ethers.utils.parseEther('-0.1'),
            ]
          );
          const ownerToken = await erc721Token.ownerOf(1);
          expect(ownerToken).to.be.equal(acc3.address);
        });

        it('Accept offer without listing', async function () {
          // seller set item on Make Offer
          // seller set item on Make Offer
          // seller set item on Make Offer
          orderLeft.takeAsset = Asset(
            ERC20,
            enc(erc20Token.address),
            '0',
            orderLeft.takeAsset.token,
            orderLeft.takeAsset.tokenId
          );
          // buyer makes offer 1 token
          orderRight.makeAsset = Asset(
            ERC20,
            enc(erc20Token.address),
            '100000000000000000',
            orderLeft.makeAsset.token,
            orderLeft.makeAsset.tokenId
          );
          signatureLeft = '0x';
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          await expect(() =>
            expect(marketplace.connect(acc1).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight))
              .to.emit(marketplace, 'Match')
              .withArgs(
                acc1.address,
                orderLeft.salt,
                '0xdfc7d6a0', // bytes4(keccak256("ACCEPT_OFFER"))
                '100000000000000000',
                '1'
              )
          ).to.changeTokenBalances(
            erc20Token,
            [owner, origin, acc1, acc3],
            [
              ethers.utils.parseEther('0.01'),
              ethers.utils.parseEther('0.005'),
              ethers.utils.parseEther('0.085'),
              ethers.utils.parseEther('-0.1'),
            ]
          );
          const ownerToken = await erc721Token.ownerOf(1);
          expect(ownerToken).to.be.equal(acc3.address);
        });
      });

      describe('Auction', function () {
        beforeEach(async function () {
          const {left, right} = await createSimpleOrder(
            acc1.address,
            acc3.address,
            erc721Token.address,
            erc20Token.address,
            origin.address,
            owner.address,
            ERC721,
            1,
            1,
            marketplace
          );
          left.start = Math.floor(Date.now() / 1000) - 3600;
          left.end = Math.floor(Date.now() / 1000) + 3600 * 24;
          left.dataType = ORDER_DATA_V2;
          right.start = Math.floor(Date.now() / 1000) - 500;
          right.end = Math.floor(Date.now() / 1000) + 3600 * 24;
          orderLeft = left;
          orderRight = right;
        });

        it('Auction failed with auction not start', async function () {
          // 5% royalties, 10% service fee
          const newOrderLeft = orderLeft;
          newOrderLeft.start = Math.floor(Date.now() / 1000) + 3600;
          signatureLeft = await sign(newOrderLeft, acc1, marketplace.address);
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          await expect(
            marketplace.connect(acc1).auctionOrder(orderLeft, signatureLeft, orderRight, signatureRight)
          ).to.be.revertedWith('Order start validation failed');
        });

        it('Auction failed with auction ended', async function () {
          // 5% royalties, 10% service fee
          const newOrderLeft = orderLeft;
          newOrderLeft.end = Math.floor(Date.now() / 1000) - 3600;
          signatureLeft = await sign(newOrderLeft, acc1, marketplace.address);
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          await expect(
            marketplace.connect(acc1).auctionOrder(orderLeft, signatureLeft, orderRight, signatureRight)
          ).to.be.revertedWith('Order end validation failed');
        });

        it('Auction failed with bid ended', async function () {
          // 5% royalties, 10% service fee
          const newOrderRight = orderRight;
          newOrderRight.end = Math.floor(Date.now() / 1000) - 300;
          signatureLeft = await sign(orderLeft, acc1, marketplace.address);
          signatureRight = await sign(newOrderRight, acc3, marketplace.address);
          await expect(
            marketplace.connect(acc1).auctionOrder(orderLeft, signatureLeft, orderRight, signatureRight)
          ).to.be.revertedWith('Order end validation failed');
        });

        it('Auction with ERC20 Token successfully', async function () {
          // 5% royalties, 10% service fee
          signatureLeft = '0x';
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          await expect(() =>
            expect(marketplace.connect(acc1).auctionOrder(orderLeft, signatureLeft, orderRight, signatureRight))
              .to.emit(marketplace, 'MatchAuction')
              .withArgs(acc1.address, orderLeft.salt, orderRight.salt, '1', '1000000000000000000')
          ).to.changeTokenBalances(
            erc20Token,
            [owner, origin, acc1, acc3],
            [
              ethers.utils.parseEther('0.1'),
              ethers.utils.parseEther('0.05'),
              ethers.utils.parseEther('0.85'),
              ethers.utils.parseEther('-1'),
            ]
          );
          const ownerToken = await erc721Token.ownerOf(1);
          expect(ownerToken).to.be.equal(acc3.address);
        });

        it('Auto auction successfully with trusted address', async function () {
          await marketplace.connect(owner).setTrustedParty(acc2.address);
          signatureLeft = await sign(orderLeft, acc1, marketplace.address);
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          let tx;
          await expect(() => {
            tx = marketplace.connect(acc2).auctionOrder(orderLeft, signatureLeft, orderRight, signatureRight);
            return tx;
          }).to.changeTokenBalances(
            erc20Token,
            [owner, origin, acc1, acc3],
            [
              ethers.utils.parseEther('0.1'),
              ethers.utils.parseEther('0.05'),
              ethers.utils.parseEther('0.85'),
              ethers.utils.parseEther('-1'),
            ]
          );
          await expect(await tx)
            .to.emit(marketplace, 'MatchAuction')
            .withArgs(acc1.address, orderLeft.salt, orderRight.salt, '1', '1000000000000000000');
          const ownerToken = await erc721Token.ownerOf(1);
          expect(ownerToken).to.be.equal(acc3.address);
        });

        it('Auto auction failed with trusted address not match', async function () {
          signatureLeft = await sign(orderLeft, acc1, marketplace.address);
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          await expect(
            marketplace.connect(acc2).auctionOrder(orderLeft, signatureLeft, orderRight, signatureRight)
          ).to.be.revertedWith('Not Trusted party nor the owner');
        });

        it('Auction with ERC20 Token failed ', async function () {
          // 5% royalties, 10% service fee
          signatureLeft = await sign(orderLeft, acc1, marketplace.address);
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          await expect(() =>
            expect(marketplace.connect(acc1).auctionOrder(orderLeft, signatureLeft, orderRight, signatureRight))
              .to.emit(marketplace, 'MatchAuction')
              .withArgs(acc1.address, orderLeft.salt, orderRight.salt, '1', '1000000000000000000')
          ).to.changeTokenBalances(
            erc20Token,
            [owner, origin, acc1, acc3],
            [
              ethers.utils.parseEther('0.1'),
              ethers.utils.parseEther('0.05'),
              ethers.utils.parseEther('0.85'),
              ethers.utils.parseEther('-1'),
            ]
          );
          const ownerToken = await erc721Token.ownerOf(1);
          expect(ownerToken).to.be.equal(acc3.address);
        });

        it('Should revert if the left order is modified', async function () {
          signatureLeft = '0x';
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          orderRight.makeAsset = Asset(
            ETH,
            '0x',
            '3000000000000000000',
            orderLeft.makeAsset.token,
            orderLeft.makeAsset.tokenId
          );

          await expect(
            marketplace.connect(acc1).auctionOrder(orderLeft, signatureLeft, orderRight, signatureRight)
          ).to.revertedWith('order signature verification error');
        });
      });

      describe('Buy Bulk', function () {
        let batchOrder: BatchOrder[];
        beforeEach(async function () {
          batchOrder = await createBatchOrder(
            acc1,
            acc3.address,
            erc721Token.address,
            erc20Token.address,
            origin.address,
            owner.address,
            ERC721,
            1,
            1,
            marketplace
          );
        });

        it('Buy now with ERC20 Token successfully', async function () {
          // 5% royalties, 10% service fee
          await expect(() => marketplace.connect(acc3).matchBatchOrders(batchOrder)).to.changeTokenBalances(
            erc20Token,
            [owner, origin, acc1, acc3],
            [
              ethers.utils.parseEther('0.3'),
              ethers.utils.parseEther('0.15'),
              ethers.utils.parseEther('2.55'),
              ethers.utils.parseEther('-3'),
            ]
          );
          const ownerToken1 = await erc721Token.ownerOf(1);
          expect(ownerToken1).to.be.equal(acc3.address);
          const ownerToken2 = await erc721Token.ownerOf(2);
          expect(ownerToken2).to.be.equal(acc3.address);
          const ownerToken3 = await erc721Token.ownerOf(3);
          expect(ownerToken3).to.be.equal(acc3.address);
        });

        it('Buy now with ETH and ERC20 successfully', async function () {
          batchOrder[0].orderLeft.takeAsset = Asset(
            ETH,
            '0x',
            '1000000000000000000',
            batchOrder[0].orderLeft.takeAsset.token,
            batchOrder[0].orderLeft.takeAsset.tokenId
          ); // 1ETH
          batchOrder[0].orderRight.makeAsset = Asset(
            ETH,
            '0x',
            '1000000000000000000',
            batchOrder[0].orderLeft.makeAsset.token,
            batchOrder[0].orderLeft.makeAsset.tokenId
          );
          batchOrder[0].signatureLeft = await sign(batchOrder[0].orderLeft, acc1, marketplace.address);
          let tx;
          await expect(() => {
            tx = marketplace.connect(acc3).matchBatchOrders(batchOrder, {value: ethers.utils.parseEther('1')});
            return tx;
          }).to.changeEtherBalances(
            [owner, origin, acc1, acc3],
            [
              ethers.utils.parseEther('0.1'),
              ethers.utils.parseEther('0.05'),
              ethers.utils.parseEther('0.85'),
              ethers.utils.parseEther('-1'),
            ]
          );
          const ownerToken1 = await erc721Token.ownerOf(1);
          expect(ownerToken1).to.be.equal(acc3.address);
          const ownerToken2 = await erc721Token.ownerOf(2);
          expect(ownerToken2).to.be.equal(acc3.address);
          const ownerToken3 = await erc721Token.ownerOf(3);
          expect(ownerToken3).to.be.equal(acc3.address);
        });

        it('Should not overcharge ETH from the buyer', async function () {
          orderLeft.takeAsset = Asset(
            ETH,
            '0x',
            '1000000000000000000',
            orderLeft.takeAsset.token,
            orderLeft.takeAsset.tokenId
          ); // 1ETH
          orderRight.makeAsset = Asset(
            ETH,
            '0x',
            '1000000000000000000',
            orderLeft.makeAsset.token,
            orderLeft.makeAsset.tokenId
          );
          expect(
            async () =>
              await marketplace.connect(acc3).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight, {
                value: ethers.utils.parseEther('2.0'),
              })
          ).to.changeEtherBalances([owner, origin, acc1, acc3], [0.05, 0.05, 0.9, -1]);
        });

        it('Should revert if the msg.value is too low', async function () {
          batchOrder[0].orderLeft.takeAsset = Asset(
            ETH,
            '0x',
            '1000000000000000000',
            batchOrder[0].orderLeft.takeAsset.token,
            batchOrder[0].orderLeft.takeAsset.tokenId
          ); // 1ETH
          batchOrder[0].orderRight.makeAsset = Asset(
            ETH,
            '0x',
            '1000000000000000000',
            batchOrder[0].orderLeft.makeAsset.token,
            batchOrder[0].orderLeft.makeAsset.tokenId
          ); // 0.1 ETH
          batchOrder[0].signatureLeft = await sign(batchOrder[0].orderLeft, acc1, marketplace.address);
          await expect(
            marketplace.connect(acc3).matchBatchOrders(batchOrder, {value: ethers.utils.parseEther('0.1')})
          ).to.revertedWith('transfer failed');
        });

        it('Should revert if the left order is modified', async function () {
          batchOrder[0].orderLeft.takeAsset = Asset(
            ETH,
            '0x',
            '3000000000000000000',
            batchOrder[0].orderLeft.takeAsset.token,
            batchOrder[0].orderLeft.takeAsset.tokenId
          ); // 1ETH
          batchOrder[0].orderRight.makeAsset = Asset(
            ETH,
            '0x',
            '3000000000000000000',
            batchOrder[0].orderLeft.makeAsset.token,
            batchOrder[0].orderLeft.makeAsset.tokenId
          ); // 0.1 ETH

          signatureRight = '0x';
          await expect(
            marketplace.connect(acc3).matchBatchOrders(batchOrder, {value: ethers.utils.parseEther('0.1')})
          ).to.revertedWith('order signature verification error');
        });
      });
    });

    describe('ERC1155', function () {
      describe('Buy now', function () {
        let orderLeft: Order;
        let orderRight: Order;
        let signatureLeft: string;
        let signatureRight: string;
        before(async function () {
          const {left, right} = await createSimpleOrder(
            acc2.address,
            acc3.address,
            erc1155Token.address,
            erc20Token.address,
            origin.address,
            owner.address,
            ERC1155,
            100,
            5,
            marketplace
          );
          orderLeft = left;
          orderRight = right;
        });

        it('Buy now with ERC20 Token successfully', async function () {
          const sellerBalanceBefore = await erc1155Token.balanceOf(acc2.address, 1);
          const buyerBalanceBefore = await erc1155Token.balanceOf(acc3.address, 1);
          signatureLeft = await sign(orderLeft, acc2, marketplace.address);
          signatureRight = '0x';
          await expect(() =>
            expect(marketplace.connect(acc3).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight))
              .to.emit(marketplace, 'Match')
              .withArgs(
                acc3.address,
                orderLeft.salt,
                '0x78f055d7', // bytes4(keccak256("BUY_NOW"))
                '50000000000000000',
                '5'
              )
          ).to.changeTokenBalances(
            erc20Token,
            [owner, origin, acc2, acc3],
            [
              ethers.utils.parseEther('0.005'),
              ethers.utils.parseEther('0.0025'),
              ethers.utils.parseEther('0.0425'),
              ethers.utils.parseEther('-0.05'),
            ]
          );
          const sellerBalanceAfter: BigNumber = await erc1155Token.balanceOf(acc2.address, 1);
          const buyerBalanceAfter = await erc1155Token.balanceOf(acc3.address, 1);
          expect(sellerBalanceAfter).to.be.equal(sellerBalanceBefore.sub(5));
          expect(buyerBalanceAfter).to.be.equal(buyerBalanceBefore.add(5));
        });

        it('Buy now with ETH successfully', async function () {
          const sellerBalanceBefore = await erc1155Token.balanceOf(acc2.address, 1);
          const buyerBalanceBefore = await erc1155Token.balanceOf(acc3.address, 1);
          orderLeft.takeAsset = Asset(
            ETH,
            '0x',
            '1000000000000000000',
            orderLeft.takeAsset.token,
            orderLeft.takeAsset.tokenId
          ); // 1ETH
          orderRight.makeAsset = Asset(
            ETH,
            '0x',
            '50000000000000000',
            orderLeft.makeAsset.token,
            orderLeft.makeAsset.tokenId
          );
          signatureLeft = await sign(orderLeft, acc2, marketplace.address);
          signatureRight = '0x';
          let tx;
          await expect(() => {
            tx = marketplace.connect(acc3).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight, {
              value: ethers.utils.parseEther('0.05'),
            });
            return tx;
          }).to.changeEtherBalances(
            [owner, origin, acc2, acc3],
            [
              ethers.utils.parseEther('0.005'),
              ethers.utils.parseEther('0.0025'),
              ethers.utils.parseEther('0.0425'),
              ethers.utils.parseEther('-0.05'),
            ]
          );
          await expect(await tx)
            .to.emit(marketplace, 'Match')
            .withArgs(
              acc3.address,
              orderLeft.salt,
              '0x78f055d7', // bytes4(keccak256("BUY_NOW"))
              '50000000000000000',
              '5'
            );
          const sellerBalanceAfter: BigNumber = await erc1155Token.balanceOf(acc2.address, 1);
          const buyerBalanceAfter: BigNumber = await erc1155Token.balanceOf(acc3.address, 1);
          expect(sellerBalanceAfter).to.be.equal(sellerBalanceBefore.sub(5));
          expect(buyerBalanceAfter).to.be.equal(buyerBalanceBefore.add(5));
        });

        it('Should revert if buyer buys more than quantity that the seller set', async function () {
          const {left, right} = await createSimpleOrder(
            acc2.address,
            acc3.address,
            erc1155Token.address,
            erc20Token.address,
            origin.address,
            owner.address,
            ERC1155,
            100,
            101,
            marketplace
          );
          orderLeft = left;
          orderRight = right;
          signatureLeft = await sign(orderLeft, acc2, marketplace.address);
          signatureRight = '0x';
          await expect(
            marketplace.connect(acc3).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight)
          ).to.be.revertedWith('fillLeft: unable to fill');
        });
      });

      describe('Accept offer', function () {
        beforeEach(async function () {
          const {left, right} = await createSimpleOrder(
            acc2.address,
            acc3.address,
            erc1155Token.address,
            erc20Token.address,
            origin.address,
            owner.address,
            ERC1155,
            100,
            5,
            marketplace
          );
          orderLeft = left;
          orderRight = right;
        });
        // check if buyer not have enought ETH/ERC20 when seller accept offer
        it('Accept offer with higher price while listing', async function () {
          const sellerBalanceBefore = await erc1155Token.balanceOf(acc2.address, 1);
          const buyerBalanceBefore = await erc1155Token.balanceOf(acc3.address, 1);
          // seller set item on Make Offer with min = 0
          orderLeft.takeAsset = Asset(
            ERC20,
            enc(erc20Token.address),
            '1000000000000000000',
            orderLeft.takeAsset.token,
            orderLeft.takeAsset.tokenId
          );
          // buyer makes offer 5 token
          orderRight.makeAsset = Asset(
            ERC20,
            enc(erc20Token.address),
            '2000000000000000000',
            orderLeft.makeAsset.token,
            orderLeft.makeAsset.tokenId
          );
          signatureLeft = await sign(orderLeft, acc2, marketplace.address);
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          await expect(() =>
            expect(marketplace.connect(acc2).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight))
              .to.emit(marketplace, 'Match')
              .withArgs(
                acc2.address,
                orderLeft.salt,
                '0xdfc7d6a0', // bytes4(keccak256("ACCEPT_OFFER"))
                '2000000000000000000',
                '5'
              )
          ).to.changeTokenBalances(
            erc20Token,
            [owner, origin, acc2, acc3],
            [
              ethers.utils.parseEther('0.2'),
              ethers.utils.parseEther('0.1'),
              ethers.utils.parseEther('1.7'),
              ethers.utils.parseEther('-2'),
            ]
          );
          const sellerBalanceAfter: BigNumber = await erc1155Token.balanceOf(acc2.address, 1);
          const buyerBalanceAfter: BigNumber = await erc1155Token.balanceOf(acc3.address, 1);
          expect(sellerBalanceAfter).to.be.equal(sellerBalanceBefore.sub(5));
          expect(buyerBalanceAfter).to.be.equal(buyerBalanceBefore.add(5));
        });

        it('Accept offer with lower price while listing', async function () {
          const sellerBalanceBefore = await erc1155Token.balanceOf(acc2.address, 1);
          const buyerBalanceBefore = await erc1155Token.balanceOf(acc3.address, 1);
          // seller set item on Make Offer with min = 0
          orderLeft.takeAsset = Asset(
            ERC20,
            enc(erc20Token.address),
            '1000000000000000000',
            orderLeft.takeAsset.token,
            orderLeft.takeAsset.tokenId
          );
          // buyer makes offer 2 token
          orderRight.makeAsset = Asset(
            ERC20,
            enc(erc20Token.address),
            '100000000000000000',
            orderLeft.makeAsset.token,
            orderLeft.makeAsset.tokenId
          );
          signatureLeft = await sign(orderLeft, acc2, marketplace.address);
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          await expect(() =>
            expect(marketplace.connect(acc2).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight))
              .to.emit(marketplace, 'Match')
              .withArgs(
                acc2.address,
                orderLeft.salt,
                '0xdfc7d6a0', // bytes4(keccak256("ACCEPT_OFFER"))
                '100000000000000000',
                '5'
              )
          ).to.changeTokenBalances(
            erc20Token,
            [owner, origin, acc2, acc3],
            [
              ethers.utils.parseEther('0.01'),
              ethers.utils.parseEther('0.005'),
              ethers.utils.parseEther('0.085'),
              ethers.utils.parseEther('-0.1'),
            ]
          );

          const sellerBalanceAfter: BigNumber = await erc1155Token.balanceOf(acc2.address, 1);
          const buyerBalanceAfter: BigNumber = await erc1155Token.balanceOf(acc3.address, 1);
          expect(sellerBalanceAfter).to.be.equal(sellerBalanceBefore.sub(5));
          expect(buyerBalanceAfter).to.be.equal(buyerBalanceBefore.add(5));
        });

        it('Accept offer without listing', async function () {
          const sellerBalanceBefore = await erc1155Token.balanceOf(acc2.address, 1);
          const buyerBalanceBefore = await erc1155Token.balanceOf(acc3.address, 1);
          // seller set item on Make Offer with min = 0
          orderLeft.takeAsset = Asset(
            ERC20,
            enc(erc20Token.address),
            '0',
            orderLeft.takeAsset.token,
            orderLeft.takeAsset.tokenId
          );
          // buyer makes offer 2 token
          orderRight.makeAsset = Asset(
            ERC20,
            enc(erc20Token.address),
            '100000000000000000',
            orderLeft.makeAsset.token,
            orderLeft.makeAsset.tokenId
          );
          signatureLeft = '0x';
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          await expect(() =>
            expect(marketplace.connect(acc2).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight))
              .to.emit(marketplace, 'Match')
              .withArgs(
                acc2.address,
                orderLeft.salt,
                '0xdfc7d6a0', // bytes4(keccak256("ACCEPT_OFFER"))
                '100000000000000000',
                '5'
              )
          ).to.changeTokenBalances(
            erc20Token,
            [owner, origin, acc2, acc3],
            [
              ethers.utils.parseEther('0.01'),
              ethers.utils.parseEther('0.005'),
              ethers.utils.parseEther('0.085'),
              ethers.utils.parseEther('-0.1'),
            ]
          );
          const sellerBalanceAfter = await erc1155Token.balanceOf(acc2.address, 1);
          const buyerBalanceAfter = await erc1155Token.balanceOf(acc3.address, 1);
          expect(sellerBalanceAfter).to.be.equal(sellerBalanceBefore.sub(5));
          expect(buyerBalanceAfter).to.be.equal(buyerBalanceBefore.add(5));
        });

        it('Should revert if buyer buys more than quantity that the seller set', async function () {
          const {left, right} = await createSimpleOrder(
            acc2.address,
            acc3.address,
            erc1155Token.address,
            erc20Token.address,
            origin.address,
            owner.address,
            ERC1155,
            100,
            101,
            marketplace
          );
          orderLeft = left;
          orderRight = right;
          signatureLeft = await sign(orderLeft, acc2, marketplace.address);
          signatureRight = await sign(orderRight, acc3, marketplace.address);
          await expect(
            marketplace.connect(acc2).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight)
          ).to.be.revertedWith('fillLeft: unable to fill');
        });
      });
    });
  });

  describe('getFillSetNew', function () {
    let orderLeft: Order;
    let orderRight: Order;
    beforeEach(async function () {
      const {left, right} = await createSimpleOrder(
        acc2.address,
        acc3.address,
        erc1155Token.address,
        erc20Token.address,
        origin.address,
        owner.address,
        ERC1155,
        100,
        5,
        marketplace
      );
      orderLeft = left;
      orderRight = right;
    });
    it('Should revert if left order or right order is filled asset 0 token', async function () {
      orderLeft.takeAsset = Asset(
        ERC20,
        enc(erc20Token.address),
        '0',
        orderLeft.takeAsset.token,
        orderLeft.takeAsset.tokenId
      );
      orderRight.makeAsset = Asset(
        ERC20,
        enc(erc20Token.address),
        '0',
        orderLeft.makeAsset.token,
        orderLeft.makeAsset.tokenId
      );
      const signatureLeft = await sign(orderLeft, acc2, marketplace.address);
      const signatureRight = '0x';
      await expect(
        marketplace.connect(acc3).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight)
      ).to.be.revertedWith('nothing to fill');
    });

    it('Should record the state of the order made', async function () {
      const signatureLeft = await sign(orderLeft, acc2, marketplace.address);
      const signatureRight = '0x';
      await marketplace.connect(acc3).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight);
      const leftOrderKeyHash = await libOrder.hashKey(orderLeft);
      const rightOrderKeyHash_1 = await libOrder.hashKey(orderRight);
      expect((await marketplace.fills(leftOrderKeyHash)).toNumber()).to.equal(5);
      expect((await marketplace.fills(rightOrderKeyHash_1)).toNumber()).to.equal(5);

      orderRight.salt = new Date().getTime() + 100;
      await marketplace.connect(acc3).matchOrders(orderLeft, signatureLeft, orderRight, signatureRight);
      const rightOrderKeyHash_2 = await libOrder.hashKey(orderRight);
      expect((await marketplace.fills(leftOrderKeyHash)).toNumber()).to.equal(10);
      expect((await marketplace.fills(rightOrderKeyHash_2)).toNumber()).to.equal(5);
    });
  });

  describe('matchAssets', function () {
    let orderLeft: Order;
    let orderRight: Order;
    let signatureLeft;
    let signatureRight;

    beforeEach(async function () {
      const {left, right} = await createSimpleOrder(
        acc1.address,
        acc3.address,
        erc721Token.address,
        erc20Token.address,
        origin.address,
        owner.address,
        ERC721,
        1,
        1,
        marketplace
      );
      orderLeft = left;
      orderRight = right;
    });
    // return the asset type of the seller
    it('Should revert if make asset of the left order is not match with take asset of the right order ', async function () {
      orderRight.takeAsset = orderRight.makeAsset;
      signatureLeft = await sign(orderLeft, acc1, marketplace.address);
      signatureRight = await sign(orderRight, acc3, marketplace.address);
      await expect(marketplace.matchOrders(orderLeft, signatureLeft, orderRight, signatureRight)).to.revertedWith(
        "assets don't match"
      );
    });

    it('Should revert if take asset of the left order is not match with make asset of the right order ', async function () {
      orderRight.makeAsset = orderRight.takeAsset;
      signatureLeft = await sign(orderLeft, acc1, marketplace.address);
      signatureRight = await sign(orderRight, acc3, marketplace.address);
      await expect(marketplace.matchOrders(orderLeft, signatureLeft, orderRight, signatureRight)).to.revertedWith(
        "assets don't match"
      );
    });
  });
});
