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
import {formatEther, parseEther, parseUnits} from 'ethers/lib/utils';
import {BigNumber} from 'ethers';

describe('OpenCollectivePurchase Contract Test', async function () {
  let ZERO_ADDRESS: string;
  let [tester, alice, bob]: SignerWithAddress[] = [];
  let openCollectivePurchase: OpenCollectivePurchase;
  let dummyNft: DummyNFT;
  let auctionFractionsImpl: AuctionFractionsImpl;
  let auctionFractions: AuctionFractionsImpl;
  let auctionFractionalizer: AuctionFractionalizer;
  let fee: BigNumber;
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
  let joinAmount: number;
  let targetAmount: number;
  let endDate: number;
  let fractionsMaxSupply: number;
  let auctionFractionsAddress: string;
  let maxReservePrice: BigNumber;
  before(async () => {
    ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
    [tester, alice, bob] = await ethers.getSigners();
    extension = 5000;
    priceMultiplier = 1;
    listed = true;

    // OpenCollectivePurchase constructor params
    fee = parseEther('0.01');
    vault = '0x06cFE683867e6D8d526B6Ef8cad21edEf011a88C';
    joinAmount = 100_000;
    targetAmount = 1_000_000;
    endDate = 60 * 60 * 24 + Math.floor(Date.now() / 1000); // 1 day
    fractionsMaxSupply = 10000000000000;

    maxReservePrice = parseEther('10');
    // DummyNFT params
    name = 'Dummy NFT';
    symbol = 'DUMMY';
    uri = 'Dummy URI';
    tokenId = 1;
    // extra encode
    duration = extension;
    type = ethers.utils.formatBytes32String('Type A');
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
    await dummyNft.mint(tester.address, tokenId);

    // Deploy auctionFractionsImpl
    //@note this is deployed by users
    const AuctionFractionsImpl: AuctionFractionsImplFactory = await ethers.getContractFactory('AuctionFractionsImpl');
    auctionFractionsImpl = await AuctionFractionsImpl.connect(tester).deploy();

    // Deploy fractionalizer
    const AuctionFractionalizer: AuctionFractionalizerFactory = await ethers.getContractFactory(
      'AuctionFractionalizer'
    );
    auctionFractionalizer = await AuctionFractionalizer.connect(tester).deploy(vault, openCollectivePurchase.address);

    await dummyNft.connect(tester).approve(openCollectivePurchase.address, tokenId);

    await openCollectivePurchase.connect(tester).addFractionalizer(type, auctionFractionalizer.address);
    assert.equal(
      await openCollectivePurchase.fractionalizers(type),
      auctionFractionalizer.address,
      'AuctionFractionalizer address is not matched'
    );
  });
  it('funtion list()', async () => {
    const listTx = await openCollectivePurchase
      .connect(alice)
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
      );
    const listTxReceipt = await listTx.wait();
    const args = listTxReceipt.events?.find((event) => event.event == 'Listed')?.args;
    if (args) {
      assert.equal(args['_listingId'], '0', 'ListingId not matched');
      assert.equal(args['_creator'], alice.address, 'Creator not matched');
    }
  });
  it('function join()', async () => {
    const listingId = (await openCollectivePurchase.listingCount()).sub(1);
    const beforeListInfo = await openCollectivePurchase.listings(listingId);
    const beforeAmount = beforeListInfo.amount;
    const beforeBuyerAmount = await openCollectivePurchase.buyers(listingId, bob.address);
    const beforeReservePrice = beforeListInfo.reservePrice;

    const amount = 2;
    await openCollectivePurchase.connect(bob).join(listingId, amount, {value: amount});

    const afterlistInfo = await openCollectivePurchase.listings(listingId);
    const afterAmount = afterlistInfo.amount;
    const afterBuyerAmount = await openCollectivePurchase.buyers(listingId, bob.address);
    const afterReservePrice = afterlistInfo.reservePrice;

    assert.equal(Number(afterAmount.sub(beforeAmount)), amount, 'Amount not matched');
    assert.equal(Number(afterBuyerAmount.sub(beforeBuyerAmount)), amount, 'BuyerAmount not matched');
    assert.equal(Number(afterReservePrice.sub(beforeReservePrice)), amount, 'ReservePrice not matched');
    const maxJoinAmount = await openCollectivePurchase.getMaximumJoinAmount(listingId);
    await openCollectivePurchase.connect(alice).join(listingId, maxJoinAmount, {value: maxJoinAmount});
  });
  // it('function leave()', async () => {
  //   const listingId = (await openCollectivePurchase.listingCount()).sub(1);
  //   const beforeListInfo = await openCollectivePurchase.listings(listingId);
  //   const beforeAmount = beforeListInfo.amount;
  //   const beforeReservePrice = beforeListInfo.reservePrice;

  //   await openCollectivePurchase.connect(alice).leave(listingId);

  //   const afterlistInfo = await openCollectivePurchase.listings(listingId);
  //   const afterAmount = afterlistInfo.amount;
  //   const afterBuyerAmount = await openCollectivePurchase.buyers(listingId, alice.address);
  //   const afterReservePrice = afterlistInfo.reservePrice;

  //   assert.equal(Number(beforeAmount.sub(afterAmount)), 100002, 'Amount not matched');
  //   assert.equal(Number(afterBuyerAmount), 0, 'BuyerAmount not zero');
  //   assert.equal(Number(beforeReservePrice.sub(afterReservePrice)), 100002, 'ReservePrice not matched');
  // });
  it('function acquire()', async () => {
    const listingId = (await openCollectivePurchase.listingCount()).sub(1);

    await openCollectivePurchase.connect(tester).acquire(listingId);

    const listInfo = await openCollectivePurchase.listings(listingId);
    assert.equal(
      (await dummyNft.ownerOf(listInfo.tokenId)).toString().toLowerCase(),
      openCollectivePurchase.address.toLowerCase(),
      'Owner not matched'
    );
    assert.equal(listInfo.seller, tester.address, 'Seller not matched');
  });
  it('function relist()', async () => {
    const listingId = (await openCollectivePurchase.listingCount()).sub(1);

    await openCollectivePurchase.connect(alice).relist(listingId, auctionFractionsImpl.address);

    const afterListInfo = await openCollectivePurchase.listings(listingId);
    assert.equal(afterListInfo.state, 1, `State is expected 1, but got ${afterListInfo.state}`);
    assert.notEqual(afterListInfo.fractions, ZERO_ADDRESS, 'Fractions address is zero');
    assert.notEqual(Number(afterListInfo.fractionsCount), 0, 'Fractions count is zero');
  });
  it('function payout()', async () => {
    const listingId = (await openCollectivePurchase.listingCount()).sub(1);
    const beforeListInfo = await openCollectivePurchase.listings(listingId);
    const creators = await openCollectivePurchase.creators(listingId);
    const beforeCreatorBalance = await ethers.provider.getBalance(creators.creator);
    const beforeSellerBalance = await ethers.provider.getBalance(beforeListInfo.seller);
    const beforeVaultBalance = await ethers.provider.getBalance(vault);

    const payoutTx = await openCollectivePurchase.connect(alice).payout(listingId);
    const payOutReceipt = await payoutTx.wait();

    const payoutEvent = payOutReceipt?.events?.find((event: any) => event.event === 'Payout');
    if (payoutEvent?.args) {
      const [, , , feeAmount, creatorAmount] = payoutEvent?.args;
      const afterListInfo = await openCollectivePurchase.listings(listingId);
      const afterCreatorBalance = await ethers.provider.getBalance(creators.creator);
      const afterSellerBalance = await ethers.provider.getBalance(beforeListInfo.seller);
      const afterVaultBalance = await ethers.provider.getBalance(vault);
      const fees = await openCollectivePurchase.sellerPayout(listingId);
      assert.equal(Number(afterListInfo.amount), 0, 'Amount is not zero');
      assert.equal(
        creatorAmount.toString(),
        fee.mul(BigNumber.from(targetAmount.toString())).div(parseEther('1')).toString(),
        'Creator balance is not matched'
      );
      assert.equal(
        feeAmount.toString(),
        fee.mul(BigNumber.from(targetAmount.toString())).div(parseEther('1')).toString(),
        'Vault balance is not matched'
      );
      assert.isTrue(afterSellerBalance.gt(beforeSellerBalance), 'Seller balance is not greater');
    }
  });
  it('function claim()', async () => {
    const listingId = (await openCollectivePurchase.listingCount()).sub(1);
    const listInfo = await openCollectivePurchase.listings(listingId);
    assert.equal(listInfo.state, 1, `State is expected 1, but got ${listInfo.state}`);
    const fractionsCount = listInfo.fractionsCount;
    const reservePrice = listInfo.reservePrice;
    const beforeAmount = await openCollectivePurchase.buyers(listingId, bob.address);
    const claimAmount = (Number(beforeAmount) * Number(fractionsCount)) / Number(reservePrice);

    const claimTx = await openCollectivePurchase.connect(bob).claim(listingId, bob.address);
    const claimReceipt = await claimTx.wait();
    const claimEventArgs = claimReceipt.events?.find((e) => e.event === 'Claim')?.args;
    if (claimEventArgs) {
      assert.equal(Number(claimEventArgs['_listingId']), Number(listingId), 'ListingId not matched');
      assert.equal(claimEventArgs['_buyer'], bob.address, 'Buyer not matched');
      assert.equal(Number(claimEventArgs['_amount']), Number(beforeAmount), 'Amount not matched');
      assert.equal(Number(claimEventArgs['_fractionsCount']), claimAmount, 'FractionsCount not matched');
    }

    const afterAmount = await openCollectivePurchase.buyers(listingId, bob.address);
    assert.equal(Number(afterAmount), 0, 'Amount is not zero');
  });
  it('function recoverLostFunds()', async () => {
    // Transfer some ETH to OpenCollectivePurchase contract address
    // To make sure that contract have enough balance to transfer
    const transferTx = await tester.sendTransaction({
      from: tester.address,
      to: openCollectivePurchase.address,
      value: ethers.utils.parseEther('10'),
    });
    await transferTx.wait();

    const beforeVaultBalance = await ethers.provider.getBalance(vault);
    await openCollectivePurchase.connect(tester).recoverLostFunds(ZERO_ADDRESS, vault);
    const afterContractBalance = await ethers.provider.getBalance(openCollectivePurchase.address);
    const afterVaultBalance = await ethers.provider.getBalance(vault);

    assert.equal(Number(afterContractBalance), 0, 'Contract balance is not zero');
    assert.isTrue(afterVaultBalance.gt(beforeVaultBalance), 'Vault balance is not greater');
  });
  it('function recoverLostItem()', async () => {
    // Mint tokenId 3 and transfer to OpenCollectivePurchase contract address
    const newTokenId = 3;
    await dummyNft.mint(tester.address, newTokenId);
    await dummyNft.connect(tester).transferFrom(tester.address, openCollectivePurchase.address, newTokenId);
    await openCollectivePurchase.connect(tester).recoverLostItem(dummyNft.address, newTokenId, vault);
    const owner = await dummyNft.ownerOf(newTokenId);
    assert.equal(owner, vault, 'Owner is not vault');
  });
  // it('function cancel()', async () => {
  //   // Mint tokenId 4
  //   const listingId = await openCollectivePurchase.listingCount();
  //   const newTokenId = 4;
  //   await dummyNft.mint(tester.address, newTokenId);
  //   await dummyNft.connect(tester).approve(openCollectivePurchase.address, newTokenId);

  //   // List tokenId 4
  //   await openCollectivePurchase
  //     .connect(alice)
  //     .list(
  //       dummyNft.address,
  //       newTokenId,
  //       listed,
  //       fee,
  //       ZERO_ADDRESS,
  //       targetAmount,
  //       joinAmount,
  //       priceMultiplier,
  //       fractionsMaxSupply,
  //       endDate,
  //       extra,
  //       {value: joinAmount}
  //     );

  //   await openCollectivePurchase.connect(alice).leave(listingId);

  //   // Cancel listing
  //   await openCollectivePurchase.connect(alice).cancel(listingId);

  //   const listInfo = await openCollectivePurchase.listings(listingId);
  //   assert.equal(listInfo.state, 2, `State is expected 2, but got ${listInfo.state}`);
  // });
  // it('funtion updateListing()', async () => {
  //   await dummyNft.connect(tester).mint(tester.address, 10); // mint 10 NFTs

  //   const tokenId = 10;
  //   // await dummyNft.connect(tester).approve(openCollectivePurchase.address, tokenId);

  //   const listTx = await openCollectivePurchase
  //     .connect(alice)
  //     .list(
  //       dummyNft.address,
  //       tokenId,
  //       listed,
  //       fee,
  //       ZERO_ADDRESS,
  //       targetAmount,
  //       joinAmount,
  //       priceMultiplier,
  //       fractionsMaxSupply,
  //       endDate,
  //       extra,
  //       {value: joinAmount}
  //     );

  //   const listTxReceipt = await listTx.wait();
  //   const args = listTxReceipt.events?.find((event) => event.event == 'Listed')?.args;
  //   let listingId;
  //   if (args) {
  //     listingId = args['_listingId'] as string;
  //   }

  //   await openCollectivePurchase.connect(alice).leave(Number(listingId));

  //   const updateListing = {
  //     listingId: Number(listingId),
  //     fee: 1000,
  //     paymentToken: ZERO_ADDRESS,
  //     targetAmount: parseEther('1'),
  //     priceMultiplier: 1,
  //     fractionsMaxSupply: 10000000000,
  //     endDate: 60 * 60 * 24 * 30, // one month,
  //     extra: extra,
  //   };
  //   const updateListingTx = await openCollectivePurchase
  //     .connect(alice)
  //     .updateListing(
  //       updateListing.listingId,
  //       updateListing.fee,
  //       updateListing.paymentToken,
  //       updateListing.targetAmount,
  //       updateListing.priceMultiplier,
  //       updateListing.fractionsMaxSupply,
  //       updateListing.endDate,
  //       updateListing.extra
  //     );
  //   const updateListingReceipt = await updateListingTx.wait();
  //   const updateListingArgs = updateListingReceipt.events?.find((event) => event.event == 'ListingUpdated')?.args;
  //   if (updateListingArgs) {
  //     assert.equal(updateListingArgs['_listingId'].toString(), listingId, 'ListingId not matched');
  //   }
  // });
  it('function relistPayoutAndClaim() + decimals() test', async () => {
    const newTokenId = 2;
    await dummyNft.mint(tester.address, newTokenId);
    await dummyNft.connect(tester).approve(openCollectivePurchase.address, newTokenId);
    console.log('auctionimpl bytecode', await openCollectivePurchase.at(auctionFractionsImpl.address));
    let infoObject: any = {
      fee: parseEther('0.01').toString(),
      targetAmount: parseUnits('1533179999999999740', 0).toString(),
      // aliceJoinAmount: parseUnits('383294999999999940', 0).toString(),
      aliceJoinAmount: parseUnits(
        BigNumber.from('1533179999999999740').div(BigNumber.from('4')).toString(),
        0
      ).toString(),
      priceMultiplier: 150,
      fractionsMaxSupply: 4,
    };

    // list tokenId
    const listTx = await openCollectivePurchase
      .connect(alice)
      .list(
        dummyNft.address,
        newTokenId,
        listed,
        infoObject.fee,
        ZERO_ADDRESS,
        infoObject.targetAmount,
        infoObject.aliceJoinAmount,
        infoObject.priceMultiplier,
        infoObject.fractionsMaxSupply,
        endDate,
        extra,
        {value: infoObject.aliceJoinAmount}
      );
    const listReceipt = await listTx.wait();
    const listEventArgs = listReceipt.events?.find((e) => e.event === 'Listed')?.args;
    const listingId = Number(listEventArgs?._listingId.toString());
    console.log('join amount', await openCollectivePurchase.getFractionPriceAtJoining(listingId));
    console.log(
      'valid join amount',
      await openCollectivePurchase.getValidFractionPriceAtJoining(listingId, infoObject.aliceJoinAmount)
    );

    console.log('listingId', listingId);
    // buyer join
    infoObject = {...infoObject, bobJoinAmount: infoObject.aliceJoinAmount};
    await openCollectivePurchase
      .connect(bob)
      .join(listingId, infoObject.bobJoinAmount, {value: infoObject.bobJoinAmount});

    // tester buys the rest of listing
    infoObject = {
      ...infoObject,
      testerJointAmount: (await openCollectivePurchase.getMaximumJoinAmount(listingId)).toString(),
    };
    await openCollectivePurchase.connect(tester).join(listingId, infoObject.testerJointAmount, {
      value: infoObject.testerJointAmount,
    });

    // seller acquire
    const minReservePrice = parseEther('0.1');
    await openCollectivePurchase.connect(tester).acquire(listingId);

    // get payout and buyer amount
    const payout = await openCollectivePurchase.sellerPayout(listingId);
    const aliceBuyerAmount = await openCollectivePurchase.buyers(listingId, alice.address);

    // relist, payout and claim
    const tx = await openCollectivePurchase
      .connect(alice)
      .relistPayoutAndClaim(listingId, [bob.address, alice.address, tester.address], auctionFractionsImpl.address);
    const txReceipt = await tx.wait();
    const relistEventArgs = txReceipt.events?.find((e) => e.event === 'Relisted')?.args;
    const payoutEventArgs = txReceipt.events?.find((e) => e.event === 'Payout')?.args;
    const aliceClaimEventArgs = txReceipt.events?.find(
      (e: any) => e.event === 'Claim' && e?.args[1].toLowerCase() === alice.address.toLowerCase()
    )?.args;
    const bobClaimEventArgs = txReceipt.events?.find(
      (e: any) => e.event === 'Claim' && e?.args[1] === bob.address
    )?.args;
    const testerClaimEventArgs = txReceipt.events?.find(
      (e: any) => e.event === 'Claim' && e?.args[1] === tester.address
    )?.args;
    const listInfo = await openCollectivePurchase.listings(listingId);

    assert.equal(listInfo.state, 1, `State is expected 1, but got ${listInfo.state}`);
    const fractionsCount = listInfo.fractionsCount;
    const reservePrice = listInfo.reservePrice;
    auctionFractionsAddress = listInfo.fractions;

    const aliceClaimAmount = aliceBuyerAmount.mul(fractionsCount).div(reservePrice).toString();
    const bobClaimAmount = bobClaimEventArgs && bobClaimEventArgs[3].toString();
    const testerClaimAmount = testerClaimEventArgs && testerClaimEventArgs[3].toString();

    if (relistEventArgs && payoutEventArgs && aliceClaimEventArgs) {
      assert.equal(Number(relistEventArgs['_listingId']), Number(listingId), '[R] ListingId not matched');
      assert.equal(Number(payoutEventArgs['_listingId']), Number(listingId), '[P] ListingId not matched');
      assert.equal(payoutEventArgs['_seller'], tester.address, '[P] Seller not matched');
      assert.equal(Number(payoutEventArgs['_netAmount']), Number(payout._netAmount), '[P] _netAmount not matched');
      assert.equal(Number(payoutEventArgs['_feeAmount']), Number(payout._feeAmount), '[P] _feeAmount not matched');
      assert.equal(
        Number(payoutEventArgs['_creatorFeeAmount']),
        Number(payout._creatorFeeAmount),
        '[P] _creatorFeeAmount not matched'
      );
      assert.equal(Number(aliceClaimEventArgs['_listingId']), Number(listingId), '[C] ListingId not matched');
      assert.equal(aliceClaimEventArgs['_buyer'], alice.address, '[C] Buyer not matched');
      assert.equal(Number(aliceClaimEventArgs['_amount']), Number(aliceBuyerAmount), '[C] Amount not matched');
      assert.equal(
        Number(aliceClaimEventArgs['_fractionsCount']),
        Number(aliceClaimAmount),
        '[C] FractionsCount not matched'
      );
    }

    // this is for decimals testing()
    const factory = await ethers.getContractFactory('AuctionFractionsImpl');
    auctionFractions = factory.attach(auctionFractionsAddress) as AuctionFractionsImpl;
    const inputDecimals = await openCollectivePurchase.FRACTIONS_DECIMALS();
    const fractionDecimals = await auctionFractions.decimals();

    assert.equal(inputDecimals.toString(), fractionDecimals.toString(), 'decimals not matched');

    const auctionFractionsContractProxy = auctionFractionsImpl.attach(auctionFractionsAddress);
    const fractionPrice = (await auctionFractionsContractProxy.fractionPrice()).toString();
    infoObject = {...infoObject, aliceClaimAmount, bobClaimAmount, testerClaimAmount, fractionPrice};
    assert.equal(
      (await auctionFractionsContractProxy.fractionsCount()).toString(),
      listInfo.fractionsMaxSupply.mul(BigNumber.from('1000000')).toString(),
      'fractionsCount not matched'
    );

    assert.equal(
      (await auctionFractionsContractProxy.fractionPrice()).toString(),
      fractionPrice,
      'fractionPrice not matched'
    );

    const fractionAmountOfAuctionFraction = (
      await auctionFractionsContractProxy.balanceOf(auctionFractionsContractProxy.address)
    ).toString();
    const fractionAmountOfAuctionFractionImpl = (
      await auctionFractionsContractProxy.balanceOf(auctionFractionsImpl.address)
    ).toString();
    const fractionAmountOfOpenCollectivePurchase = (
      await auctionFractionsContractProxy.balanceOf(openCollectivePurchase.address)
    ).toString();
    const lockedFractions = (await auctionFractionsContractProxy.lockedFractions()).toString();
    const bobFractionAmount = (await auctionFractionsContractProxy.balanceOf(bob.address)).toString();
    const aliceFractionAmount = (await auctionFractionsContractProxy.balanceOf(alice.address)).toString();
    const testerFractionAmount = (await auctionFractionsContractProxy.balanceOf(tester.address)).toString();

    infoObject = {
      ...infoObject,
      fractionAmountOfAuctionFraction,
      fractionAmountOfAuctionFractionImpl,
      fractionAmountOfOpenCollectivePurchase,
      lockedFractions,
      bobFractionAmount,
      aliceFractionAmount,
      testerFractionAmount,
    };
    console.log(infoObject);
    console.log('test fractionPrice ', {
      targetAmount: infoObject.targetAmount,
      fractionsMaxSupply: (await auctionFractionsContractProxy.fractionsCount()).toString(),
      priceMultiplier: infoObject.priceMultiplier,
      fractionPrice: infoObject.fractionPrice,
    });
  });
});
