
# Decentralized Academic Credential Verification

ICS440 — Cryptography and Blockchain Applications
King Fahd University of Petroleum and Minerals
Group 05

## 1. Project Overview

A decentralized academic credential verification system
implemented using Ethereum smart contracts, Keccak-256
hashing, and ECDSA digital signatures.

The system allows an authorized academic institution to
issue and revoke credentials while enabling third parties
to independently verify credential integrity, authenticity,
and validity.

Raw academic credential data remains off-chain. Credential
hashes and associated verification metadata are recorded
on the Ethereum blockchain.

## 2. Deployment Information

| Parameter | Value |
|---|---|
| Network | Ethereum Sepolia |
| Chain ID | 11155111 |
| Group | 05 |
| Institution | KFUPM-2c663d48 |
| Institution Code | 2c663d48 |
| Assigned Program | Computer Engineering |
| Solidity Compiler | 0.8.34 |
| Optimization | Disabled |
| Verification Receipt Fee | 0.0001 ETH |

Contract address:

0x421b184e714a088c9247b1f0429138c0Dd847491

Institution wallet:

0xB901E1B961661a12dBCef3338B189b8E8c8Cc094

Verified contract on Etherscan:

https://sepolia.etherscan.io/address/0x421b184e714a088c9247b1f0429138c0Dd847491

The contract has already been deployed and its source code
verified. No additional deployment is required.

## 3. Project Structure

    ICS440-CredentialVerification/
    ├── contracts/
    │   └── CredentialRegistry.sol
    ├── crypto/
    │   ├── credentialCrypto.js
    │   ├── generateConfig.js
    │   └── parameters.js
    ├── deployment/
    │   ├── config.json
    │   └── CredentialRegistryABI.json
    ├── tests/
    │   ├── generateSampleCredential.js
    │   ├── generateSepoliaCredential.js
    │   ├── sampleCredential.json
    │   ├── sepoliaCredential.json
    │   └── testSignatures.js
    ├── evidence/
    ├── package.json
    ├── package-lock.json
    ├── .gitignore
    └── README.md

## 4. Installation

Requirements:

- Node.js
- npm
- MetaMask
- Ethereum Sepolia testnet

Install dependencies:

    npm ci

Run cryptographic tests:

    node tests/testSignatures.js

Check dependency security:

    npm audit

The implementation uses ethers.js v6.17.0.
An npm override updates the transitive ws dependency
to version 8.23.1 to address a known vulnerability.

## 5. Smart Contract Interface

### Institution-only operations

    issueCredential(string, bytes32, address)

Registers a unique credential ID, its hash, and the
credential holder's Ethereum address.

    revokeCredential(string)

Revokes an existing credential while retaining its
historical blockchain record.

### Public read operations

    verifyCredential(string, bytes32)

Returns:

- exists: whether the credential exists.
- valid: whether the credential is active.
- hashMatch: whether the presented hash matches
  the registered hash.

  getCredentialDetails(string)

Retrieves stored credential metadata, including its
hash, holder, issuer, issuance date, and status.

    institution()
    institutionName()
    instCode()
    verificationFee()

### Bonus operation

    requestVerificationReceipt(string, bytes32)

A payable operation that provides a blockchain-recorded
verification receipt for an eligible credential.

The required fee is 0.0001 Sepolia ETH, excluding gas.

Standard credential verification remains free.

### Contract events

    CredentialIssued(string,bytes32,address,address,uint256)
    CredentialRevoked(string,address,uint256)
    VerificationReceipt(string,address,address,uint256,uint256)

## 6. Cryptographic Implementation

The reusable cryptographic functions are implemented in:

    crypto/credentialCrypto.js

Available functions:

- serializeCredential(credential)
- getSaltedCredential(credential, instCode)
- hashCredential(credential, instCode)
- signCredential(credentialHash, signer)
- recoverSigner(credentialHash, signature)
- verifyCredentialSignature(
  credentialHash, signature, institutionAddress
  )

### Canonical credential format

    {
        credentialID: "CRED-002",
        studentName: "Sara Ahmed",
        degreeProgram: "Computer Engineering",
        graduationDate: "2026-06-01",
        gpa: "3.85",
        holderAddress: "STUDENT_WALLET_ADDRESS"
    }

The serialization function ensures a deterministic
field order and normalizes the holder's Ethereum address.

The GPA and graduation date must retain their original
string formats.

### Hash generation

    credentialHash = Keccak256(
        UTF8(instCode + serializedCredential)
    )

The institution code is prepended before hashing.

### Digital signatures

The institution signs the raw 32-byte credential hash
using an Ethereum-compatible EIP-191 message signature.

The verifier independently recovers the signer's address
and compares it with the institution address registered
in the deployed contract.

The signature must be checked against the recomputed
credential hash, not blindly against a supplied hash.

## 7. Frontend Integration Guide

The frontend should reuse:

    deployment/config.json
    deployment/CredentialRegistryABI.json
    crypto/credentialCrypto.js

Do not independently implement a different hashing or
serialization scheme.

The following examples assume a browser-based frontend
with ethers.js installed and JSON configuration and ABI
loaded through the frontend's module system.

### Connect MetaMask

    import { BrowserProvider, Contract } from "ethers";

    const provider = new BrowserProvider(window.ethereum);

    await provider.send("eth_requestAccounts", []);

    const network = await provider.getNetwork();

    if (network.chainId !== 11155111n) {
        throw new Error("Please switch to Sepolia.");
    }

    const signer = await provider.getSigner();

    const contract = new Contract(
        config.contractAddress,
        abi,
        signer
    );

    const readContract = contract.connect(provider);

