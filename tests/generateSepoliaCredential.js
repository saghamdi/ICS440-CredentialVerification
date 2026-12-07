
import { readFileSync, writeFileSync } from "node:fs";

import {
    serializeCredential,
    getSaltedCredential,
    hashCredential
} from "../crypto/credentialCrypto.js";

import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { getAddress } from "ethers";

const config = JSON.parse(
    readFileSync("deployment/config.json", "utf8")
);

const rl = createInterface({
    input: stdin,
    output: stdout
});

try {

    const holderAddress = getAddress(
        (await rl.question(
            "Enter Sepolia student wallet address: "
        )).trim()
    );

    const credential = {
        credentialID: "CRED-002",
        studentName: "Sara Ahmed",
        degreeProgram: config.assignedProgram,
        graduationDate: "2026-06-01",
        gpa: "3.85",
        holderAddress
    };

    const serialized = serializeCredential(credential);

    const saltedData = getSaltedCredential(
        credential,
        config.instCode
    );

    const credentialHash = hashCredential(
        credential,
        config.instCode
    );

    const tamperedCredential = {
        ...credential,
        gpa: "4.00"
    };

    const tamperedHash = hashCredential(
        tamperedCredential,
        config.instCode
    );

    const sample = {
        network: config.network,
        chainId: config.chainId,
        contractAddress: config.contractAddress,
        institutionAddress: config.institutionAddress,
        credential,
        instCode: config.instCode,
        credentialHash,
        signature: null,
        tamperedCredential,
        tamperedHash
    };

    console.log("\n=== SEPOLIA CREDENTIAL ===");
    console.table(credential);

    console.log("\n=== SERIALIZED DATA ===");
    console.log(serialized);

    console.log("\n=== SALTED DATA ===");
    console.log(saltedData);

    console.log("\n=== CREDENTIAL HASH ===");
    console.log(credentialHash);

    console.log("\n=== TAMPERED HASH ===");
    console.log(tamperedHash);

    console.log("\n=== INTEGRITY TEST ===");
    console.log(
        "Hashes match:",
        credentialHash === tamperedHash
    );

    writeFileSync(
        "tests/sepoliaCredential.json",
        JSON.stringify(sample, null, 4) + "\n"
    );

    console.log(
        "\nSample saved to tests/sepoliaCredential.json"
    );

} finally {
    rl.close();
}
