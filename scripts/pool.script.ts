import {ethers} from 'hardhat';
import {
  AuctionFractionsImplFactory,
  FraArtNFT,
  FraArtNFTFactory,
  OpenCollectivePurchase,
  OpenCollectivePurchaseFactory,
} from '../typechain';
import {SignerWithAddress} from 'hardhat-deploy-ethers/signers';
import {ZERO_ADDRESS} from '../src';
import {defaultAbiCoder, parseEther} from 'ethers/lib/utils';

let openCollectivePurchase: OpenCollectivePurchase;
let alice: SignerWithAddress;
let bob: SignerWithAddress;
let charlie: SignerWithAddress;
let dave: SignerWithAddress;

async function deployAuctionFractionsImpl(signer: SignerWithAddress) {
  const AuctionFractionsImpl: AuctionFractionsImplFactory = await ethers.getContractFactory('AuctionFractionsImpl');
  const auctionFractionsImpl = await AuctionFractionsImpl.connect(signer).deploy();

  console.log('AuctionFractionsImpl:', auctionFractionsImpl.address);

  return auctionFractionsImpl;
}

async function list() {
  const fraArtNftAddress = '0x131C8De311CF90e7Ee1eb7FE0D7f051c4079EBCd';
  const aliceTokenIds = [10, 11, 12];
  const bobTokenIds = [1, 2, 3];
  const listed = true;
  const fee = parseEther('0.01'); // 1%
  const paymentToken = ZERO_ADDRESS;
  const targetAmount = parseEther('0.0001');
  const joinAmount = parseEther('0.00002');
  const priceMultiplier = 100;
  const fractionsMaxSupply = 1_000;
  const endDate = 1706054400; // 24-01-2024
  const duration = 2000;
  const type = ethers.utils.solidityKeccak256(['string'], ['Type A']);
  const extra = defaultAbiCoder.encode(
    ['bytes32', 'string', 'string', 'uint256', 'uint256'],
    [type, 'Fra-art NFT', 'FRA', duration, fee]
  );

  for (const tokenId of bobTokenIds) {
    await openCollectivePurchase
      .connect(bob)
      .list(
        fraArtNftAddress,
        tokenId,
        listed,
        fee,
        paymentToken,
        targetAmount,
        joinAmount,
        priceMultiplier,
        fractionsMaxSupply,
        endDate,
        extra,
        {value: parseEther('0.00002')}
      );
  }

  for (const tokenId of aliceTokenIds) {
    await openCollectivePurchase
      .connect(alice)
      .list(
        fraArtNftAddress,
        tokenId,
        listed,
        fee,
        paymentToken,
        targetAmount,
        joinAmount,
        priceMultiplier,
        fractionsMaxSupply,
        endDate,
        extra,
        {value: parseEther('0.00002')}
      );
  }
}

async function join() {
  let listingId = 2;
  let maxJoinAmount = await openCollectivePurchase.getMaximumJoinAmount(listingId);
  await openCollectivePurchase.connect(alice).join(listingId, maxJoinAmount, {value: maxJoinAmount});

  listingId = 5;
  maxJoinAmount = await openCollectivePurchase.getMaximumJoinAmount(listingId);
  await openCollectivePurchase.connect(bob).join(listingId, maxJoinAmount, {value: maxJoinAmount});
}

async function acquire() {
  const nftFactory: FraArtNFTFactory = await ethers.getContractFactory('FraArtNFT');
  const nftContract: FraArtNFT = nftFactory.attach('0x131C8De311CF90e7Ee1eb7FE0D7f051c4079EBCd');
  // await nftContract.connect(alice).setApprovalForAll(openCollectivePurchase.address, true);
  // await nftContract.connect(bob).setApprovalForAll(openCollectivePurchase.address, true);

  let listingId = 4;
  await openCollectivePurchase.connect(alice).acquire(listingId);
}

async function relistPayoutAndClaim() {
  const buyers = [alice.address, bob.address];
  const auctionFractionsImpl = await deployAuctionFractionsImpl(alice);
  await openCollectivePurchase.connect(alice).relistPayoutAndClaim(4, buyers, auctionFractionsImpl.address);
}

async function main() {
  [alice, bob, charlie, dave] = await ethers.getSigners();
  const OpenCollectivePurchase: OpenCollectivePurchaseFactory = await ethers.getContractFactory(
    'OpenCollectivePurchase'
  );
  openCollectivePurchase = OpenCollectivePurchase.attach('0xB9619648301D253F28D961EE92900bCF7AAE3609');

  // await alice.sendTransaction({
  //   from: alice.address,
  //   to: openCollectivePurchase.address,
  //   value: parseEther('0.1'),
  // });

  // await list();
  // await join();
  // await acquire();
  // await relistPayoutAndClaim();
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