The frontend should handle account changes, network
changes, rejected requests, and transaction failures.

### Institution authorization

    const connectedAddress = await signer.getAddress();
    const institutionAddress = await readContract.institution();

    const isInstitution =
        connectedAddress.toLowerCase() ===
        institutionAddress.toLowerCase();

Only the institution should be presented with issuance
and revocation controls.

The smart contract independently enforces authorization.

### Issue a credential

    const instCode = await readContract.instCode();

    const credentialHash = hashCredential(
        credential,
        instCode
    );

    const signature = await signCredential(
        credentialHash,
        signer
    );

    const tx = await contract.issueCredential(
        credential.credentialID,
        credentialHash,
        credential.holderAddress
    );

    await tx.wait();

After confirmation, export an off-chain credential package
containing the credential data, hash, institution code,
signature, and deployment information.

### Verify a credential

    const instCode = await readContract.instCode();

    const presentedHash = hashCredential(
        credential,
        instCode
    );

    const [exists, valid, hashMatch] =
        await readContract.verifyCredential(
            credential.credentialID,
            presentedHash
        );

    const institutionAddress =
        await readContract.institution();

    const signatureValid = verifyCredentialSignature(
        presentedHash,
        signature,
        institutionAddress
    );

    const verified =
        exists &&
        valid &&
        hashMatch &&
        signatureValid;

The frontend should display each verification result
independently and provide an overall verification status.

A matching hash alone is not sufficient to establish
credential validity.

### Retrieve credential details

    const details =
        await readContract.getCredentialDetails(
            credentialID
        );

Display the stored issuer, holder, hash, issuance date,
and current status using the exported ABI.

### Revoke a credential

    const tx = await contract.revokeCredential(
        credentialID
    );

    await tx.wait();

Refresh the credential status after confirmation.

### Request a paid verification receipt

    const fee = await readContract.verificationFee();

    const tx =
        await contract.requestVerificationReceipt(
            credentialID,
            presentedHash,
            { value: fee }
        );

    const receipt = await tx.wait();

The frontend should first check credential integrity,
validity, and digital signature authenticity.

Display the transaction hash and an Etherscan link
after confirmation.

## 8. Ready-to-Use Sepolia Credential

Use:

    tests/sepoliaCredential.json

This file contains the CRED-002 credential package,
including:

- Fictional academic credential data
- Institution-specific code
- Original credential hash
- Tampered credential data
- Tampered credential hash
- Actual institution digital signature
- Contract and network information

Credential ID: CRED-002

Credential hash:

0xb510bb41aed8d49bee676902ffbe700404bc92be132537df42001f496957a602

The credential has been issued on Sepolia.

The signature was generated using the actual institution
MetaMask wallet and independently verified using ethers.js.

Use CRED-002 as the primary frontend integration fixture.

Do not regenerate or overwrite sepoliaCredential.json
unless intentionally creating a new credential package.

CRED-001 was used for earlier testing and should not be
used as the primary end-to-end demonstration credential.

## 9. Testing

Completed local smart contract tests:

- Authorized credential issuance
- Legitimate credential verification
- Tampered credential detection
- Unknown credential detection
- Unauthorized issuance rejection
- Unauthorized revocation rejection
- Duplicate credential prevention
- Authorized revocation
- Post-revocation verification

Completed cryptographic tests:

- Institution signature generation
- Signer address recovery
- Legitimate signature verification
- Tampered data rejection
- Unauthorized signer rejection
- Malformed signature rejection

Completed bonus feature tests:

- Successful paid verification
- Incorrect payment rejection
- Tampered credential rejection
- Unknown credential rejection
- Revoked credential rejection

Completed Sepolia integration:

- Smart contract deployment
- Etherscan source verification
- Institution parameter verification
- Credential issuance
- Credential metadata retrieval
- Credential hash verification
- Actual institution wallet signature generation
- Independent signature verification

Testing screenshots are available in evidence/.

Remaining public-network end-to-end tests should be
performed after frontend integration.

## 10. Security and Privacy

- Institution-only issuance and revocation.
- Deterministic credential serialization.
- Institution-specific Keccak-256 hashing.
- ECDSA-based issuer authentication.
- Independent signature verification.
- Duplicate credential prevention.
- Persistent revocation history.
- Raw academic credential data stored off-chain.
- No private keys stored in the project.
- No known npm vulnerabilities at the latest audit.

The institution code is publicly available and is not
a secret. Hashing does not guarantee confidentiality
against guessing attacks involving predictable data.

The system relies on the institution to validate academic
information before issuance and protect its signing wallet.

The current signature format authenticates the credential
hash but does not independently bind the signature to a
specific chain or contract. Verification must therefore
use the trusted deployment configuration.

Only fictional academic data and testnet funds should
be used for demonstrations.

## 11. Remaining Frontend Work

- MetaMask wallet connection
- Institution dashboard
- Credential issuance form
- Credential revocation interface
- Public credential verification interface
- Credential metadata and status display
- Credential package import and export
- Digital signature verification results
- Paid verification receipt interface
- QR code generation and verification extension
- Error handling and transaction feedback
- End-to-end integration testing

The existing smart contract and cryptographic modules
should be reused without unnecessary modification.
