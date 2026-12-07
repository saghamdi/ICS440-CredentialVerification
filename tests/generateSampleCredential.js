
import { readFileSync, writeFileSync } from "node:fs";

import {
    serializeCredential,
    getSaltedCredential,
    hashCredential
} from "../crypto/credentialCrypto.js";

import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { getAddress } from "ethers";

// Load group-specific configuration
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
            "Enter holder wallet address: "
        )).trim()
    );

    // Fictional academic credential
    const credential = {
        credentialID: "CRED-001",
        studentName: "Sara Ahmed",
        degreeProgram: config.assignedProgram,
        graduationDate: "2026-06-01",
        gpa: "3.85",
        holderAddress: holderAddress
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

    console.log("\n=== ORIGINAL CREDENTIAL ===");
    console.table(credential);

    console.log("\n=== SERIALIZED DATA ===");
    console.log(serialized);

    console.log("\n=== SALTED DATA ===");
    console.log(saltedData);

    console.log("\n=== CREDENTIAL HASH ===");
    console.log(credentialHash);

    // Simulate a tampering attempt
    const tamperedCredential = {
        ...credential,
        gpa: "4.00"
    };

    const tamperedHash = hashCredential(
        tamperedCredential,
        config.instCode
    );

    console.log("\n=== TAMPERED CREDENTIAL HASH ===");
    console.log(tamperedHash);

    console.log("\n=== INTEGRITY TEST ===");
    console.log(
        "Hashes match:",
        credentialHash === tamperedHash
    );

    const sample = {
        credential,
        instCode: config.instCode,
        credentialHash,
        tamperedCredential,
        tamperedHash
    };

    writeFileSync(
        "tests/sampleCredential.json",
        JSON.stringify(sample, null, 4) + "\n"
    );

    console.log(
        "\nSample saved to tests/sampleCredential.json"
    );

} finally {
    rl.close();
}
