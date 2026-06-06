import {ethers} from 'hardhat';
import {
  AuctionFractionalizerFactory,
  FraArtMarketplaceFactory,
  FraArtNFTFactory,
  OpenCollectivePurchaseFactory,
} from '../typechain';
import {SignerWithAddress} from 'hardhat-deploy-ethers/signers';
import {parseEther} from 'ethers/lib/utils';
import {BigNumber} from 'ethers';

async function deployFraArtMarketplace(signer: SignerWithAddress) {
  const Marketplace: FraArtMarketplaceFactory = await ethers.getContractFactory('FraArtMarketplace');
  const marketplace = await Marketplace.connect(signer).deploy();

  console.log('Marketplace:', marketplace.address);

  return marketplace;
}

async function deployFraArtNft(signer: SignerWithAddress) {
  const FraArtNft: FraArtNFTFactory = await ethers.getContractFactory('FraArtNFT');
  const fraArtNft = await FraArtNft.connect(signer).deploy('Fra-art NFT', 'FRA');

  console.log('FraArtNft:', fraArtNft.address);

  return fraArtNft;
}

async function deployOpenCollectivePurchase(signer: SignerWithAddress, fee: BigNumber, vault: string) {
  const OpenCollectivePurchase: OpenCollectivePurchaseFactory = await ethers.getContractFactory(
    'OpenCollectivePurchase'
  );
  const openCollectivePurchase = await OpenCollectivePurchase.connect(signer).deploy(fee, vault);

  console.log('OpenCollectivePurchase:', openCollectivePurchase.address);

  return openCollectivePurchase;
}

async function deployAuctionFractionlizer(
  signer: SignerWithAddress,
  vault: string,
  openCollectivePurchaseAddress: string
) {
  const AuctionFractionalizer: AuctionFractionalizerFactory = await ethers.getContractFactory('AuctionFractionalizer');
  const auctionFractionalizer = await AuctionFractionalizer.connect(signer).deploy(
    vault,
    openCollectivePurchaseAddress
  );

  console.log('AuctionFractionalizer:', auctionFractionalizer.address);

  return auctionFractionalizer;
}

async function main() {
  const [signer]: SignerWithAddress[] = await ethers.getSigners();

  const fee = parseEther(process.env.FEE || '0.01'); // 1%
  const vault = process.env.VAULT || '';
  const typeName = 'Type A';
  const type = ethers.utils.solidityKeccak256(['string'], [typeName]);

  console.log('Start deploying...');
  await deployFraArtMarketplace(signer);
  await deployFraArtNft(signer);
  const openCollectivePurchase = await deployOpenCollectivePurchase(signer, fee, vault);
  const auctionFractionalizer = await deployAuctionFractionlizer(signer, vault, openCollectivePurchase.address);

  await openCollectivePurchase.addFractionalizer(type, auctionFractionalizer.address);
  console.log('Deployed successfully');
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
