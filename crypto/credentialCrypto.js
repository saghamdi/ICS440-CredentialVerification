
import {
    keccak256,
    toUtf8Bytes,
    getBytes,
    verifyMessage,
    getAddress
} from "ethers";

// Create a deterministic representation of credential data
export function serializeCredential(credential) {

    const canonicalCredential = {
        credentialID: credential.credentialID,
        studentName: credential.studentName,
        degreeProgram: credential.degreeProgram,
        graduationDate: credential.graduationDate,
        gpa: credential.gpa,
        holderAddress: getAddress(credential.holderAddress)
    };

    return JSON.stringify(canonicalCredential);
}

// Prepend the institution-specific salt
export function getSaltedCredential(credential, instCode) {

    if (!/^[a-fA-F0-9]{8}$/.test(instCode)) {
        throw new Error("Invalid institution code");
    }

    return instCode + serializeCredential(credential);
}

// Generate the credential hash using Keccak-256
export function hashCredential(credential, instCode) {

    const saltedData = getSaltedCredential(
        credential,
        instCode
    );

    return keccak256(toUtf8Bytes(saltedData));
}

// Sign the credential hash using the institution wallet
export async function signCredential(credentialHash, signer) {

    return await signer.signMessage(
        getBytes(credentialHash)
    );
}

// Recover the address that signed the credential hash
export function recoverSigner(credentialHash, signature) {

    return verifyMessage(
        getBytes(credentialHash),
        signature
    );
}

// Verify the signature against the institution address
export function verifyCredentialSignature(
    credentialHash,
    signature,
    institutionAddress
) {

    try {
        const recoveredAddress = recoverSigner(
            credentialHash,
            signature
        );

        return (
            getAddress(recoveredAddress) ===
            getAddress(institutionAddress)
        );

    } catch {
        return false;
    }
}
