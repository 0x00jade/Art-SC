import {ethers} from 'hardhat';
import {FraArtNFT, FraArtNFTFactory} from '../typechain';
import {SignerWithAddress} from 'hardhat-deploy-ethers/signers';

async function main() {
  const [signer]: SignerWithAddress[] = await ethers.getSigners();
  const factory: FraArtNFTFactory = await ethers.getContractFactory('FraArtNFT');
  const contract: FraArtNFT = factory.connect(signer).attach('0x131C8De311CF90e7Ee1eb7FE0D7f051c4079EBCd');

  for (let i = 0; i < 10; i++) {
    const creator = '0x34f36Ef27B40fFb98f59e7d6eAFCB302FC98611c';
    const uri = `https://ipfs.io/ipfs/bafybeib5v6fspardcwrs6p6phq7nrrzajf2vjfckte7ahcyzju5kra5oyu/${11 + i}`;
    await contract.safeMint(creator, creator, uri);
  }
}

// We recommend this pattern to be able to use async/await everywhere
// and properly handle errors.
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
