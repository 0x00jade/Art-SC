import {assert, expect} from 'chai';
import {ethers} from 'hardhat';
import {
  DummyNFT,
  DummyNFTFactory,
  OpenCollectivePurchase,
  OpenCollectivePurchaseFactory,
  AuctionFractionsImpl,
  AuctionFractionsImplFactory,
  AuctionFractionalizer,
  AuctionFractionalizerFactory,
} from '../typechain';
import {SignerWithAddress} from 'hardhat-deploy-ethers/signers';
import {BigNumber} from 'ethers';
import {formatEther, parseEther} from 'ethers/lib/utils';

const MAX_UNIT = '115792089237316195423570985008687907853269984665640564039457584007913129639935'

describe('AuctionFractionsImpl Contract Test', async function () {
  let ZERO_ADDRESS: string;
  let [tester, alice, bob]: SignerWithAddress[] = [];
  let openCollectivePurchase: OpenCollectivePurchase;
  let dummyNft: DummyNFT;
  let auctionFractionsImpl: AuctionFractionsImpl;
  let auctionFractionalizer: AuctionFractionalizer;
  let auctionFractions: AuctionFractionsImpl;
  let fee: string;
  let vault: string;
  let name: string;
  let symbol: string;
  let uri: string;
  let tokenId: number;
  let listed: boolean;
  let extension: number;
  let priceMultiplier: number;
  let type: string;
  let duration: number;
  let extra: string;
  let listingInfo: any;
  let targetAmount: number;
  let joinAmount: number;
  let fractionsMaxSupply: number;
  let endDate: number;

  beforeEach(async () => {
    ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
    [tester, alice, bob] = await ethers.getSigners();
    extension = 5000;
    priceMultiplier = 1;
    listed = true;
    type = ethers.utils.formatBytes32String('Type A');

    // DummyNFT params
    name = 'Dummy NFT';
    symbol = 'DUMMY';
    uri = 'Dummy URI';
    tokenId = 1;
    targetAmount = 100000000;
    endDate = 60 * 60 * 24;
    // OpenCollectivePurchase constructor params
    fee = '0';
    vault = '0x06cFE683867e6D8d526B6Ef8cad21edEf011a88C';
    targetAmount = 1_000_000;
    joinAmount = 100_000;
    fractionsMaxSupply = 1000;
    const currentTimestamp = (await ethers.provider.getBlock(await ethers.provider.getBlockNumber())).timestamp;
    endDate = currentTimestamp + 3600;

    // extra encode
    duration = extension;
    extra = ethers.utils.defaultAbiCoder.encode(
      ['bytes32', 'string', 'string', 'uint256', 'uint256'],
      [type, name, symbol, duration, fee]
    );

    // Deploy OpenCollectivePurchase contract
    const OpenCollectivePurchase: OpenCollectivePurchaseFactory = await ethers.getContractFactory(
      'OpenCollectivePurchase'
    );
    openCollectivePurchase = await OpenCollectivePurchase.connect(tester).deploy(fee, vault);

    // Deploy DummyNft contract and mint tokenId 1
    const DummyNFT: DummyNFTFactory = await ethers.getContractFactory('DummyNFT');
    dummyNft = await DummyNFT.connect(tester).deploy(name, symbol, uri);
    await (await dummyNft.mint(tester.address, tokenId)).wait()

    // Deploy Fractional contracts
    const AuctionFractionsImpl: AuctionFractionsImplFactory = await ethers.getContractFactory('AuctionFractionsImpl');
    auctionFractionsImpl = await AuctionFractionsImpl.connect(tester).deploy();

    const AuctionFractionalizer: AuctionFractionalizerFactory = await ethers.getContractFactory(
      'AuctionFractionalizer'
    );
    auctionFractionalizer = await AuctionFractionalizer.connect(tester).deploy(vault, openCollectivePurchase.address);

    // openCollectivePurchase
    const listingId = await openCollectivePurchase.listingCount();
    await (await dummyNft.connect(tester).setApprovalForAll(openCollectivePurchase.address, true)).wait()
    await (await dummyNft.connect(alice).setApprovalForAll(openCollectivePurchase.address, true)).wait()
    await (await dummyNft.connect(bob).setApprovalForAll(openCollectivePurchase.address, true)).wait()
    await (await openCollectivePurchase.connect(tester).addFractionalizer(type, auctionFractionalizer.address)).wait()

    // list tokenId 1
    await (await openCollectivePurchase
      .connect(tester)
      .list(
        dummyNft.address,
        tokenId,
        listed,
        fee,
        ZERO_ADDRESS,
        targetAmount,
        joinAmount,
        priceMultiplier,
        fractionsMaxSupply,
        endDate,
        extra,
        {value: joinAmount}
      )).wait()

    // alice, bob join
    const amount = 20000;
    await (await openCollectivePurchase.connect(alice).join(listingId, amount, {value: amount})).wait();
    await (await openCollectivePurchase.connect(bob).join(listingId, amount, {value: amount})).wait()

    await (await openCollectivePurchase
      .connect(tester)
      .join(listingId, await openCollectivePurchase.getMaximumJoinAmount(listingId), {
        value: await openCollectivePurchase.getMaximumJoinAmount(listingId),
      })).wait()

    const aa = await openCollectivePurchase.listings(0);
    console.log('-----------------------------');
    console.log('[aa] at [106] in [test/fractionsImpl.test.ts] ::>> ', aa.fractionsMaxSupply.toString());
    console.log('-----------------------------');


    // seller acquire
    await (await openCollectivePurchase.connect(tester).acquire(listingId)).wait()

    // relist, payout and claim
    await (await openCollectivePurchase
      .connect(tester)
      .relistPayoutAndClaim(listingId, [alice.address, bob.address, tester.address], auctionFractionsImpl.address)).wait()
    listingInfo = await openCollectivePurchase.listings(listingId);
    auctionFractions = new ethers.Contract(listingInfo.fractions, auctionFractionsImpl.interface, tester) as unknown as AuctionFractionsImpl;

    // check balance
    const beforeAliceBalance = await auctionFractions.balanceOf(alice.address);
    const beforeBobBalance = await auctionFractions.balanceOf(bob.address);
    const beforeTesterBalance = await auctionFractions.balanceOf(tester.address);
    console.log('beforeAliceBalance', beforeAliceBalance.toString());
    console.log('beforeBobBalance', beforeBobBalance.toString());
    console.log('beforeTesterBalance', beforeTesterBalance.toString());
  });
  it('function createOrder() and buyOrder()', async () => {
    // alice create order
    const fractionPrice = 1000;
    const fractionAmount = 10000;
    // check balance
    await (await auctionFractions.connect(alice).approve(auctionFractions.address, MAX_UNIT)).wait()
    await (await auctionFractions.connect(alice).createOrder(fractionPrice, fractionAmount)).wait();
    // bob buy order
    let order = await auctionFractions.orders(1);
    const fractionPriceValue = order.price.mul(order.fractionsAmount);
    await (await auctionFractions.connect(bob).buyOrder(1, {
      value: fractionPriceValue,
    })).wait()

    order = await auctionFractions.orders(1);
    console.log('-----------------------------');
    console.log('[order] at [171] in [test/fractionsImpl.test.ts] ::>> ', order);
    console.log('-----------------------------');

  });
  it('function cancelOrder()', async () => {
    // alice create order
    const fractionPrice = 1000;
    const fractionAmount = 1000;
    await auctionFractions.connect(alice).createOrder(fractionPrice, fractionAmount);

    // alice cancel order
    await auctionFractions.connect(alice).cancelOrder(0);
    const order = await auctionFractions.orders(0);

    assert.equal(order.status, 2, `status expect is 2, but got ${order.status}`);
  });

  it('function transfer()', async () => {
    const bobTokenBalanceBeforeTransfer = await auctionFractions.balanceOf(bob.address);
    const aliceTokenBalanceBeforeTransfer = await auctionFractions.balanceOf(alice.address);

    // bob transfers
    const tx = await auctionFractions.connect(bob).transfer(alice.address, bobTokenBalanceBeforeTransfer.div(3));
    const txReceipt = await tx.wait();

    const aliceTokenBalanceAfterTransfer = await auctionFractions.balanceOf(alice.address);
    assert.equal(
      bobTokenBalanceBeforeTransfer.div(3).toString(),
      aliceTokenBalanceAfterTransfer.sub(aliceTokenBalanceBeforeTransfer).toString(),
      `Token balance is wrong`
    );
  });
  it.only('function bid() & approveToRedeem() & bidderClaimBackFractions()', async () => {
    const oldPrice = await auctionFractions.fractionPrice()
    console.log('-----------------------------');
    console.log('[oldPrice] at [202] in [test/fractionsImpl.test.ts] ::>> ', oldPrice.toString());
    console.log('-----------------------------');
    let newFractionPrice = oldPrice.mul(2); // increase 100%
    console.log('-----------------------------');
    console.log('[newFractionPrice] at [205] in [test/fractionsImpl.test.ts] ::>> ', newFractionPrice.toString());
    console.log('-----------------------------');
    let bidAmountOfAlice = await auctionFractions.bidAmountOf(alice.address, newFractionPrice);
    await (await auctionFractions.connect(alice).bid(newFractionPrice, {value: bidAmountOfAlice})).wait()
    console.log('-----------------------------');
    console.log('[1] at [205] in [test/fractionsImpl.test.ts] ::>> ', 1);
    console.log('-----------------------------');
    // approveToRedeem but not all doing so
    const bobApproveToRedeemTx = await auctionFractions
      .connect(bob)
      .approveToRedeem(await auctionFractions.balanceOf(bob.address));
    console.log('bobApproveToRedeemTx amount:', (await auctionFractions.redeemAllowances(bob.address)).toString());
    const bobApproveToRedeemReceipt = await bobApproveToRedeemTx.wait();

    // const testerApproveToRedeemTx = await auctionFractions
    //   .connect(tester)
    //   .approveToRedeem(await auctionFractions.balanceOf(tester.address));
    // const testerApproveToRedeemReceipt = await testerApproveToRedeemTx.wait();

    // manipulate timestamp
    let cutoff = await auctionFractions.cutoff();
    let kickoff = await auctionFractions.kickoff();
    await ethers.provider.send('evm_mine', [Number(cutoff.add(1).toString())]); // add one second

    // bidderClaimBackFractions

    // redeem
    newFractionPrice = (await auctionFractions.fractionPrice()).mul(2); // increase 100%

    bidAmountOfAlice = await auctionFractions.bidAmountOf(alice.address, newFractionPrice);
    // const fractionsCount = await auctionFractions.fractionsCount();
    // const _fractionsCount = await auctionFractions.balanceOf(alice.address);
    // const bidAmount = fractionsCount.sub(_fractionsCount).mul(newFractionPrice);
    const bobBidTx = await auctionFractions.connect(bob).bid(newFractionPrice, {value: bidAmountOfAlice});
    const bobBidTxReceipt = await bobBidTx.wait();

    // approveToRedeem
    const aliceApproveToRedeemTx = await auctionFractions
      .connect(alice)
      .approveToRedeem(await auctionFractions.balanceOf(alice.address));
    const aliceApproveToRedeemReceipt = await aliceApproveToRedeemTx.wait();

    const testerApproveToRedeemTx = await auctionFractions
      .connect(tester)
      .approveToRedeem(await auctionFractions.balanceOf(tester.address));
    const testerApproveToRedeemReceipt = await testerApproveToRedeemTx.wait();

    // manipulate timestamp
    cutoff = await auctionFractions.cutoff();
    kickoff = await auctionFractions.kickoff();
    await ethers.provider.send('evm_mine', [Number(cutoff.add(1).toString())]); // add one second

    // redeem
    const currentTimestamp = (await ethers.provider.getBlock(await ethers.provider.getBlockNumber())).timestamp;
    const redeemTx = await auctionFractions.connect(bob).redeem();
    const redeemReceipt = await redeemTx.wait();

    assert.equal(await dummyNft.ownerOf(await auctionFractions.tokenId()), bob.address, 'not the owner of nft');
  });
  it('function bid() & function redeem()', async () => {
    const newFractionPrice = (await auctionFractions.fractionPrice()).mul(2); // increase 100%

    const bidAmountOfAlice = await auctionFractions.bidAmountOf(alice.address, newFractionPrice);
    // const fractionsCount = await auctionFractions.fractionsCount();
    // const _fractionsCount = await auctionFractions.balanceOf(alice.address);
    // const bidAmount = fractionsCount.sub(_fractionsCount).mul(newFractionPrice);
    const aliceBidTx = await auctionFractions.connect(alice).bid(newFractionPrice, {value: bidAmountOfAlice});
    const aliceBidReceipt = await aliceBidTx.wait();

    // approveToRedeem
    const bobApproveToRedeemTx = await auctionFractions
      .connect(bob)
      .approveToRedeem(await auctionFractions.balanceOf(bob.address));
    const bobApproveToRedeemReceipt = await bobApproveToRedeemTx.wait();

    const testerApproveToRedeemTx = await auctionFractions
      .connect(tester)
      .approveToRedeem(await auctionFractions.balanceOf(tester.address));
    const testerApproveToRedeemReceipt = await testerApproveToRedeemTx.wait();

    // manipulate timestamp
    const cutoff = await auctionFractions.cutoff();
    const kickoff = await auctionFractions.kickoff();
    await ethers.provider.send('evm_mine', [Number(cutoff.add(1).toString())]); // add one second

    // redeem
    const currentTimestamp = (await ethers.provider.getBlock(await ethers.provider.getBlockNumber())).timestamp;
    const redeemTx = await auctionFractions.connect(alice).redeem();
    const redeemReceipt = await redeemTx.wait();

    assert.equal(await dummyNft.ownerOf(await auctionFractions.tokenId()), alice.address, 'not the owner of nft');
  });
});
