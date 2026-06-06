import {ethers} from 'hardhat';
import {defaultAbiCoder, solidityKeccak256} from 'ethers/lib/utils';
import {Signer, getDefaultProvider} from 'ethers';

export async function getVerificationData(
  userAddress: string,
  signer: Signer,
  signerAddress: string,
  currentTimestamp?: number
) {
  const serverSigner = signer;
  const provider = getDefaultProvider();
  const timeToLive = Math.floor(Date.now() / 1000) + 60 * 5; // 5 minutes
  const userNonce = await provider.getTransactionCount(userAddress);
  const hashedMessage = solidityKeccak256(['address', 'uint256', 'uint256'], [userAddress, timeToLive, userNonce]);
  const ethSignedMessage = solidityKeccak256(
    ['string', 'bytes32'],
    ['\x19Ethereum Signed Message:\n32', hashedMessage]
  );
  const signedSignature = await serverSigner.signMessage(ethers.utils.arrayify(hashedMessage));
  const verificationData = defaultAbiCoder.encode(
    ['address', 'uint256', 'bytes32', 'bytes'],
    [signerAddress, timeToLive, ethSignedMessage, signedSignature]
  );
  if (currentTimestamp) {
    const verificationData = defaultAbiCoder.encode(
      ['address', 'uint256', 'bytes32', 'bytes'],
      [signerAddress, currentTimestamp, ethSignedMessage, signedSignature]
    );
    return verificationData;
  }
  return verificationData;
}
