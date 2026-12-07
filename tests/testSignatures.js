
import { Wallet } from "ethers";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

import {
    hashCredential,
    signCredential,
    recoverSigner,
    verifyCredentialSignature
} from "../crypto/credentialCrypto.js";

// Load the previously generated sample credential
const sample = JSON.parse(
    readFileSync("tests/sampleCredential.json", "utf8")
);

// Temporary wallets for isolated cryptographic testing
const institutionWallet = Wallet.createRandom();
const unauthorizedWallet = Wallet.createRandom();

const originalHash = hashCredential(
    sample.credential,
    sample.instCode
);

const tamperedHash = hashCredential(
    sample.tamperedCredential,
    sample.instCode
);

console.log("\n=== TEST WALLETS ===");

console.log(
    "Institution:",
    institutionWallet.address
);

console.log(
    "Unauthorized signer:",
    unauthorizedWallet.address
);

// Test 1: Institution signs the original credential
const signature = await signCredential(
    originalHash,
    institutionWallet
);

console.log("\n=== DIGITAL SIGNATURE ===");
console.log(signature);

// Test 2: Recover the signer's Ethereum address
const recoveredAddress = recoverSigner(
    originalHash,
    signature
);

console.log("\n=== SIGNER RECOVERY ===");
console.log("Expected:", institutionWallet.address);
console.log("Recovered:", recoveredAddress);

assert.equal(
    recoveredAddress,
    institutionWallet.address
);

console.log("Signer recovery: PASSED");

// Test 3: Verify the legitimate signature
const validSignature = verifyCredentialSignature(
    originalHash,
    signature,
    institutionWallet.address
);

assert.equal(validSignature, true);

console.log("\n=== LEGITIMATE SIGNATURE TEST ===");
console.log("Signature valid:", validSignature);
console.log("Result: PASSED");

// Test 4: Verify the signature against tampered data
const tamperedSignatureValid = verifyCredentialSignature(
    tamperedHash,
    signature,
    institutionWallet.address
);

assert.equal(tamperedSignatureValid, false);

console.log("\n=== TAMPERED DATA TEST ===");
console.log("Signature valid:", tamperedSignatureValid);
console.log("Result: PASSED");

// Test 5: Unauthorized wallet signs the credential
const unauthorizedSignature = await signCredential(
    originalHash,
    unauthorizedWallet
);

const unauthorizedSignatureValid =
    verifyCredentialSignature(
        originalHash,
        unauthorizedSignature,
        institutionWallet.address
    );

assert.equal(unauthorizedSignatureValid, false);

console.log("\n=== UNAUTHORIZED SIGNER TEST ===");
console.log("Signature valid:", unauthorizedSignatureValid);
console.log("Result: PASSED");

// Test 6: Malformed signature
const malformedSignatureValid =
    verifyCredentialSignature(
        originalHash,
        "0x1234",
        institutionWallet.address
    );

assert.equal(malformedSignatureValid, false);

console.log("\n=== MALFORMED SIGNATURE TEST ===");
console.log("Signature valid:", malformedSignatureValid);
console.log("Result: PASSED");

console.log("\n=================================");
console.log("ALL DIGITAL SIGNATURE TESTS PASSED");
console.log("=================================");
