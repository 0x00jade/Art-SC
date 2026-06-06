import {expect} from 'chai';
import {ethers} from 'hardhat';
import {SignerWithAddress} from 'hardhat-deploy-ethers/signers';
import {SignatureVerifier, SignatureVerifierFactory} from '../typechain';
import {defaultAbiCoder, solidityKeccak256} from 'ethers/lib/utils';

describe('SignatureVerifier', function () {
  let [tester, alice, bob]: SignerWithAddress[] = [];

  it('Check signature', async function () {
    [tester, alice, bob] = await ethers.getSigners();

    const signatureVerifierFactory: SignatureVerifierFactory = await ethers.getContractFactory('SignatureVerifier');
    const signatureVerifierContract: SignatureVerifier = await signatureVerifierFactory.deploy();
    await signatureVerifierContract.deployed();

    const nonce = await alice.getTransactionCount();
    const timeToLive = Math.floor(Date.now() / 1000) + 60 * 5; // 5 minutes
    const hash = solidityKeccak256(['address', 'uint256', 'uint256'], [alice.address, timeToLive, nonce]);
    const sig = await tester.signMessage(ethers.utils.arrayify(hash));

    const ethHash = solidityKeccak256(['string', 'bytes32'], ['\x19Ethereum Signed Message:\n32', hash]);

    console.log('tester          ', tester.address);
    console.log('recovered tester', await signatureVerifierContract.recoverSigner(ethHash, sig));
    const verificationData = defaultAbiCoder.encode(
      ['address', 'uint256', 'bytes32', 'bytes'],
      [tester.address, timeToLive, ethHash, sig]
    );
    console.log('isVerified', await signatureVerifierContract.verify(verificationData));
    expect(await signatureVerifierContract.verify(verificationData)).to.equal(true);
  });
});
